// Sign-in throttle kept in Postgres (AuthThrottle). Each attempt is counted
// against two keys, both hashed so the table holds no raw emails or addresses:
//   email+IP  5 per 15 min  -> that pair is locked for 15 min
//   IP       20 per 15 min  -> that IP is locked for 15 min
// There is no lock on the email alone, so attempts from elsewhere cannot lock the
// account's owner out of signing in from their own address.
// The attempt is reserved (counted) in one transaction BEFORE the password is
// checked, so parallel requests cannot run more checks than the limits allow.
import { createHash } from 'node:crypto';
import { prisma } from './prisma';

export interface ThrottlePolicy {
  maxFailures: number;
  windowMs: number;
  lockMs: number;
}

const MIN = 60 * 1000;
export const EMAIL_IP_POLICY: ThrottlePolicy = { maxFailures: 5, windowMs: 15 * MIN, lockMs: 15 * MIN };
export const IP_POLICY: ThrottlePolicy = { maxFailures: 20, windowMs: 15 * MIN, lockMs: 15 * MIN };
/** Server PDF renders (Generate PDF) per signed-in user: 30 an hour. */
export const PUBLISH_USER_POLICY: ThrottlePolicy = { maxFailures: 30, windowMs: 60 * MIN, lockMs: 15 * MIN };
/** Upload tokens (section PDFs and large print HTML) per signed-in user: 300 an hour. */
export const UPLOAD_USER_POLICY: ThrottlePolicy = { maxFailures: 300, windowMs: 60 * MIN, lockMs: 15 * MIN };
/** Register attempts per IP: 10 an hour, counted per request. */
export const REGISTER_IP_POLICY: ThrottlePolicy = { maxFailures: 10, windowMs: 60 * MIN, lockMs: 15 * MIN };

export interface ThrottleState {
  failures: number;
  windowStart: Date;
  lockedUntil: Date | null;
}

export function isLocked(state: ThrottleState | null | undefined, now: Date): boolean {
  return !!state?.lockedUntil && state.lockedUntil.getTime() > now.getTime();
}

/** State after one more counted attempt. Pure; the caller persists it. */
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

/** Hand back one reserved attempt after a successful sign-in. Pure. */
export function releasedState(prev: ThrottleState, policy: ThrottlePolicy): ThrottleState {
  const failures = Math.max(0, prev.failures - 1);
  // Allowed attempts only run while unlocked, so a lock with the count now
  // under the limit was set by this very attempt.
  const lockedUntil = failures < policy.maxFailures ? null : prev.lockedUntil;
  return { failures, windowStart: prev.windowStart, lockedUntil };
}

export type ThrottleKeyKind =
  | 'email' | 'ip' | 'emailip' | 'resetemail' | 'resetip' | 'pwchangeuserip' | 'registerip' | 'verifyemail' | 'verifyip'
  | 'publishuser' | 'uploaduser';

export function hashKey(kind: ThrottleKeyKind, value: string): string {
  return `${kind}:${createHash('sha256').update(`${kind}:${value}`).digest('hex')}`;
}

export function emailThrottleKey(normalizedEmail: string): string {
  return hashKey('email', normalizedEmail);
}

export function ipThrottleKey(ip: string): string {
  return hashKey('ip', ip);
}

export function emailIpThrottleKey(normalizedEmail: string, ip: string): string {
  return hashKey('emailip', `${normalizedEmail}|${ip}`);
}

type HeaderBag = Headers | Record<string, string | string[] | undefined> | undefined | null;

/** x-vercel-forwarded-for, then x-real-ip, then the first x-forwarded-for hop; '' when unknown. */
export function clientIpFromHeaders(headers: HeaderBag): string {
  if (!headers) return '';
  const get = (name: string): string => {
    if (typeof (headers as Headers).get === 'function') return (headers as Headers).get(name) || '';
    const v = (headers as Record<string, string | string[] | undefined>)[name];
    return Array.isArray(v) ? v[0] || '' : v || '';
  };
  for (const name of ['x-vercel-forwarded-for', 'x-real-ip', 'x-forwarded-for']) {
    const first = get(name).split(',')[0]?.trim();
    if (first) return first.slice(0, 100);
  }
  return '';
}

export interface ThrottleKeys {
  emailIp: string;
  email: string;
  ip: string | null;
}

export function throttleKeys(normalizedEmail: string, ip: string): ThrottleKeys {
  return {
    emailIp: emailIpThrottleKey(normalizedEmail, ip),
    email: emailThrottleKey(normalizedEmail),
    ip: ip ? ipThrottleKey(ip) : null,
  };
}

function keyPolicies(keys: ThrottleKeys): Array<[string, ThrottlePolicy]> {
  const list: Array<[string, ThrottlePolicy]> = [[keys.emailIp, EMAIL_IP_POLICY]];
  if (keys.ip) list.push([keys.ip, IP_POLICY]);
  // Fixed lock order across requests avoids deadlocks.
  return list.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}

/** The login form's [key, policy] list, for other password checks that share its throttle. */
export const signInKeyPolicies = keyPolicies;

