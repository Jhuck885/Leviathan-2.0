// Sign-in throttle kept in Postgres (AuthThrottle). Keys are hashed so the table holds no
// raw emails or addresses. Each attempt is counted against:
//   email+IP   5 per 15 min  -> that pair is locked for 15 min
//   IP       100 per 15 min  -> that IP is locked for 15 min (shared office/VPN addresses)
//   email     40 per 15 min  -> that email is locked for 15 min, but only for addresses that
//                              have not signed in to it in the last 30 days
// An address that signed in to the account recently (a known address) skips the email cap,
// so attempts from elsewhere cannot lock the owner out from their usual address.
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
export const IP_POLICY: ThrottlePolicy = { maxFailures: 100, windowMs: 15 * MIN, lockMs: 15 * MIN };
/** Per-email cap, counted and checked only for addresses that are not known for the account. */
export const EMAIL_SOFT_POLICY: ThrottlePolicy = { maxFailures: 40, windowMs: 15 * MIN, lockMs: 15 * MIN };
/** How long a successful sign-in keeps its address known for that account. */
export const KNOWN_ADDRESS_MS = 30 * 24 * 60 * MIN;
/** Server PDF renders (Generate PDF) per signed-in user: 30 an hour. */
export const PUBLISH_USER_POLICY: ThrottlePolicy = { maxFailures: 30, windowMs: 60 * MIN, lockMs: 15 * MIN };
/** Upload tokens (section PDFs and large print HTML) per signed-in user: 300 an hour. */
export const UPLOAD_USER_POLICY: ThrottlePolicy = { maxFailures: 300, windowMs: 60 * MIN, lockMs: 15 * MIN };
/** Finished-PDF downloads per signed-in user: 120 an hour (each Generate makes one). */
export const DOWNLOAD_USER_POLICY: ThrottlePolicy = { maxFailures: 120, windowMs: 60 * MIN, lockMs: 15 * MIN };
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
  | 'email' | 'ip' | 'emailip' | 'emailipknown' | 'resetemail' | 'resetip' | 'pwchangeuserip' | 'registerip' | 'verifyemail' | 'verifyip'
  | 'publishuser' | 'uploaduser' | 'downloaduser';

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
  /** Marks this address as known for the account (last successful sign-in from it). */
  known: string;
}

export function throttleKeys(normalizedEmail: string, ip: string): ThrottleKeys {
  return {
    emailIp: emailIpThrottleKey(normalizedEmail, ip),
    email: emailThrottleKey(normalizedEmail),
    ip: ip ? ipThrottleKey(ip) : null,
    known: hashKey('emailipknown', `${normalizedEmail}|${ip}`),
  };
}

/**
 * Known-address rows reuse the table's columns: failures > 0 means a sign-in succeeded from
 * this address, windowStart is when. A missing or fresh row (failures 0) is not known.
 */
export function isKnownAddress(row: ThrottleState | null | undefined, now: Date): boolean {
  return !!row && row.failures > 0 && now.getTime() - new Date(row.windowStart).getTime() < KNOWN_ADDRESS_MS;
}

function byKey(a: [string, ThrottlePolicy], b: [string, ThrottlePolicy]): number {
  return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0;
}

/** The [key, policy] list that always applies (the email cap is added only for unknown addresses). */
function baseKeyPolicies(keys: ThrottleKeys): Array<[string, ThrottlePolicy]> {
  const list: Array<[string, ThrottlePolicy]> = [[keys.emailIp, EMAIL_IP_POLICY]];
  if (keys.ip) list.push([keys.ip, IP_POLICY]);
  return list;
}

/** The keys every sign-in password check counts against; the email cap is added per address. */
export const signInKeyPolicies = baseKeyPolicies;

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
  return (await reserveSignInAttemptDetailed(keys, [], now, store)).ok;
}

/**
 * Count one password check for the login form and every other check that shares its throttle
 * (`extra` adds that check's own keys). The email cap applies only when this address is not
 * known for the account. Nothing is counted when any applicable key is locked.
 */
export async function reserveSignInAttemptDetailed(
  keys: ThrottleKeys,
  extra: Array<[string, ThrottlePolicy]> = [],
  now = new Date(),
  store: ThrottleStore = prismaThrottleStore
): Promise<Reservation> {
  const base = [...baseKeyPolicies(keys), ...extra];
  // Fixed lock order across requests avoids deadlocks.
  const allKeys = [...new Set([...base.map(([k]) => k), keys.email, keys.known])].sort();
  return store.transaction(async (tx) => {
    const rows = await tx.lockRows(allKeys, now);
    const known = isKnownAddress(rows.get(keys.known), now);
    const list = (known ? base : [...base, [keys.email, EMAIL_SOFT_POLICY] as [string, ThrottlePolicy]]).sort(byKey);
    const locked = list.map(([k]) => rows.get(k)).filter((r) => isLocked(r, now));
    if (locked.length) {
      const until = Math.max(...locked.map((r) => new Date(r!.lockedUntil!).getTime()));
      return { ok: false, retryAfterMs: Math.max(0, until - now.getTime()) };
    }
    for (const [k, policy] of list) await tx.save(k, nextFailureState(rows.get(k), now, policy));
    return { ok: true };
  });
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

/**
 * After a successful password check: clear the email+IP row, mark this address as known for the
 * account, and hand back the attempts this check counted (the IP's, and the email cap's when the
 * address was not yet known). The email cap is not cleared, so others' failures still count.
 */
export async function recordSignInSuccess(
  keys: ThrottleKeys,
  now = new Date(),
  store: ThrottleStore = prismaThrottleStore
): Promise<void> {
  await store.remove([keys.emailIp]);
  const lockKeys = [keys.email, keys.known, ...(keys.ip ? [keys.ip] : [])].sort();
  await store.transaction(async (tx) => {
    const rows = await tx.lockRows(lockKeys, now);
    const email = rows.get(keys.email);
    if (!isKnownAddress(rows.get(keys.known), now) && email) await tx.save(keys.email, releasedState(email, EMAIL_SOFT_POLICY));
    await tx.save(keys.known, { failures: 1, windowStart: now, lockedUntil: null });
    const ip = keys.ip ? rows.get(keys.ip) : undefined;
    if (keys.ip && ip) await tx.save(keys.ip, releasedState(ip, IP_POLICY));
  });
}
