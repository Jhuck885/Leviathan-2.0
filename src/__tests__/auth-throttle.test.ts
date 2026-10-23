import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/prisma', () => ({ prisma: {}, isDatabaseConfigured: () => false }));

import {
  EMAIL_POLICY,
  IP_POLICY,
  clientIpFromHeaders,
  emailThrottleKey,
  ipThrottleKey,
  isLocked,
  nextFailureState,
  type ThrottleState,
} from '@/lib/auth-throttle';

const MIN = 60_000;
const t0 = new Date('2026-10-23T19:00:00Z');
const at = (ms: number) => new Date(t0.getTime() + ms);

function fail(times: number, policy = EMAIL_POLICY, start: ThrottleState | null = null, stepMs = 1000) {
  let s = start;
  for (let i = 0; i < times; i++) s = nextFailureState(s, at(i * stepMs), policy);
  return s!;
}

describe('sign-in throttle', () => {
  it('locks an email on the 5th failure within 15 minutes, for 15 minutes', () => {
    const four = fail(4);
    expect(four.failures).toBe(4);
    expect(isLocked(four, at(4000))).toBe(false);
    const five = fail(5);
    expect(five.lockedUntil?.getTime()).toBe(at(4000).getTime() + 15 * MIN);
    expect(isLocked(five, at(4000 + 15 * MIN - 1))).toBe(true);
    expect(isLocked(five, at(4000 + 15 * MIN))).toBe(false);
  });

  it('failures spread beyond the window do not lock', () => {
    const s = fail(10, EMAIL_POLICY, null, 4 * MIN); // one every 4 min
    expect(isLocked(s, at(36 * MIN))).toBe(false);
  });

  it('a new failure after the window starts a fresh count', () => {
    const five = fail(5);
    const later = nextFailureState(five, at(31 * MIN), EMAIL_POLICY);
    expect(later.failures).toBe(1);
    expect(later.windowStart).toEqual(at(31 * MIN));
    expect(later.lockedUntil).toBeNull();
  });

  it('per-IP cap is 20 failures in 15 minutes', () => {
    expect(isLocked(fail(19, IP_POLICY), at(19_000))).toBe(false);
    expect(isLocked(fail(20, IP_POLICY), at(20_000))).toBe(true);
  });

  it('a fresh row (0 failures, window now) counts the first failure as 1', () => {
    const s = nextFailureState({ failures: 0, windowStart: t0, lockedUntil: null }, t0, EMAIL_POLICY);
    expect(s.failures).toBe(1);
  });

  it('uses the first x-forwarded-for hop, then x-real-ip', () => {
    expect(clientIpFromHeaders({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1' })).toBe('203.0.113.7');
    expect(clientIpFromHeaders(new Headers({ 'x-real-ip': '198.51.100.2' }))).toBe('198.51.100.2');
    expect(clientIpFromHeaders({})).toBe('');
    expect(clientIpFromHeaders(undefined)).toBe('');
  });

  it('stores hashed keys only', () => {
    const k = emailThrottleKey('jhuckabee@motorcontrols.com');
    expect(k).toMatch(/^email:[0-9a-f]{64}$/);
    expect(k).not.toContain('jhuckabee');
    expect(ipThrottleKey('203.0.113.7')).toMatch(/^ip:[0-9a-f]{64}$/);
  });
});