/** Row-level operations inside one transaction. */
export interface ThrottleTx {
  /** Create missing rows, then lock and return all of them. */
  lockRows(keys: string[], now: Date): Promise<Map<string, ThrottleState>>;
  save(key: string, state: ThrottleState): Promise<void>;
}

export interface ThrottleStore {
  transaction<T>(fn: (tx: ThrottleTx) => Promise<T>): Promise<T>;
  /** Delete rows; missing rows are fine. */
  remove(keys: string[]): Promise<void>;
}

// The columns are TIMESTAMP(3) holding UTC (as Prisma writes them). Raw queries
// send plain UTC text so the database session time zone cannot shift the value.
function utc(d: Date | null): string | null {
  return d ? d.toISOString().replace('T', ' ').replace('Z', '') : null;
}

export const prismaThrottleStore: ThrottleStore = {
  transaction(fn) {
    return prisma.$transaction(async (tx) =>
      fn({
        async lockRows(keys, now) {
          for (const key of keys) {
            await tx.$executeRaw`INSERT INTO "AuthThrottle" ("key", "failures", "windowStart", "updatedAt")
              VALUES (${key}, 0, ${utc(now)}::timestamp(3), ${utc(now)}::timestamp(3)) ON CONFLICT ("key") DO NOTHING`;
          }
          const rows = await tx.$queryRaw<Array<ThrottleState & { key: string }>>`SELECT "key", "failures", "windowStart", "lockedUntil"
            FROM "AuthThrottle" WHERE "key" = ANY(${keys}) ORDER BY "key" FOR UPDATE`;
          return new Map(rows.map((r) => [r.key, r]));
        },
        async save(key, state) {
          await tx.$executeRaw`UPDATE "AuthThrottle" SET "failures" = ${state.failures},
            "windowStart" = ${utc(state.windowStart)}::timestamp(3), "lockedUntil" = ${utc(state.lockedUntil)}::timestamp(3),
            "updatedAt" = ${utc(new Date())}::timestamp(3) WHERE "key" = ${key}`;
        },
      })
    );
  },
  async remove(keys) {
    await prisma.authThrottle.deleteMany({ where: { key: { in: keys } } });
  },
};

/**
 * Count this attempt against every key before the password is checked.
 * Returns false (and counts nothing) when any key is locked.
 */
export async function reserveSignInAttempt(
  keys: ThrottleKeys,
  now = new Date(),
  store: ThrottleStore = prismaThrottleStore
): Promise<boolean> {
  return reserveAttempt(keyPolicies(keys), now, store);
}

/** Count one attempt against each [key, policy]; false (nothing counted) when any is locked. */
export async function reserveAttempt(
  entries: Array<[string, ThrottlePolicy]>,
  now = new Date(),
  store: ThrottleStore = prismaThrottleStore
): Promise<boolean> {
  return (await reserveAttemptDetailed(entries, now, store)).ok;
}

export type Reservation = { ok: true } | { ok: false; retryAfterMs: number };

/** Like reserveAttempt; when refused, says how long until the longest lock ends. */
export async function reserveAttemptDetailed(
  entries: Array<[string, ThrottlePolicy]>,
  now = new Date(),
  store: ThrottleStore = prismaThrottleStore
): Promise<Reservation> {
  const list = [...entries].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return store.transaction(async (tx) => {
    const rows = await tx.lockRows(list.map(([k]) => k), now);
    const locked = list.map(([k]) => rows.get(k)).filter((r) => isLocked(r, now));
    if (locked.length) {
      const until = Math.max(...locked.map((r) => new Date(r!.lockedUntil!).getTime()));
      return { ok: false, retryAfterMs: Math.max(0, until - now.getTime()) };
    }
    for (const [k, policy] of list) await tx.save(k, nextFailureState(rows.get(k), now, policy));
    return { ok: true };
  });
}

/** Sign-in locks last 15 minutes; rounding up must never show more than that. */
export const MAX_LOCK_MINUTES = 15;

/** Whole minutes to show for a lock, from 1 up to MAX_LOCK_MINUTES. */
export function lockMinutes(retryAfterMs: number): number {
  return Math.min(MAX_LOCK_MINUTES, Math.max(1, Math.ceil(retryAfterMs / 60000)));
}

export function lockoutMessage(minutes: number): string {
  return `Too many attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`;
}

/** Prefix of the sign-in error code for a lock; the client turns it into lockoutMessage. */
export const LOCKED_ERROR_PREFIX = 'LOCKED:';

/** After a successful sign-in: clear the email and email+IP rows, hand the IP its attempt back. */
export async function recordSignInSuccess(
  keys: ThrottleKeys,
  now = new Date(),
  store: ThrottleStore = prismaThrottleStore
): Promise<void> {
  await store.remove([keys.emailIp, keys.email]);
  const ip = keys.ip;
  if (!ip) return;
  await store.transaction(async (tx) => {
    const row = (await tx.lockRows([ip], now)).get(ip);
    if (row) await tx.save(ip, releasedState(row, IP_POLICY));
  });
}
