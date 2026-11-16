import { describe, expect, it } from 'vitest';
import type { JWT } from 'next-auth/jwt';
import { SESSION_ABSOLUTE_MAX_MS, SESSION_IDLE_MAX_AGE_S, authOptions, isPastSessionLimit } from '@/lib/auth';

const DAY_MS = 24 * 60 * 60 * 1000;

describe('session lifetime', () => {
  it('ends after 7 days without use, and 30 days after sign-in at most', () => {
    expect(authOptions.session?.maxAge).toBe(SESSION_IDLE_MAX_AGE_S);
    expect(SESSION_IDLE_MAX_AGE_S).toBe(7 * 24 * 60 * 60);
    expect(SESSION_ABSOLUTE_MAX_MS).toBe(30 * DAY_MS);
  });

  it('a session older than 30 days since sign-in is past the limit', () => {
    const now = Date.UTC(2026, 10, 16);
    expect(isPastSessionLimit({ authAt: now - 29 * DAY_MS } as JWT, now)).toBe(false);
    expect(isPastSessionLimit({ authAt: now - 30 * DAY_MS } as JWT, now)).toBe(false);
    expect(isPastSessionLimit({ authAt: now - 30 * DAY_MS - 1 } as JWT, now)).toBe(true);
  });

  it('a token without a sign-in time (from before the limit) is ended once, even with a fresh iat', () => {
    const now = Date.UTC(2026, 10, 16);
    expect(isPastSessionLimit({ iat: Math.floor(now / 1000) } as JWT, now)).toBe(true);
    expect(isPastSessionLimit({} as JWT, now)).toBe(true);
  });

  it('the jwt callback ends a session past the limit before any database check', async () => {
    const jwt = authOptions.callbacks!.jwt!;
    const token = { email: 'w@motorcontrols.com', authAt: Date.now() - 31 * DAY_MS } as JWT;
    await expect(jwt({ token } as Parameters<typeof jwt>[0])).rejects.toThrow('Session ended');
  });
});
