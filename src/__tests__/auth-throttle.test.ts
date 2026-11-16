import { describe, expect, it, vi } from 'vitest';

const fake = vi.hoisted(() => ({ current: null as null | ReturnType<typeof import('./helpers/fake-throttle-prisma').makeFakeThrottlePrisma> }));
vi.mock('@/lib/prisma', async () => {
  const { makeFakeThrottlePrisma } = await import('./helpers/fake-throttle-prisma');
  fake.current = makeFakeThrottlePrisma();
  return { prisma: fake.current.prisma, isDatabaseConfigured: () => true };
});

import {
  EMAIL_IP_POLICY,
  IP_POLICY,
  clientIpFromHeaders,
  emailThrottleKey,
  emailIpThrottleKey,
  ipThrottleKey,
  isLocked,
  nextFailureState,
  releasedState,
  reserveSignInAttempt,
  recordSignInSuccess,
  throttleKeys,
  type ThrottleState,
} from '@/lib/auth-throttle';

const MIN = 60_000;
const t0 = new Date('2026-10-23T19:00:00Z');
const at = (ms: number) => new Date(t0.getTime() + ms);

function fail(times: number, policy = EMAIL_IP_POLICY, start: ThrottleState | null = null, stepMs = 1000) {
  let s = start;
  for (let i = 0; i < times; i++) s = nextFailureState(s, at(i * stepMs), policy);
  return s!;
}

