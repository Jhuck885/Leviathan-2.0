import bcrypt from 'bcryptjs';
import { NextRequest } from 'next/server';
import { encode, decode, type JWT } from 'next-auth/jwt';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  fake: null as null | ReturnType<typeof import('./helpers/fake-reset-prisma').makeFakeResetPrisma>,
}));
vi.mock('@/lib/prisma', async () => {
  const { makeFakeResetPrisma } = await import('./helpers/fake-reset-prisma');
  h.fake = makeFakeResetPrisma();
  return { prisma: h.fake.prisma, isDatabaseConfigured: () => true };
});

import { CHANGE_GENERIC_ERROR, CHANGE_SAME_ERROR, changePassword, changeThrottleEntries } from '@/lib/password-change';
import { authOptions } from '@/lib/auth';
import { emailIpThrottleKey, emailThrottleKey } from '@/lib/auth-throttle';
import { POST } from '@/app/api/auth/change-password/route';

const EMAIL = 'local.tester@motorcontrols.com';
const OLD = 'Old#pass12';
const NEW = 'Fresh#pass9';
const IP = '203.0.113.9';
const SECRET = 'test-secret-for-change-password';
const COOKIE = 'next-auth.session-token';
const t0 = new Date('2026-10-23T21:00:00Z');

const user = () => h.fake!.users.get('u1')!;
const input = (over: Partial<Parameters<typeof changePassword>[0]> = {}) => ({
  email: EMAIL,
  currentPassword: OLD,
  newPassword: NEW,
  confirmPassword: NEW,
  ip: IP,
  ...over,
});

beforeEach(() => {
  const f = h.fake!;
  f.users.clear();
  f.tokens.length = 0;
  f.throttleRows.clear();
  f.users.set('u1', { id: 'u1', email: EMAIL, passwordHash: bcrypt.hashSync(OLD, 4), passwordChangedAt: null });
  vi.stubEnv('NEXTAUTH_SECRET', SECRET);
  vi.stubEnv('NEXTAUTH_URL', 'http://localhost:3000');
});
afterEach(() => vi.unstubAllEnvs());

async function sessionCookie(authAt: number) {
  return encode({ token: { email: EMAIL, name: 'Local', authAt } as JWT, secret: SECRET });
}
function req(body: unknown, cookie?: string, ip = IP, origin: string | null = 'http://localhost:3000') {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'x-real-ip': ip };
  if (origin) headers.origin = origin;
  if (cookie) headers.cookie = `${COOKIE}=${cookie}`;
  return new NextRequest('http://localhost:3000/api/auth/change-password', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
}
const runJwt = (token: JWT) =>
  authOptions.callbacks!.jwt!({ token, user: undefined as never, account: null } as Parameters<
    NonNullable<NonNullable<typeof authOptions.callbacks>['jwt']>
  >[0]);

describe('changePassword', () => {
  it('a wrong current password gets the generic error and changes nothing', async () => {
    const before = user().passwordHash;
    const r = await changePassword(input({ currentPassword: 'Wrong#pass1' }), t0);
    expect(r).toEqual({ ok: false, status: 400, error: CHANGE_GENERIC_ERROR, field: 'current' });
    expect(user().passwordHash).toBe(before);
    expect(user().passwordChangedAt).toBeNull();
  });

  it('a new password that breaks the policy is a 400 "Password must" and changes nothing', async () => {
    const before = user().passwordHash;
    const r = await changePassword(input({ newPassword: 'short1!', confirmPassword: 'short1!' }), t0);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.status).toBe(400);
    expect(r.error).toMatch(/^Password must/);
    expect(r.unmet).toContain('length');
    expect(user().passwordHash).toBe(before);
  });

  it('a confirm that does not match is a 400', async () => {
    const r = await changePassword(input({ confirmPassword: 'Other#pass9' }), t0);
    expect(r).toMatchObject({ ok: false, status: 400, error: "Passwords don't match", field: 'confirm' });
  });

  it('the new password cannot be the current one', async () => {
    const r = await changePassword(input({ newPassword: OLD, confirmPassword: OLD }), t0);
    expect(r).toEqual({ ok: false, status: 400, error: CHANGE_SAME_ERROR, field: 'new' });
    expect(user().passwordChangedAt).toBeNull();
  });

  it('5 wrong current passwords from one IP lock it: the right one is then refused there, still works from another IP', async () => {
    for (let i = 0; i < 5; i++) {
      expect((await changePassword(input({ currentPassword: `Wrong#pass${i}` }), t0)).ok).toBe(false);
    }
    const locked = await changePassword(input(), t0);
    expect(locked).toMatchObject({ ok: false, status: 429, retryAfterMinutes: 15 });
    if (!locked.ok) expect(locked.error).toBe('Too many attempts. Try again in 15 minutes.');
    expect(user().passwordChangedAt).toBeNull();
    const entries = changeThrottleEntries('u1', EMAIL, IP);
    const [userIpKey] = entries[entries.length - 1];
    expect(userIpKey.startsWith('pwchangeuserip:')).toBe(true);
    expect(h.fake!.throttleRows.get(userIpKey)?.failures).toBe(5);
    // The same email+IP row the sign-in form uses is locked too.
    expect(h.fake!.throttleRows.get(emailIpThrottleKey(EMAIL, IP))?.failures).toBe(5);
    const other = await changePassword(input({ ip: '198.51.100.4' }), t0);
    expect(other.ok).toBe(true);
  });

  it('success stores the new hash, sets passwordChangedAt, voids reset links and clears throttle rows', async () => {
    h.fake!.tokens.push({ id: 'r1', tokenHash: 'x'.repeat(64), userId: 'u1', expiresAt: new Date(t0.getTime() + 60_000), usedAt: null, createdAt: t0 });
    await changePassword(input({ currentPassword: 'Wrong#pass1' }), t0);
    const r = await changePassword(input(), t0);
    expect(r).toEqual({ ok: true, changedAt: t0 });
    expect(user().passwordChangedAt?.getTime()).toBe(t0.getTime());
    expect(bcrypt.compareSync(NEW, user().passwordHash)).toBe(true);
    expect(bcrypt.compareSync(OLD, user().passwordHash)).toBe(false);
    expect(h.fake!.tokens[0].usedAt?.getTime()).toBe(t0.getTime());
    const [, ...rest] = changeThrottleEntries('u1', EMAIL, IP).reverse();
    expect(h.fake!.throttleRows.has(changeThrottleEntries('u1', EMAIL, IP).at(-1)![0])).toBe(false);
    expect(rest.length).toBeGreaterThan(0);
    // The earlier wrong password stays on the email cap; the successful check's own attempt was handed back.
    expect(h.fake!.throttleRows.get(emailThrottleKey(EMAIL))?.failures).toBe(1);
    expect(h.fake!.throttleRows.has(emailIpThrottleKey(EMAIL, IP))).toBe(false);
  });
});

