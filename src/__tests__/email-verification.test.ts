import { createHash } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';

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
  VERIFY_TOKEN_TTL_MS,
  checkVerifyToken,
  confirmEmailWithToken,
  processRegistration,
  processVerificationResend,
  verifyLink,
} from '@/lib/email-verification';
import {
  REGISTER_GENERIC_MESSAGE,
  UNVERIFIED_ERROR,
  VERIFY_INVALID_MESSAGE,
  VERIFY_RESEND_COOLDOWN_SECONDS,
  VERIFY_RESEND_MESSAGE,
  VERIFY_WRONG_PASSWORD_MESSAGE,
} from '@/lib/email-verification-shared';
import { processResetRequest, resetPasswordWithToken } from '@/lib/password-reset';
import { authOptions } from '@/lib/auth';
import { POST as registerPOST } from '@/app/api/auth/register/route';
import { POST as resendPOST } from '@/app/api/auth/verify-email/resend/route';
import { POST as confirmPOST } from '@/app/api/auth/verify-email/route';
import { POST as checkPOST } from '@/app/api/auth/verify-email/check/route';
import type { NextRequest } from 'next/server';

// Test-only addresses, put on the approved list through the env for these tests.
const NEW = 'ship-e2e-9999997a@motorcontrols.com';
const ACTIVE = 'ship-e2e-9999997b@motorcontrols.com';
const OTHER = 'ship-e2e-9999997c@motorcontrols.com';
const IP = '203.0.113.9';
const PW = 'Signup#pass26';
const t0 = new Date('2026-11-16T19:00:00Z');

type Authorize = (c: Record<string, string>, req: unknown) => Promise<unknown>;
const provider = authOptions.providers[0] as unknown as { options: { authorize: Authorize } };
const signIn = (email: string, password: string, ip = '198.51.100.4') =>
  provider.options.authorize({ email, password }, { headers: { 'x-forwarded-for': ip } }).catch((e: Error) => e.message);

function okFetch() {
  return vi.fn<(url: string | URL | Request, init?: RequestInit) => Promise<Response>>(async () => new Response('{}', { status: 200 }));
}
const asFetch = (f: ReturnType<typeof okFetch>) => f as unknown as typeof fetch;
const lastLink = (f: ReturnType<typeof okFetch>) => {
  const body = JSON.parse(String(f.mock.calls.at(-1)![1]!.body));
  return { body, link: (body.text as string).match(/https?:\/\/\S+/)![0] };
};
const tokenOf = (link: string) => new URLSearchParams(new URL(link).hash.slice(1)).get('token')!;
const userBy = (email: string) => [...h.fake!.users.values()].find((u) => u.email === email);

async function signUp(email = NEW, password = PW, f = okFetch(), now = t0) {
  await processRegistration({ email, password }, IP, now, asFetch(f));
  return f;
}
async function signUpLink(email = NEW) {
  const f = await signUp(email);
  return tokenOf(lastLink(f).link);
}

beforeEach(() => {
  const f = h.fake!;
  f.users.clear();
  f.tokens.length = 0;
  f.verifyTokens.length = 0;
  f.throttleRows.clear();
  // An account from before this change: no emailVerifyPending value at all.
  f.users.set('u-old', { id: 'u-old', email: ACTIVE, passwordHash: bcrypt.hashSync(PW, 4), passwordChangedAt: null });
  vi.stubEnv('LEVIATHAN_ALLOWED_EMAILS', [NEW, ACTIVE, OTHER].join(','));
  vi.stubEnv('RESEND_API_KEY', 're_fake_test');
  vi.stubEnv('APP_BASE_URL', '');
  vi.stubEnv('NODE_ENV', 'production');
  h.after.mockReset();
  f.clock.now = () => t0;
});
afterEach(() => vi.unstubAllEnvs());

