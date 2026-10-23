// Sign-in throttle kept in Postgres (AuthThrottle). Two keys per attempt:
// the email (5 failures in 15 min locks it for 15 min) and the client IP
// (20 failures in 15 min locks it for 15 min). Keys are hashed so the table
// holds no raw emails or addresses.
import { createHash } from 'node:crypto';
import { prisma } from './prisma';

export interface ThrottlePolicy {
  maxFailures: number;
  windowMs: number;
  lockMs: number;
}

const MIN = 60 * 1000;
export const EMAIL_POLICY: ThrottlePolicy = { maxFailures: 5, windowMs: 15 * MIN, lockMs: 15 * MIN };
export const IP_POLICY: ThrottlePolicy = { maxFailures: 20, windowMs: 15 * MIN, lockMs: 15 * MIN };

export interface ThrottleState {
  failures: number;
  windowStart: Date;
  lockedUntil: Date | null;
}

export function isLocked(state: ThrottleState | null | undefined, now: Date): boolean {
  return !!state?.lockedUntil && state.lockedUntil.getTime() > now.getTime();
}

/** State after one more failed attempt. Pure; the caller persists it. */
export function nextFailureState(
  prev: ThrottleState | null | undefined,
  now: Date,
  policy: ThrottlePolicy
): ThrottleState {
  const t = now.getTime();
  const windowOpen = !!prev && t - prev.windowStart.getTime() < policy.windowMs;
  const failures = windowOpen ? prev!.failures + 1 : 1;
  const windowStart = windowOpen ? prev!.windowStart : now;
  let lockedUntil = prev?.lockedUntil && prev.lockedUntil.getTime() > t ? prev.lockedUntil : null;
  if (failures >= policy.maxFailures) lockedUntil = new Date(t + policy.lockMs);
  return { failures, windowStart, lockedUntil };
}

function hashKey(kind: 'email' | 'ip', value: string): string {
  return `${kind}:${createHash('sha256').update(`${kind}:${value}`).digest('hex')}`;
}

export function emailThrottleKey(normalizedEmail: string): string {
  return hashKey('email', normalizedEmail);
}

export function ipThrottleKey(ip: string): string {
  return hashKey('ip', ip);
}

type HeaderBag = Headers | Record<string, string | string[] | undefined> | undefined | null;

/** First hop of x-forwarded-for (Vercel sets it), then x-real-ip; '' when unknown. */
export function clientIpFromHeaders(headers: HeaderBag): string {
  if (!headers) return '';
  const get = (name: string): string => {
    if (typeof (headers as Headers).get === 'function') return (headers as Headers).get(name) || '';
    const v = (headers as Record<string, string | string[] | undefined>)[name];
    return Array.isArray(v) ? v[0] || '' : v || '';
  };
  const xff = get('x-forwarded-for').split(',')[0]?.trim();
  if (xff) return xff.slice(0, 100);
  return get('x-real-ip').trim().slice(0, 100);
}

export interface ThrottleKeys {
  email: string;
  ip: string | null;
}

export function throttleKeys(normalizedEmail: string, ip: string): ThrottleKeys {
  return { email: emailThrottleKey(normalizedEmail), ip: ip ? ipThrottleKey(ip) : null };
}

/** True when either the email or the IP is currently locked. */
export async function isSignInLocked(keys: ThrottleKeys, now = new Date()): Promise<boolean> {
  const ids = [keys.email, keys.ip].filter((k): k is string => !!k);
  const rows = await prisma.authThrottle.findMany({ where: { key: { in: ids } } });
  return rows.some((r) => isLocked(r, now));
}

async function recordFailureFor(key: string, policy: ThrottlePolicy, now: Date): Promise<void> {
  await prisma.$transaction(async (tx) => {
    // Make sure the row exists, then lock it so concurrent failures count one by one.
    await tx.$executeRaw`INSERT INTO "AuthThrottle" ("key", "failures", "windowStart", "updatedAt")
      VALUES (${key}, 0, ${now}, ${now}) ON CONFLICT ("key") DO NOTHING`;
    const rows = await tx.$queryRaw<ThrottleState[]>`SELECT "failures", "windowStart", "lockedUntil"
      FROM "AuthThrottle" WHERE "key" = ${key} FOR UPDATE`;
    const next = nextFailureState(rows[0], now, policy);
    await tx.authThrottle.update({ where: { key }, data: next });
  });
}

export async function recordSignInFailure(keys: ThrottleKeys, now = new Date()): Promise<void> {
  await recordFailureFor(keys.email, EMAIL_POLICY, now);
  if (keys.ip) await recordFailureFor(keys.ip, IP_POLICY, now);
}

/** A successful sign-in clears the email counter (the IP counter runs out on its own). */
export async function clearEmailThrottle(keys: ThrottleKeys): Promise<void> {
  await prisma.authThrottle.deleteMany({ where: { key: keys.email } });
}
