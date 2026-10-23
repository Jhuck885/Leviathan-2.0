import { createHash } from 'node:crypto';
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
  RESET_TOKEN_TTL_MS,
  hashResetToken,
  isResetTokenUsable,
  processResetRequest,
  resetLink,
  resetPasswordWithToken,
} from '@/lib/password-reset';
import { emailThrottleKey, emailIpThrottleKey } from '@/lib/auth-throttle';
import { POST as forgotPOST } from '@/app/api/auth/forgot-password/route';
import { POST as resetPOST } from '@/app/api/auth/reset-password/route';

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
const tokenOf = (link: string) => new URL(link).searchParams.get('token')!;

beforeEach(() => {
  const f = h.fake!;
  f.users.clear();
  f.tokens.length = 0;
  f.throttleRows.clear();
  f.users.set('u1', { id: 'u1', email: EMAIL, passwordHash: bcrypt.hashSync('Old#pass12', 4), passwordChangedAt: null });
  vi.stubEnv('RESEND_API_KEY', 're_test_dummy');
  vi.stubEnv('APP_BASE_URL', '');
  h.after.mockReset();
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
    expect(answers).toEqual(Array(3).fill([200, { message: RESET_GENERIC_MESSAGE }]));
    expect(h.after).toHaveBeenCalledTimes(3); // all lookups run after the answer is sent
  });

  it('unknown or not-approved email: no token, no email', async () => {
    const f = okFetch();
    await processResetRequest('nobody@motorcontrols.com', IP, t0, f as unknown as typeof fetch);
    await processResetRequest('x@example.com', IP, t0, f as unknown as typeof fetch);
    expect(f).not.toHaveBeenCalled();
    expect(h.fake!.tokens).toHaveLength(0);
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
    expect(resetLink('abc')).toBe(`${DEFAULT_APP_BASE_URL}/reset-password?token=abc`);
    expect(DEFAULT_APP_BASE_URL).toBe('https://www.mcidocs.xyz');
    vi.stubEnv('APP_BASE_URL', 'https://staging.example.test/');
    const { link } = await requestLink();
    expect(link.startsWith('https://staging.example.test/reset-password?token=')).toBe(true);
  });

  it('sends through Resend from EMAIL_FROM (default Leviathan <no-reply@mcidocs.xyz>) to the account email', async () => {
    const { fetchMock, body } = await requestLink();
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.resend.com/emails');
    expect(body.from).toBe('Leviathan <no-reply@mcidocs.xyz>');
    expect(body.to).toBe(EMAIL);
    expect((fetchMock.mock.calls[0][1]!.headers as Record<string, string>).Authorization).toBe('Bearer re_test_dummy');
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

  it('rate-limits by email+IP: the 6th request in 15 minutes sends nothing', async () => {
    const f = okFetch();
    for (let i = 0; i < 6; i++) await processResetRequest(EMAIL, IP, t0, f as unknown as typeof fetch);
    expect(f).toHaveBeenCalledTimes(5);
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

  it('a link works once', async () => {
    const raw = tokenOf((await requestLink()).link);
    expect((await resetPasswordWithToken(raw, NEW_PW, IP, t0)).ok).toBe(true);
    expect(await resetPasswordWithToken(raw, 'Other#pass9', IP, t0)).toMatchObject({ ok: false, invalidToken: true });
    expect(await isResetTokenUsable(raw, t0)).toBe(false);
  });

  it('using one link voids the other outstanding links', async () => {
    const first = tokenOf((await requestLink()).link);
    const second = tokenOf((await requestLink()).link);
    expect((await resetPasswordWithToken(second, NEW_PW, IP, t0)).ok).toBe(true);
    expect(await isResetTokenUsable(first, t0)).toBe(false);
    expect((await resetPasswordWithToken(first, 'Other#pass9', IP, t0)).ok).toBe(false);
  });

  it('a link expires after 30 minutes', async () => {
    const raw = tokenOf((await requestLink()).link);
    const justBefore = new Date(t0.getTime() + RESET_TOKEN_TTL_MS - 1);
    const at = new Date(t0.getTime() + RESET_TOKEN_TTL_MS);
    expect(await isResetTokenUsable(raw, justBefore)).toBe(true);
    expect(await isResetTokenUsable(raw, at)).toBe(false);
    expect(await resetPasswordWithToken(raw, NEW_PW, IP, at)).toMatchObject({ ok: false, invalidToken: true });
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
