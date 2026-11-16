import { describe, expect, it, vi } from 'vitest';

const fake = vi.hoisted(() => ({ current: null as null | ReturnType<typeof import('./helpers/fake-throttle-prisma').makeFakeThrottlePrisma> }));
vi.mock('@/lib/prisma', async () => {
  const { makeFakeThrottlePrisma } = await import('./helpers/fake-throttle-prisma');
  fake.current = makeFakeThrottlePrisma();
  return { prisma: fake.current.prisma, isDatabaseConfigured: () => true };
});

import {
  EMAIL_IP_POLICY,
  EMAIL_SOFT_POLICY,
  IP_POLICY,
  KNOWN_ADDRESS_MS,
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
  it('limits: email+IP 5, IP 100, email 40 (unknown addresses only), all per 15 minutes', () => {
    expect([EMAIL_IP_POLICY.maxFailures, IP_POLICY.maxFailures, EMAIL_SOFT_POLICY.maxFailures]).toEqual([5, 100, 40]);
    for (const p of [EMAIL_IP_POLICY, IP_POLICY, EMAIL_SOFT_POLICY]) expect([p.windowMs, p.lockMs]).toEqual([15 * MIN, 15 * MIN]);
    expect(KNOWN_ADDRESS_MS).toBe(30 * 24 * 60 * MIN);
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

  it('failures on one email from many new addresses reach the email cap (40), then new addresses wait', async () => {
    fake.current!.rows.clear();
    const E = 'v@motorcontrols.com';
    let allowed = 0;
    for (let i = 0; i < 20; i++) {
      for (let j = 0; j < 3; j++) if (await reserveSignInAttempt(throttleKeys(E, `10.0.${i}.1`), t0)) allowed++;
    }
    expect(allowed).toBe(EMAIL_SOFT_POLICY.maxFailures);
    expect(await reserveSignInAttempt(throttleKeys(E, '10.9.9.9'), t0)).toBe(false);
    // The cap ends with its window.
    expect(await reserveSignInAttempt(throttleKeys(E, '10.9.9.9'), at(15 * MIN))).toBe(true);
  });

  it('an address that signed in to the account recently still signs in past the email cap', async () => {
    fake.current!.rows.clear();
    const E = 'owner@motorcontrols.com';
    const home = throttleKeys(E, '198.51.100.20');
    expect(await reserveSignInAttempt(home, t0)).toBe(true);
    await recordSignInSuccess(home, t0);
    for (let i = 0; i < 50; i++) await reserveSignInAttempt(throttleKeys(E, `10.1.${i}.1`), at(MIN));
    expect(await reserveSignInAttempt(throttleKeys(E, '10.9.9.9'), at(MIN))).toBe(false);
    expect(await reserveSignInAttempt(home, at(MIN))).toBe(true);
    await recordSignInSuccess(home, at(MIN));
    // Known for 30 days from the last success; after that the address is new again.
    for (let i = 0; i < 40; i++) await reserveSignInAttempt(throttleKeys(E, `10.2.${i}.1`), at(31 * 24 * 60 * MIN));
    expect(await reserveSignInAttempt(home, at(31 * 24 * 60 * MIN))).toBe(false);
  });

  it('a successful sign-in from a new address does not reset the email cap', async () => {
    fake.current!.rows.clear();
    const E = 'x@motorcontrols.com';
    for (let i = 0; i < 10; i++) await reserveSignInAttempt(throttleKeys(E, `10.3.${i}.1`), t0);
    const k = throttleKeys(E, '198.51.100.30');
    await reserveSignInAttempt(k, t0);
    await recordSignInSuccess(k, t0);
    // Its own counted attempt is handed back; the other 10 stay.
    expect(fake.current!.rows.get(k.email)?.failures).toBe(10);
  });

  it('one shared office address allows 100 failed sign-ins across accounts in 15 minutes, then waits', async () => {
    fake.current!.rows.clear();
    const office = '203.0.113.50';
    let allowed = 0;
    for (let u = 0; u < 25; u++) {
      for (let j = 0; j < 4; j++) if (await reserveSignInAttempt(throttleKeys(`user${u}@motorcontrols.com`, office), t0)) allowed++;
    }
    expect(allowed).toBe(100);
    expect(await reserveSignInAttempt(throttleKeys('user99@motorcontrols.com', office), t0)).toBe(false);
  });

  it('the email+IP pair locks after 5 attempts, from that IP only', async () => {
    fake.current!.rows.clear();
    const keys = throttleKeys('w@motorcontrols.com', '203.0.113.9');
    for (let i = 0; i < 5; i++) expect(await reserveSignInAttempt(keys, t0)).toBe(true);
    expect(await reserveSignInAttempt(keys, t0)).toBe(false);
    expect(await reserveSignInAttempt(throttleKeys('w@motorcontrols.com', '203.0.113.10'), t0)).toBe(true);
  });

  it('success clears the email+IP row, hands back the counted attempts, marks the address known, tolerates missing rows', async () => {
    fake.current!.rows.clear();
    const keys = throttleKeys('a@motorcontrols.com', '203.0.113.7');
    await reserveSignInAttempt(keys, t0);
    await reserveSignInAttempt(keys, t0);
    await recordSignInSuccess(keys, t0);
    expect(fake.current!.rows.get(keys.email)?.failures).toBe(1);
    expect(fake.current!.rows.has(keys.emailIp)).toBe(false);
    expect(fake.current!.rows.get(keys.known)?.failures).toBe(1);
    expect(keys.known).toMatch(/^emailipknown:[0-9a-f]{64}$/);
    expect(fake.current!.rows.get(keys.ip!)?.failures).toBe(1);
    await expect(Promise.all([recordSignInSuccess(keys, t0), recordSignInSuccess(keys, t0)])).resolves.toBeDefined();
  });
});