describe('sign-up: answers', () => {
  const post = async (body: Record<string, string>) => {
    const res = await registerPOST(new Request('http://x/api/auth/register', { method: 'POST', body: JSON.stringify(body) }) as unknown as NextRequest);
    return { status: res.status, body: await res.json() };
  };

  it('new, existing, pending and not-approved emails all get the same answer; the work runs after it', async () => {
    await signUp(OTHER);
    const answers = [];
    for (const email of [NEW, ACTIVE, OTHER, 'nobody@motorcontrols.com']) answers.push(await post({ email, password: PW }));
    expect(answers).toEqual(
      Array(4).fill({ status: 200, body: { ok: true, message: REGISTER_GENERIC_MESSAGE, resendAfterSeconds: VERIFY_RESEND_COOLDOWN_SECONDS } })
    );
    expect(h.after).toHaveBeenCalledTimes(4);
  });

  it('password rules and the company domain are still checked first', async () => {
    expect((await post({ email: NEW, password: 'password1' })).status).toBe(400);
    expect((await post({ email: 'x@example.com', password: PW })).status).toBe(400);
    expect(h.after).not.toHaveBeenCalled();
  });

  it('resend answers the same for every email, before any lookup', async () => {
    const answers = [];
    for (const email of [NEW, ACTIVE, 'nobody@motorcontrols.com', 'x@example.com']) {
      const res = await resendPOST(new Request('http://x/api/auth/verify-email/resend', { method: 'POST', body: JSON.stringify({ email }) }));
      answers.push([res.status, await res.json()]);
    }
    expect(answers).toEqual(Array(4).fill([200, { message: VERIFY_RESEND_MESSAGE, resendAfterSeconds: VERIFY_RESEND_COOLDOWN_SECONDS }]));
    expect(h.after).toHaveBeenCalledTimes(4);
  });
});

describe('sign-up: the emailed link', () => {
  it('creates a pending account and stores only the SHA-256 of the token', async () => {
    const f = await signUp();
    const { body, link } = lastLink(f);
    const raw = tokenOf(link);
    expect(body.to).toBe(NEW);
    expect(userBy(NEW)!.emailVerifyPending).toBe(true);
    expect(userBy(NEW)!.passwordHash).not.toBe(PW);
    const [row] = h.fake!.verifyTokens;
    expect(row.tokenHash).toBe(createHash('sha256').update(raw).digest('hex'));
    expect(JSON.stringify(h.fake!.verifyTokens)).not.toContain(raw);
    expect(row.expiresAt.getTime() - t0.getTime()).toBe(VERIFY_TOKEN_TTL_MS);
  });

  it('the token rides only in the fragment of an APP_BASE_URL link', async () => {
    expect(verifyLink('abc')).toBe('https://www.mcidocs.xyz/verify-email#token=abc');
    const u = new URL(lastLink(await signUp()).link);
    expect(u.search).toBe('');
    expect(u.pathname).toBe('/verify-email');
  });

  it('an active account is left alone: no email, no token, same password', async () => {
    const before = { ...userBy(ACTIVE)! };
    const f = await signUp(ACTIVE, 'Other#pass26');
    expect(f).not.toHaveBeenCalled();
    expect(h.fake!.verifyTokens).toHaveLength(0);
    expect(userBy(ACTIVE)).toEqual(before);
  });

  it('not-approved email: no account, no email', async () => {
    const f = await signUp('nobody@motorcontrols.com');
    expect(f).not.toHaveBeenCalled();
    expect(h.fake!.users.size).toBe(1);
  });

  it('signing up again for a pending account with another password: a fresh link goes to its inbox, the password stays', async () => {
    const first = await signUpLink();
    const hash = userBy(NEW)!.passwordHash;
    const other = tokenOf(lastLink(await signUp(NEW, 'Other#pass26')).link);
    expect(userBy(NEW)!.passwordHash).toBe(hash);
    expect((await checkVerifyToken(first, t0)).usable).toBe(false);
    // The link still needs the account's own password; the other one gets the reset hint.
    const wrong = await confirmEmailWithToken(other, 'Other#pass26', IP, t0);
    expect(wrong).toMatchObject({ ok: false, status: 400, wrongPassword: true, error: VERIFY_WRONG_PASSWORD_MESSAGE });
    expect(VERIFY_WRONG_PASSWORD_MESSAGE).toContain('Reset it below to finish setting up.');
    expect(userBy(NEW)!.emailVerifyPending).toBe(true);
  });

  it('signing up again for a pending account with the same password sends a fresh link', async () => {
    const first = await signUpLink();
    const again = tokenOf(lastLink(await signUp()).link);
    expect(again).not.toBe(first);
    expect((await checkVerifyToken(first, t0)).usable).toBe(false);
    expect(await checkVerifyToken(again, t0)).toEqual({ usable: true, email: NEW });
  });
});