describe('POST /api/auth/change-password', () => {
  it('without a session is a 401', async () => {
    const res = await POST(req({ currentPassword: OLD, newPassword: NEW, confirmPassword: NEW }));
    expect(res.status).toBe(401);
  });

  it('a policy failure is a 400 with a "Password must" message, never a 500', async () => {
    const res = await POST(req({ currentPassword: OLD, newPassword: 'abcdefghij', confirmPassword: 'abcdefghij' }, await sessionCookie(Date.now())));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/^Password must/);
  });

  it('a wrong current password is the generic 400', async () => {
    const res = await POST(req({ currentPassword: 'Nope#pass12', newPassword: NEW, confirmPassword: NEW }, await sessionCookie(Date.now())));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: CHANGE_GENERIC_ERROR, field: 'current' });
  });

  it('success re-issues this session; an older JWT is rejected afterwards', async () => {
    const signedInAt = Date.now() - 60_000;
    const oldJwt = await sessionCookie(signedInAt);
    const res = await POST(req({ currentPassword: OLD, newPassword: NEW, confirmPassword: NEW }, oldJwt));
    expect(res.status).toBe(200);
    const changedAt = user().passwordChangedAt!.getTime();
    expect(changedAt).toBeGreaterThanOrEqual(signedInAt);

    // The old token (another device, or this one before the change) now ends the session.
    const oldToken = (await decode({ token: oldJwt, secret: SECRET }))!;
    await expect(runJwt(oldToken)).rejects.toThrow('Session ended');
    const again = await POST(req({ currentPassword: NEW, newPassword: 'Third#pass9', confirmPassword: 'Third#pass9' }, oldJwt));
    expect(again.status).toBe(401);

    // This browser got a fresh cookie that stays valid.
    const set = res.cookies.get(COOKIE);
    expect(set?.value).toBeTruthy();
    expect(set?.httpOnly).toBe(true);
    const fresh = (await decode({ token: set!.value, secret: SECRET }))!;
    expect(fresh.email).toBe(EMAIL);
    expect(fresh.authAt).toBe(changedAt + 1);
    await expect(runJwt(fresh)).resolves.toMatchObject({ email: EMAIL });
  });

  it('a request from another origin, or with no Origin, is refused before anything runs', async () => {
    const cookie = await sessionCookie(Date.now());
    const body = { currentPassword: OLD, newPassword: NEW, confirmPassword: NEW };
    expect((await POST(req(body, cookie, IP, 'https://evil.example'))).status).toBe(403);
    expect((await POST(req(body, cookie, IP, null))).status).toBe(403);
    expect(user().passwordChangedAt).toBeNull();
    vi.stubEnv('APP_BASE_URL', 'https://www.mcidocs.xyz');
    expect((await POST(req(body, cookie, IP, 'https://www.mcidocs.xyz'))).status).toBe(200);
  });

  it('a non-JSON body is refused', async () => {
    const r = new NextRequest('http://localhost:3000/api/auth/change-password', {
      method: 'POST',
      headers: { 'content-type': 'text/plain', origin: 'http://localhost:3000', cookie: `${COOKIE}=${await sessionCookie(Date.now())}` },
      body: JSON.stringify({ currentPassword: OLD, newPassword: NEW }),
    });
    expect((await POST(r)).status).toBe(415);
    expect(user().passwordChangedAt).toBeNull();
  });
});
