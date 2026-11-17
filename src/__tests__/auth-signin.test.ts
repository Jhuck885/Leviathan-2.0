import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  verify: vi.fn(),
  changedAt: vi.fn(),
  fake: null as null | ReturnType<typeof import('./helpers/fake-throttle-prisma').makeFakeThrottlePrisma>,
}));

vi.mock('@/lib/auth-users', () => ({
  authConfigured: () => true,
  normalizeEmail: (e: string) => e.trim().toLowerCase(),
  verifyUserCredentials: m.verify,
  getPasswordChangedAt: m.changedAt,
}));
vi.mock('@/lib/prisma', async () => {
  const { makeFakeThrottlePrisma } = await import('./helpers/fake-throttle-prisma');
  m.fake = makeFakeThrottlePrisma();
  return { prisma: m.fake.prisma, isDatabaseConfigured: () => true };
});

import { authOptions, isTokenStale } from '@/lib/auth';

type Authorize = (c: Record<string, string>, req: unknown) => Promise<unknown>;
const provider = authOptions.providers[0] as unknown as { options: { authorize: Authorize } };
const authorize = (email: string, password: string, ip = '203.0.113.7') =>
  provider.options.authorize({ email, password }, { headers: { 'x-forwarded-for': ip } });
// A locked key makes authorize throw LOCKED:<minutes>; next-auth hands that to the client as res.error.
const outcome = (p: Promise<unknown>) => p.catch((e: Error) => e.message);
const jwt = authOptions.callbacks!.jwt! as unknown as (a: { token: Record<string, unknown>; user?: unknown }) => Promise<Record<string, unknown>>;

const GOOD = 'Right#pass1';
beforeEach(() => {
  m.verify.mockReset();
  m.changedAt.mockReset();
  m.fake!.rows.clear();
  // Slow, async "bcrypt" so parallel requests really overlap.
  m.verify.mockImplementation(async (email: string, pw: string) => {
    await new Promise((r) => setTimeout(r, 5));
    return pw === GOOD ? { email, name: 'A' } : null;
  });
});

describe('credentials sign-in', () => {
  it('30 parallel wrong guesses for one email run at most 5 password checks; the right password is then refused', async () => {
    const results = await Promise.all(Array.from({ length: 30 }, () => outcome(authorize('a@motorcontrols.com', 'Wrong#pass1'))));
    expect(results.every((r) => r === null || r === 'LOCKED:15')).toBe(true);
    expect(results.filter((r) => r === 'LOCKED:15').length).toBeGreaterThanOrEqual(25);
    expect(m.verify.mock.calls.length).toBeLessThanOrEqual(5);
    m.verify.mockClear();
    expect(await outcome(authorize('a@motorcontrols.com', GOOD))).toBe('LOCKED:15');
    expect(m.verify).not.toHaveBeenCalled();
  });

  it('an unknown email locks the same way, with the same minutes', async () => {
    m.verify.mockResolvedValue(null);
    const seen = [];
    for (let i = 0; i < 6; i++) seen.push(await outcome(authorize('nobody@motorcontrols.com', 'Wrong#pass1')));
    expect(seen).toEqual([null, null, null, null, null, 'LOCKED:15']);
  });

  it('the locked email still signs in from another IP', async () => {
    for (let i = 0; i < 6; i++) await outcome(authorize('a@motorcontrols.com', 'Wrong#pass1'));
    expect(await authorize('a@motorcontrols.com', GOOD, '198.51.100.9')).toMatchObject({ email: 'a@motorcontrols.com' });
  });

  it('success clears the email+IP counter, keeps earlier failures on the email cap, and marks the address known', async () => {
    await authorize('a@motorcontrols.com', 'Wrong#pass1');
    expect(await authorize('a@motorcontrols.com', GOOD)).toMatchObject({ email: 'a@motorcontrols.com' });
    const keys = [...m.fake!.rows.keys()];
    expect(keys.filter((k) => k.startsWith('emailip:'))).toEqual([]);
    const email = keys.find((k) => k.startsWith('email:'))!;
    expect(m.fake!.rows.get(email)?.failures).toBe(1);
    const known = keys.find((k) => k.startsWith('emailipknown:'))!;
    expect(m.fake!.rows.get(known)?.failures).toBe(1);
  });

  it('a throttle database error refuses quietly (no thrown message, no password check)', async () => {
    const spy = vi.spyOn(m.fake!.prisma, '$transaction').mockRejectedValueOnce(new Error('P1001 raw prisma text'));
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(authorize('a@motorcontrols.com', GOOD)).resolves.toBeNull();
    expect(m.verify).not.toHaveBeenCalled();
    spy.mockRestore();
    err.mockRestore();
  });
});