describe('sign-in before and after confirming', () => {
  it('a pending account is refused with the right password; a wrong password gets the usual refusal', async () => {
    await signUp();
    expect(await signIn(NEW, PW)).toBe(UNVERIFIED_ERROR);
    expect(await signIn(NEW, 'Wrong#pass26')).toBeNull();
  });

  it('existing accounts sign in as before', async () => {
    expect(await signIn(ACTIVE, PW)).toMatchObject({ email: ACTIVE });
  });

  it('confirming needs the sign-up password, then the account signs in', async () => {
    const raw = await signUpLink();
    const wrong = await confirmEmailWithToken(raw, 'Wrong#pass26', IP, t0);
    expect(wrong).toMatchObject({ ok: false, status: 400, wrongPassword: true });
    expect(h.fake!.verifyTokens[0].usedAt).toBeNull();
    expect(await confirmEmailWithToken(raw, PW, IP, t0)).toEqual({ ok: true, email: NEW });
    expect(userBy(NEW)!.emailVerifyPending).toBe(false);
    expect(await signIn(NEW, PW)).toMatchObject({ email: NEW });
  });

  it('a link works once', async () => {
    const raw = await signUpLink();
    expect((await confirmEmailWithToken(raw, PW, IP, t0)).ok).toBe(true);
    expect(await confirmEmailWithToken(raw, PW, IP, t0)).toMatchObject({ ok: false, invalidToken: true, error: VERIFY_INVALID_MESSAGE });
  });

  it('parallel submits of one link: exactly one wins', async () => {
    const raw = await signUpLink();
    const results = await Promise.all(Array.from({ length: 6 }, (_, i) => confirmEmailWithToken(raw, PW, `203.0.113.${40 + i}`, t0)));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok && r.invalidToken)).toHaveLength(5);
  });

  it('a link stops working at its expiry time', async () => {
    const raw = await signUpLink();
    const end = new Date(t0.getTime() + VERIFY_TOKEN_TTL_MS);
    expect((await checkVerifyToken(raw, new Date(end.getTime() - 1000))).usable).toBe(true);
    expect((await checkVerifyToken(raw, end)).usable).toBe(false);
    h.fake!.clock.now = () => end;
    expect(await confirmEmailWithToken(raw, PW, IP, end)).toMatchObject({ ok: false, invalidToken: true });
    expect(userBy(NEW)!.emailVerifyPending).toBe(true);
  });

  it('password checks on the confirm screen share the sign-in lock', async () => {
    const raw = await signUpLink();
    for (let i = 0; i < 5; i++) await confirmEmailWithToken(raw, 'Wrong#pass26', IP, t0);
    expect(await confirmEmailWithToken(raw, PW, IP, t0)).toMatchObject({ ok: false, status: 429 });
    expect(userBy(NEW)!.emailVerifyPending).toBe(true);
  });

  it('a password-reset link finishes a pending sign-up (it proves the inbox too)', async () => {
    await signUp();
    const f = okFetch();
    await processResetRequest(NEW, IP, t0, asFetch(f));
    const raw = tokenOf(lastLink(f).link);
    expect(await resetPasswordWithToken(raw, 'Reset#pass26', IP, t0)).toEqual({ ok: true });
    expect(userBy(NEW)!.emailVerifyPending).toBe(false);
  });

  it('a reset token is not a sign-up token, and a sign-up token is not a reset token', async () => {
    const raw = await signUpLink();
    expect(await resetPasswordWithToken(raw, 'Reset#pass26', IP, t0)).toMatchObject({ ok: false, invalidToken: true });
    const f = okFetch();
    await processResetRequest(ACTIVE, IP, t0, asFetch(f));
    const resetRaw = tokenOf(lastLink(f).link);
    expect((await checkVerifyToken(resetRaw, t0)).usable).toBe(false);
  });
});