describe('sign-in throttle', () => {
  it('limits: email+IP 5, IP 20, both per 15 minutes', () => {
    expect([EMAIL_IP_POLICY.maxFailures, IP_POLICY.maxFailures]).toEqual([5, 20]);
    for (const p of [EMAIL_IP_POLICY, IP_POLICY]) expect([p.windowMs, p.lockMs]).toEqual([15 * MIN, 15 * MIN]);
  });

  it('locks on the 5th attempt within 15 minutes, for 15 minutes', () => {
    expect(isLocked(fail(4), at(4000))).toBe(false);
    const five = fail(5);
    expect(five.lockedUntil?.getTime()).toBe(at(4000).getTime() + 15 * MIN);
    expect(isLocked(five, at(4000 + 15 * MIN - 1))).toBe(true);
    expect(isLocked(five, at(4000 + 15 * MIN))).toBe(false);
  });

  it('attempts spread beyond the window do not lock', () => {
    expect(isLocked(fail(10, EMAIL_IP_POLICY, null, 4 * MIN), at(36 * MIN))).toBe(false);
  });

  it('a new attempt after the window starts a fresh count', () => {
    const later = nextFailureState(fail(5), at(31 * MIN), EMAIL_IP_POLICY);
    expect(later).toEqual({ failures: 1, windowStart: at(31 * MIN), lockedUntil: null });
  });

  it('a fresh row (0 failures, window now) counts the first attempt as 1', () => {
    expect(nextFailureState({ failures: 0, windowStart: t0, lockedUntil: null }, t0, IP_POLICY).failures).toBe(1);
  });

  it('releasing an attempt lowers the count and drops a lock that attempt set', () => {
    const twenty = fail(20, IP_POLICY);
    expect(releasedState(twenty, IP_POLICY)).toEqual({ failures: 19, windowStart: twenty.windowStart, lockedUntil: null });
    expect(releasedState({ failures: 0, windowStart: t0, lockedUntil: null }, IP_POLICY).failures).toBe(0);
  });

  it('client IP: x-vercel-forwarded-for, then x-real-ip, then first x-forwarded-for hop', () => {
    expect(clientIpFromHeaders({ 'x-vercel-forwarded-for': '192.0.2.1', 'x-real-ip': '198.51.100.2', 'x-forwarded-for': '203.0.113.7' })).toBe('192.0.2.1');
    expect(clientIpFromHeaders(new Headers({ 'x-real-ip': '198.51.100.2', 'x-forwarded-for': '203.0.113.7' }))).toBe('198.51.100.2');
    expect(clientIpFromHeaders({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1' })).toBe('203.0.113.7');
    expect(clientIpFromHeaders({})).toBe('');
    expect(clientIpFromHeaders(undefined)).toBe('');
  });

  it('stores hashed keys only', () => {
    const e = 'jhuckabee@motorcontrols.com';
    for (const k of [emailThrottleKey(e), emailIpThrottleKey(e, '203.0.113.7'), ipThrottleKey('203.0.113.7')]) {
      expect(k).toMatch(/^(email|emailip|ip):[0-9a-f]{64}$/);
      expect(k).not.toContain('jhuckabee');
      expect(k).not.toContain('203.0.113');
    }
  });
});

describe('reserve before verify (store)', () => {
  it('parallel reservations for one email+IP allow exactly 5, then refuse', async () => {
    fake.current!.rows.clear();
    const keys = throttleKeys('a@motorcontrols.com', '203.0.113.7');
    const results = await Promise.all(Array.from({ length: 30 }, () => reserveSignInAttempt(keys, t0)));
    expect(results.filter(Boolean)).toHaveLength(5);
    expect(fake.current!.rows.get(keys.emailIp)?.failures).toBe(5);
  });

  it('another IP is not locked out by the email+IP lock', async () => {
    fake.current!.rows.clear();
    const bad = throttleKeys('vert@motorcontrols.com', '203.0.113.7');
    for (let i = 0; i < 10; i++) await reserveSignInAttempt(bad, t0);
    expect(await reserveSignInAttempt(throttleKeys('vert@motorcontrols.com', '198.51.100.9'), t0)).toBe(true);
  });

  it('attempts on one email from many IPs never lock that email out from another IP', async () => {
    fake.current!.rows.clear();
    // 100 attempts: twice the old email-only cap of 50.
    for (let i = 0; i < 20; i++) {
      for (let j = 0; j < 5; j++) await reserveSignInAttempt(throttleKeys('v@motorcontrols.com', `10.0.${i}.1`), t0);
    }
    expect(await reserveSignInAttempt(throttleKeys('v@motorcontrols.com', '10.9.9.9'), t0)).toBe(true);
    // Each of those pairs is locked, and nothing keyed on the email alone was written.
    expect(await reserveSignInAttempt(throttleKeys('v@motorcontrols.com', '10.0.7.1'), t0)).toBe(false);
    expect(fake.current!.rows.has(throttleKeys('v@motorcontrols.com', '10.0.7.1').email)).toBe(false);
  });

  it('the email+IP pair locks after 5 attempts, from that IP only', async () => {
    fake.current!.rows.clear();
    const keys = throttleKeys('w@motorcontrols.com', '203.0.113.9');
    for (let i = 0; i < 5; i++) expect(await reserveSignInAttempt(keys, t0)).toBe(true);
    expect(await reserveSignInAttempt(keys, t0)).toBe(false);
    expect(await reserveSignInAttempt(throttleKeys('w@motorcontrols.com', '203.0.113.10'), t0)).toBe(true);
  });

  it('success clears email and email+IP rows, gives the IP its attempt back, and tolerates missing rows', async () => {
    fake.current!.rows.clear();
    const keys = throttleKeys('a@motorcontrols.com', '203.0.113.7');
    await reserveSignInAttempt(keys, t0);
    await reserveSignInAttempt(keys, t0);
    await recordSignInSuccess(keys, t0);
    expect(fake.current!.rows.has(keys.email)).toBe(false);
    expect(fake.current!.rows.has(keys.emailIp)).toBe(false);
    expect(fake.current!.rows.get(keys.ip!)?.failures).toBe(1);
    await expect(Promise.all([recordSignInSuccess(keys, t0), recordSignInSuccess(keys, t0)])).resolves.toBeDefined();
  });
});