describe('session lifetime and password-change invalidation', () => {
  // These tokens use small epoch times; keep "now" just after them so the 30-day limit is not hit.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(10_000);
  });
  afterEach(() => vi.useRealTimers());

  it('7-day rolling session refreshed daily', () => {
    expect(authOptions.session).toMatchObject({ strategy: 'jwt', maxAge: 7 * 86400, updateAge: 86400 });
  });

  it('stamps authAt at sign-in', async () => {
    const before = Date.now();
    const t = await jwt({ token: {}, user: { email: 'a@motorcontrols.com', name: 'A' } });
    expect(t.authAt).toBeGreaterThanOrEqual(before);
    expect(m.changedAt).not.toHaveBeenCalled();
  });

  it('keeps a session signed in after the last password change', async () => {
    m.changedAt.mockResolvedValue({ exists: true, changedAtMs: 1_000 });
    const t = { email: 'a@motorcontrols.com', authAt: 2_000 };
    await expect(jwt({ token: t })).resolves.toBe(t);
  });

  it('ends a session signed in before the password changed', async () => {
    m.changedAt.mockResolvedValue({ exists: true, changedAtMs: 3_000 });
    await expect(jwt({ token: { email: 'a@motorcontrols.com', authAt: 2_000 } })).rejects.toThrow();
  });

  it('ends a session whose user no longer exists', async () => {
    m.changedAt.mockResolvedValue({ exists: false, changedAtMs: null });
    await expect(jwt({ token: { email: 'gone@motorcontrols.com', authAt: 2_000 } })).rejects.toThrow();
  });

  it('keeps the session when the lookup itself fails', async () => {
    m.changedAt.mockRejectedValue(new Error('db down'));
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const t = { email: 'a@motorcontrols.com', authAt: 2_000 };
    await expect(jwt({ token: t })).resolves.toBe(t);
    err.mockRestore();
  });

  it('a session past 30 days since sign-in ends even while the database is down (checked first)', async () => {
    m.changedAt.mockReset();
    m.changedAt.mockRejectedValue(new Error('db down'));
    vi.setSystemTime(2_000 + 30 * 86400_000 + 1);
    await expect(jwt({ token: { email: 'a@motorcontrols.com', authAt: 2_000 } })).rejects.toThrow('Session ended');
    expect(m.changedAt).not.toHaveBeenCalled();
  });

  it('a token with no sign-in time is ended once, without a database lookup', async () => {
    m.changedAt.mockReset();
    m.changedAt.mockResolvedValue({ exists: true, changedAtMs: null });
    await expect(jwt({ token: { email: 'a@motorcontrols.com', iat: 9 } })).rejects.toThrow('Session ended');
    expect(m.changedAt).not.toHaveBeenCalled();
  });

  it('accounts with no recorded change keep working; older tokens fall back to iat', () => {
    expect(isTokenStale({ authAt: 1 }, null)).toBe(false);
    expect(isTokenStale({ iat: 100 }, 100_001)).toBe(true);
    expect(isTokenStale({ iat: 100 }, 99_000)).toBe(false);
  });
});
