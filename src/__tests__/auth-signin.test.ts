import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  verify: vi.fn(),
  changedAt: vi.fn(),
  locked: vi.fn(),
  recordFail: vi.fn(),
  clear: vi.fn(),
}));

vi.mock('@/lib/auth-users', () => ({
  authConfigured: () => true,
  normalizeEmail: (e: string) => e.trim().toLowerCase(),
  verifyUserCredentials: m.verify,
  getPasswordChangedAt: m.changedAt,
}));
vi.mock('@/lib/auth-throttle', async (orig) => ({
  ...(await orig<typeof import('@/lib/auth-throttle')>()),
  isSignInLocked: m.locked,
  recordSignInFailure: m.recordFail,
  clearEmailThrottle: m.clear,
}));
vi.mock('@/lib/prisma', () => ({ prisma: {}, isDatabaseConfigured: () => true }));

import { authOptions, isTokenStale } from '@/lib/auth';

type Authorize = (c: Record<string, string>, req: unknown) => Promise<unknown>;
const provider = authOptions.providers[0] as unknown as { options: { authorize: Authorize } };
const authorize = (email: string, password: string) =>
  provider.options.authorize({ email, password }, { headers: { 'x-forwarded-for': '203.0.113.7' } });
const jwt = authOptions.callbacks!.jwt! as unknown as (a: { token: Record<string, unknown>; user?: unknown }) => Promise<Record<string, unknown>>;

beforeEach(() => {
  Object.values(m).forEach((f) => f.mockReset());
  m.locked.mockResolvedValue(false);
});

describe('credentials sign-in', () => {
  it('locked email/IP is refused without checking the password', async () => {
    m.locked.mockResolvedValue(true);
    expect(await authorize('A@motorcontrols.com', 'whatever')).toBeNull();
    expect(m.verify).not.toHaveBeenCalled();
    expect(m.recordFail).not.toHaveBeenCalled();
  });

  it('wrong password records a failure on the email and IP keys', async () => {
    m.verify.mockResolvedValue(null);
    expect(await authorize(' A@motorcontrols.com ', 'bad')).toBeNull();
    expect(m.recordFail).toHaveBeenCalledTimes(1);
    const keys = m.recordFail.mock.calls[0][0];
    expect(keys.email).toMatch(/^email:/);
    expect(keys.ip).toMatch(/^ip:/);
    expect(m.clear).not.toHaveBeenCalled();
  });

  it('success clears the email counter', async () => {
    m.verify.mockResolvedValue({ email: 'a@motorcontrols.com', name: 'A' });
    expect(await authorize('a@motorcontrols.com', 'good')).toMatchObject({ email: 'a@motorcontrols.com' });
    expect(m.clear).toHaveBeenCalledTimes(1);
    expect(m.recordFail).not.toHaveBeenCalled();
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
    m.changedAt.mockResolvedValue(1_000);
    const t = { email: 'a@motorcontrols.com', authAt: 2_000 };
    await expect(jwt({ token: t })).resolves.toBe(t);
  });

  it('ends a session signed in before the password changed', async () => {
    m.changedAt.mockResolvedValue(3_000);
    await expect(jwt({ token: { email: 'a@motorcontrols.com', authAt: 2_000 } })).rejects.toThrow();
  });

  it('accounts with no recorded change keep working; older tokens fall back to iat', () => {
    expect(isTokenStale({ authAt: 1 }, null)).toBe(false);
    expect(isTokenStale({ iat: 100 }, 100_001)).toBe(true);
    expect(isTokenStale({ iat: 100 }, 99_000)).toBe(false);
  });
});