describe('resend', () => {
  it('sends a fresh link only to a pending account', async () => {
    const first = await signUpLink();
    const f = okFetch();
    await processVerificationResend(ACTIVE, IP, t0, asFetch(f));
    await processVerificationResend('nobody@motorcontrols.com', IP, t0, asFetch(f));
    expect(f).not.toHaveBeenCalled();
    await processVerificationResend(NEW, IP, t0, asFetch(f));
    const again = tokenOf(lastLink(f).link);
    expect((await checkVerifyToken(first, t0)).usable).toBe(false);
    expect((await checkVerifyToken(again, t0)).usable).toBe(true);
  });

  it('sign-up emails share the reset limit: 3 per address per hour, counted per request', async () => {
    const f = await signUp(); // 1
    for (let i = 0; i < 4; i++) await processVerificationResend(NEW, `198.51.100.${i}`, t0, asFetch(f));
    expect(f).toHaveBeenCalledTimes(3);
    // Counted for unknown addresses too, so the limit says nothing about the account.
    const g = okFetch();
    for (let i = 0; i < 4; i++) await processVerificationResend(OTHER, `198.51.100.${i}`, t0, asFetch(g));
    expect(h.fake!.throttleRows.size).toBeGreaterThan(0);
    const later = new Date(t0.getTime() + 2 * 60 * 60 * 1000);
    h.fake!.clock.now = () => later;
    await processVerificationResend(NEW, IP, later, asFetch(f));
    expect(f).toHaveBeenCalledTimes(4);
  });

  it('caps sends per IP across addresses', async () => {
    const f = okFetch();
    for (let i = 0; i < 25; i++) await processVerificationResend(`ship-e2e-x${i}@motorcontrols.com`, IP, t0, asFetch(f));
    await signUp(NEW, PW, f);
    expect(f).not.toHaveBeenCalled(); // the account is created, but this IP has used its sends
    expect(userBy(NEW)!.emailVerifyPending).toBe(true);
  });
});

describe('verify routes', () => {
  it('check and confirm take the token only from a POST body and never echo it', async () => {
    // The routes read the real clock; the link is minted at t0. Pin the clock to t0 so the
    // 24 h token does not expire under this test once the calendar passes t0 + 24 h.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(t0);
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const raw = await signUpLink();
    const check = await checkPOST(new Request('http://x/api/auth/verify-email/check', { method: 'POST', body: JSON.stringify({ token: raw }) }));
    expect(check.headers.get('Cache-Control')).toBe('no-store');
    expect(await check.json()).toEqual({ usable: true, email: NEW });
    const res = await confirmPOST(new Request('http://x/api/auth/verify-email', { method: 'POST', body: JSON.stringify({ token: raw, password: PW }) }));
    const text = await res.text();
    expect(res.status).toBe(200);
    expect(text).not.toContain(raw);
    const bad = await confirmPOST(new Request('http://x/api/auth/verify-email', { method: 'POST', body: JSON.stringify({ token: 'nope', password: PW }) }));
    expect(bad.status).toBe(400);
    expect(await bad.json()).toMatchObject({ invalidToken: true });
  });
});
