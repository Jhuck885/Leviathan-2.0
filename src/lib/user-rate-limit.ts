// Per-user limits on costly signed-in work (server PDF renders, upload tokens), kept in the
// AuthThrottle table under hashed keys. A cost guard, not an access control: if the table
// cannot be reached the request goes ahead and the error is logged.
import {
  DOWNLOAD_USER_POLICY,
  PUBLISH_USER_POLICY,
  UPLOAD_USER_POLICY,
  hashKey,
  lockMinutes,
  reserveAttemptDetailed,
  type ThrottleStore,
} from './auth-throttle';
import { normalizeEmail } from './auth-users';

export type UserLimitKind = 'publish' | 'upload' | 'download';

const POLICIES = {
  publish: ['publishuser', PUBLISH_USER_POLICY],
  upload: ['uploaduser', UPLOAD_USER_POLICY],
  download: ['downloaduser', DOWNLOAD_USER_POLICY],
} as const;

export function userLimitMessage(kind: UserLimitKind, minutes: number): string {
  const what = kind === 'publish' ? 'PDF generations' : kind === 'download' ? 'PDF downloads' : 'uploads';
  return `Too many ${what} in the last hour. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`;
}

/** Counts one use; returns the message to show (HTTP 429) when the user is over the limit. */
export async function takeUserLimit(
  kind: UserLimitKind,
  email: string,
  now = new Date(),
  store?: ThrottleStore
): Promise<string | null> {
  const [keyKind, policy] = POLICIES[kind];
  try {
    const r = await reserveAttemptDetailed([[hashKey(keyKind, normalizeEmail(email)), policy]], now, store);
    return r.ok ? null : userLimitMessage(kind, lockMinutes(r.retryAfterMs));
  } catch (err) {
    console.error(`${kind} limit unavailable`, err instanceof Error ? err.message : 'error');
    return null;
  }
}
