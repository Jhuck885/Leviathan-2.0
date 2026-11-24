import { createHash } from 'node:crypto';
import type { JWT } from 'next-auth/jwt';
import bcrypt from 'bcryptjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  fake: null as null | ReturnType<typeof import('./helpers/fake-reset-prisma').makeFakeResetPrisma>,
  after: vi.fn(),
}));
vi.mock('@/lib/prisma', async () => {
  const { makeFakeResetPrisma } = await import('./helpers/fake-reset-prisma');
  h.fake = makeFakeResetPrisma();
  return { prisma: h.fake.prisma, isDatabaseConfigured: () => true };
});
vi.mock('next/server', async (orig) => ({ ...(await orig<object>()), after: h.after }));

import {
  DEFAULT_APP_BASE_URL,
  RESET_GENERIC_MESSAGE,
  RESET_INVALID_MESSAGE,
  RESET_RESEND_COOLDOWN_SECONDS,
  checkResetToken,
  resetEmail,
  sendMail,
  RESET_TOKEN_TTL_MS,
  hashResetToken,
  isResetTokenUsable,
  processResetRequest,
  resetLink,
  resetPasswordWithToken,
} from '@/lib/password-reset';
import { IP_POLICY, emailThrottleKey, emailIpThrottleKey, ipThrottleKey } from '@/lib/auth-throttle';
import { authOptions } from '@/lib/auth';
import { POST as forgotPOST } from '@/app/api/auth/forgot-password/route';
import * as resetRoute from '@/app/api/auth/reset-password/route';
import * as checkRoute from '@/app/api/auth/reset-password/check/route';
const resetPOST = resetRoute.POST;
const checkPOST = checkRoute.POST;

const runJwt = (token: JWT) =>
  authOptions.callbacks!.jwt!({ token, user: undefined as never, account: null } as Parameters<
    NonNullable<NonNullable<typeof authOptions.callbacks>['jwt']>
  >[0]);

const EMAIL = 'jfaa@motorcontrols.com';
const IP = '203.0.113.7';
const NEW_PW = 'Fresh#pass9';
const t0 = new Date('2026-10-23T20:00:00Z');

function okFetch() {
  return vi.fn<(url: string | URL | Request, init?: RequestInit) => Promise<Response>>(
    async () => new Response('{}', { status: 200 })
  );
}
const sentLink = (f: ReturnType<typeof okFetch>) => {
  const body = JSON.parse(String(f.mock.calls.at(-1)![1]!.body));
  return { body, link: (body.text as string).match(/https?:\/\/\S+/)![0] };
};
const tokenOf = (link: string) => new URLSearchParams(new URL(link).hash.slice(1)).get('token')!;

beforeEach(() => {
  const f = h.fake!;
  f.users.clear();
  f.tokens.length = 0;
  f.throttleRows.clear();
  f.users.set('u1', { id: 'u1', email: EMAIL, passwordHash: bcrypt.hashSync('Old#pass12', 4), passwordChangedAt: null });
  vi.stubEnv('RESEND_API_KEY', 're_fake_test');
  vi.stubEnv('APP_BASE_URL', '');
  // These tests check what would be sent in production; the dev-only recipient guard has its own tests below.
  vi.stubEnv('NODE_ENV', 'production');
  h.after.mockReset();
  f.clock.now = () => t0;
});
afterEach(() => vi.unstubAllEnvs());

async function requestLink(fetchMock = okFetch(), now = t0) {
  await processResetRequest(EMAIL, IP, now, fetchMock as unknown as typeof fetch);
  return { fetchMock, ...sentLink(fetchMock) };
}

