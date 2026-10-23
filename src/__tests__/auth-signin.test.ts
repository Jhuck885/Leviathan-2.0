import { beforeEach, describe, expect, it, vi } from 'vitest';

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
    const results = await Promise.all(Array.from({ length: 30 }, () => authorize('a@motorcontrols.com', 'Wrong#pass1')));
    expect(results.every((r) => r === null)).toBe(true);
    expect(m.verify.mock.calls.length).toBeLessThanOrEqual(5);
    m.verify.mockClear();
    expect(await authorize('a@motorcontrols.com', GOOD)).toBeNull();
    expect(m.verify).not.toHaveBeenCalled();
  });

  it('the locked email still signs in from another IP', async () => {
    for (let i = 0; i < 6; i++) await authorize('a@motorcontrols.com', 'Wrong#pass1');
    expect(await authorize('a@motorcontrols.com', GOOD, '198.51.100.9')).toMatchObject({ email: 'a@motorcontrols.com' });
  });

  it('success clears the email counters', async () => {
    await authorize('a@motorcontrols.com', 'Wrong#pass1');
    expect(await authorize('a@motorcontrols.com', GOOD)).toMatchObject({ email: 'a@motorcontrols.com' });
    expect([...m.fake!.rows.keys()].filter((k) => k.startsWith('email'))).toEqual([]);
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
  it('15-day rolling session refreshed daily', () => {
    expect(authOptions.session).toMatchObject({ strategy: 'jwt', maxAge: 15 * 86400, updateAge: 86400 });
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

  it('accounts with no recorded change keep working; older tokens fall back to iat', () => {
    expect(isTokenStale({ authAt: 1 }, null)).toBe(false);
    expect(isTokenStale({ iat: 100 }, 100_001)).toBe(true);
    expect(isTokenStale({ iat: 100 }, 99_000)).toBe(false);
  });
});