describe('forgot password: request', () => {
  it('answers the same generic message for a known, unknown and not-approved email', async () => {
    const answers = [];
    for (const email of [EMAIL, 'nobody@motorcontrols.com', 'x@example.com']) {
      const res = await forgotPOST(new Request('http://evil.example/api/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) }));
      answers.push([res.status, await res.json()]);
    }
    expect(answers).toEqual(Array(3).fill([200, { message: RESET_GENERIC_MESSAGE, resendAfterSeconds: RESET_RESEND_COOLDOWN_SECONDS }]));
    expect(h.after).toHaveBeenCalledTimes(3); // all lookups run after the answer is sent
  });

  it('unknown or not-approved email: no token, no email', async () => {
    const f = okFetch();
    await processResetRequest('nobody@motorcontrols.com', IP, t0, f as unknown as typeof fetch);
    await processResetRequest('x@example.com', IP, t0, f as unknown as typeof fetch);
    expect(f).not.toHaveBeenCalled();
    expect(h.fake!.tokens).toHaveLength(0);
  });

  it('a not-approved email still makes one user lookup, like a real account would (timing parity)', async () => {
    const spy = vi.spyOn(h.fake!.prisma.user, 'findUnique');
    const f = okFetch();
    await processResetRequest('nobody@motorcontrols.com', IP, t0, f as unknown as typeof fetch);
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockClear();
    await processResetRequest(EMAIL, IP, t0, f as unknown as typeof fetch);
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it('stores only the SHA-256 of the token; the raw token is only in the link', async () => {
    const { link } = await requestLink();
    const raw = tokenOf(link);
    const [row] = h.fake!.tokens;
    expect(row.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.tokenHash).toBe(createHash('sha256').update(raw).digest('hex'));
    expect(JSON.stringify(h.fake!.tokens)).not.toContain(raw);
    expect(row.expiresAt.getTime() - t0.getTime()).toBe(30 * 60 * 1000);
  });

  it('link uses APP_BASE_URL (default https://www.mcidocs.xyz), never the request host', async () => {
    expect(resetLink('abc')).toBe(`${DEFAULT_APP_BASE_URL}/reset-password#token=abc`);
    expect(DEFAULT_APP_BASE_URL).toBe('https://www.mcidocs.xyz');
    vi.stubEnv('APP_BASE_URL', 'https://staging.example.test/');
    const { link } = await requestLink();
    expect(link.startsWith('https://staging.example.test/reset-password#token=')).toBe(true);
  });

  it('the emailed link carries the token only in the fragment, never in a query string', async () => {
    const { body, link } = await requestLink();
    const u = new URL(link);
    expect(u.search).toBe('');
    expect(u.pathname).toBe('/reset-password');
    expect(tokenOf(link)).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(body.text).not.toContain('?token=');
    expect(body.html).not.toContain('?token=');
  });

  it('sends through Resend from EMAIL_FROM (default Leviathan <no-reply@mcidocs.xyz>) to the account email', async () => {
    const { fetchMock, body } = await requestLink();
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.resend.com/emails');
    expect(body.from).toBe('Leviathan <no-reply@mcidocs.xyz>');
    expect(body.to).toBe(EMAIL);
    expect((fetchMock.mock.calls[0][1]!.headers as Record<string, string>).Authorization).toBe('Bearer re_fake_test');
  });

  it('missing RESEND_API_KEY logs a server error and sends nothing', async () => {
    vi.stubEnv('RESEND_API_KEY', '');
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const f = okFetch();
    await expect(processResetRequest(EMAIL, IP, t0, f as unknown as typeof fetch)).resolves.toBeUndefined();
    expect(f).not.toHaveBeenCalled();
    expect(err).toHaveBeenCalledWith(expect.stringContaining('RESEND_API_KEY'));
    err.mockRestore();
  });

  it('rate-limits each email to 3 an hour, whatever the IP; the 4th sends nothing', async () => {
    const f = okFetch();
    for (let i = 0; i < 4; i++) await processResetRequest(EMAIL, `198.51.100.${i + 1}`, t0, f as unknown as typeof fetch);
    expect(f).toHaveBeenCalledTimes(3);
    const later = new Date(t0.getTime() + 2 * 60 * 60 * 1000);
    await processResetRequest(EMAIL, IP, later, f as unknown as typeof fetch);
    expect(f).toHaveBeenCalledTimes(4);
  });

  it('caps requests per IP (20 an hour), counted before any lookup', async () => {
    const f = okFetch();
    for (let i = 0; i < 20; i++) await processResetRequest(`nobody${i}@motorcontrols.com`, IP, t0, f as unknown as typeof fetch);
    await processResetRequest(EMAIL, IP, t0, f as unknown as typeof fetch);
    expect(f).not.toHaveBeenCalled();
    await processResetRequest(EMAIL, '198.51.100.9', t0, f as unknown as typeof fetch);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('a new request voids the earlier links', async () => {
    const first = tokenOf((await requestLink()).link);
    const second = tokenOf((await requestLink()).link);
    expect(await isResetTokenUsable(first, t0)).toBe(false);
    expect(await isResetTokenUsable(second, t0)).toBe(true);
  });

  it('the email is plain: one button, the raw link, no user-supplied content', () => {
    const link = 'https://www.mcidocs.xyz/reset-password#token=a"b<c';
    const m = resetEmail(EMAIL, link);
    expect(m.subject).toBe('Reset your Leviathan password');
    expect(m.text).toContain(link);
    expect(m.html).not.toContain('<img');
    expect(m.html).not.toContain('a"b<c');
    expect(m.html).toContain('a&quot;b&lt;c');
    expect(m.html.match(/<a /g)).toHaveLength(2); // the button and the pasteable link
    expect(m.html).toContain('#1565A3');
    expect(m.html).not.toContain(EMAIL);
  });
});

describe('forgot password: reset', () => {
  it('sets the new password and passwordChangedAt = now, and clears the sign-in throttle', async () => {
    const { link } = await requestLink();
    h.fake!.throttleRows.set(emailThrottleKey(EMAIL), { key: 'x', failures: 4, windowStart: t0, lockedUntil: null });
    h.fake!.throttleRows.set(emailIpThrottleKey(EMAIL, IP), { key: 'y', failures: 5, windowStart: t0, lockedUntil: new Date(t0.getTime() + 1e6) });
    const now = new Date(t0.getTime() + 60_000);
    expect(await resetPasswordWithToken(tokenOf(link), NEW_PW, IP, now)).toEqual({ ok: true });
    const u = h.fake!.users.get('u1')!;
    expect(u.passwordChangedAt).toEqual(now);
    expect(await bcrypt.compare(NEW_PW, u.passwordHash)).toBe(true);
    expect(h.fake!.throttleRows.has(emailThrottleKey(EMAIL))).toBe(false);
    expect(h.fake!.throttleRows.has(emailIpThrottleKey(EMAIL, IP))).toBe(false);
  });

  it('a link works once: a second use fails with the invalid-link answer', async () => {
    const raw = tokenOf((await requestLink()).link);
    expect((await resetPasswordWithToken(raw, NEW_PW, IP, t0)).ok).toBe(true);
    expect(await resetPasswordWithToken(raw, 'Other#pass9', IP, t0)).toEqual({
      ok: false,
      status: 400,
      error: RESET_INVALID_MESSAGE,
      invalidToken: true,
    });
    expect(await isResetTokenUsable(raw, t0)).toBe(false);
  });

  it('two submits of one link at the same time: exactly one wins', async () => {
    const raw = tokenOf((await requestLink()).link);
    const results = await Promise.all([
      resetPasswordWithToken(raw, NEW_PW, IP, t0),
      resetPasswordWithToken(raw, 'Other#pass9', '198.51.100.3', t0),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok && r.invalidToken)).toHaveLength(1);
  });

  it('a session from before the reset is rejected afterwards', async () => {
    // The jwt callback checks the 30-day session limit against the real clock, so pin the clock to
    // t0 (only Date): a session signed in a minute before t0 must still be live until the reset.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(t0);
    try {
      const raw = tokenOf((await requestLink()).link);
      const signedInAt = t0.getTime() - 60_000;
      const oldToken = { email: EMAIL, authAt: signedInAt } as JWT;
      await expect(runJwt(oldToken)).resolves.toMatchObject({ email: EMAIL });
      expect((await resetPasswordWithToken(raw, NEW_PW, IP, t0)).ok).toBe(true);
      await expect(runJwt(oldToken)).rejects.toThrow('Session ended');
    } finally {
      vi.useRealTimers();
    }
  });

  it('reset submits share the sign-in IP throttle, reserved before the token is checked', async () => {
    const raw = tokenOf((await requestLink()).link);
    for (let i = 0; i < IP_POLICY.maxFailures; i++) await resetPasswordWithToken(`bad-token-${i}`, NEW_PW, IP, t0);
    const locked = await resetPasswordWithToken(raw, NEW_PW, IP, t0);
    expect(locked).toMatchObject({ ok: false, status: 429 });
    if (!locked.ok) expect(locked.error).toMatch(/^Too many attempts\. Try again in \d+ minutes?\.$/);
    expect(h.fake!.throttleRows.get(ipThrottleKey(IP))?.failures).toBe(IP_POLICY.maxFailures);
    expect(await isResetTokenUsable(raw, t0)).toBe(true);
  }, 30_000);

  it('the link check is a POST with the token in the body; it names the account', async () => {
    const raw = tokenOf((await requestLink(okFetch(), new Date())).link); // the route uses the real clock
    const res = await checkPOST(new Request('http://x/api/auth/reset-password/check', { method: 'POST', body: JSON.stringify({ token: raw }) }));
    expect(await res.json()).toEqual({ usable: true, email: EMAIL });
    expect(await checkResetToken('nope', t0)).toEqual({ usable: false });
    // No GET handler anywhere that could put the token in a URL.
    expect('GET' in resetRoute).toBe(false);
    expect('GET' in checkRoute).toBe(false);
  });

  it('using one link voids the other outstanding links', async () => {
    const first = tokenOf((await requestLink()).link);
    const second = tokenOf((await requestLink()).link);
    expect((await resetPasswordWithToken(second, NEW_PW, IP, t0)).ok).toBe(true);
    expect(await isResetTokenUsable(first, t0)).toBe(false);
    expect((await resetPasswordWithToken(first, 'Other#pass9', IP, t0)).ok).toBe(false);
  });

  it('a link expires after 30 minutes (checked against the database clock)', async () => {
    const raw = tokenOf((await requestLink()).link);
    const justBefore = new Date(t0.getTime() + RESET_TOKEN_TTL_MS - 1);
    const at = new Date(t0.getTime() + RESET_TOKEN_TTL_MS);
    expect(await isResetTokenUsable(raw, justBefore)).toBe(true);
    expect(await isResetTokenUsable(raw, at)).toBe(false);
    h.fake!.clock.now = () => at;
    expect(await resetPasswordWithToken(raw, NEW_PW, IP, at)).toMatchObject({ ok: false, status: 400, error: RESET_INVALID_MESSAGE, invalidToken: true });
    expect(h.fake!.users.get('u1')!.passwordChangedAt).toBeNull();
  });

  it('enforces the password rules (400, "Password must"), without using up the link', async () => {
    const raw = tokenOf((await requestLink()).link);
    const res = await resetPOST(new Request('http://x/api/auth/reset-password', { method: 'POST', body: JSON.stringify({ token: raw, password: 'short1!' }) }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/^Password must/);
    expect(await isResetTokenUsable(raw, t0)).toBe(true);
  });

  it('an unknown token is refused with the expired-link answer', async () => {
    expect(await resetPasswordWithToken('not-a-token', NEW_PW, IP, t0)).toMatchObject({ ok: false, status: 400, invalidToken: true });
    expect(hashResetToken('a')).not.toBe(hashResetToken('b'));
  });
});

describe('email recipient guard outside production', () => {
  const msg = (to: string, extra: Record<string, unknown> = {}) => ({ to, subject: 's', text: 't', html: 'h', ...extra });

  it('development: a real address is refused without any network call, logged without the address, and looks sent', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    const f = okFetch();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await sendMail(msg('  Someone@MotorControls.com '), f as unknown as typeof fetch)).toBe(true);
    expect(f).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/motorcontrols/i);
    warn.mockRestore();
  });

  it('development: refused when any cc or bcc is not a resend.dev address', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    const f = okFetch();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await sendMail(msg('delivered@resend.dev', { cc: ['ok@resend.dev', 'x@example.com'] }), f as unknown as typeof fetch)).toBe(true);
    expect(await sendMail(msg('delivered@resend.dev', { bcc: 'x@example.com' }), f as unknown as typeof fetch)).toBe(true);
    expect(await sendMail(msg('x@resend.dev.example.com'), f as unknown as typeof fetch)).toBe(true);
    expect(f).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('test runs (NODE_ENV=test) are guarded too: a reset for a real account sends nothing', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    const f = okFetch();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await processResetRequest(EMAIL, IP, t0, f as unknown as typeof fetch);
    expect(f).not.toHaveBeenCalled();
    expect(JSON.stringify(warn.mock.calls)).not.toContain(EMAIL);
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/token=/);
    warn.mockRestore();
  });

  it('development: delivered@resend.dev (any case, trimmed) is sent', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    const f = okFetch();
    expect(await sendMail(msg(' Delivered@Resend.DEV '), f as unknown as typeof fetch)).toBe(true);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('production: any address is sent', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const f = okFetch();
    expect(await sendMail(msg('someone@motorcontrols.com', { cc: 'x@example.com' }), f as unknown as typeof fetch)).toBe(true);
    expect(f).toHaveBeenCalledTimes(1);
  });
});
