// Signed-in password change: current password, new password, confirm.
import { prisma, isDatabaseConfigured } from './prisma';
import { dummyPasswordCompare, findUserByEmail, hashPassword, normalizeEmail, verifyPassword } from './auth-users';
import { validatePassword } from './password-policy';
import {
  hashKey,
  lockMinutes,
  lockoutMessage,
  prismaThrottleStore,
  recordSignInSuccess,
  reserveSignInAttemptDetailed,
  signInKeyPolicies,
  throttleKeys,
  type ThrottlePolicy,
  type ThrottleStore,
} from './auth-throttle';
import { logSafe, notifyPasswordChanged } from './password-reset';

/** Same text whether the password was wrong or missing; the account is the caller's own. */
export const CHANGE_GENERIC_ERROR = 'Current password is incorrect';
export const CHANGE_MISMATCH_ERROR = "Passwords don't match";
export const CHANGE_SAME_ERROR = "Choose a password you haven't used here";
export const CHANGE_SIGNED_OUT_ERROR = 'Your session has ended. Sign in again.';

const MIN = 60 * 1000;
export const CHANGE_USER_IP_POLICY: ThrottlePolicy = { maxFailures: 5, windowMs: 15 * MIN, lockMs: 15 * MIN };

function changeUserIpEntry(userId: string, ip: string): [string, ThrottlePolicy] {
  return [hashKey('pwchangeuserip', `${userId}|${ip}`), CHANGE_USER_IP_POLICY];
}

/**
 * Current-password checks count against the same sign-in throttle as the login form
 * (email+IP, IP, and the email cap from unknown addresses), plus a user-id+IP key (last).
 */
export function changeThrottleEntries(userId: string, email: string, ip: string): Array<[string, ThrottlePolicy]> {
  return [...signInKeyPolicies(throttleKeys(email, ip)), changeUserIpEntry(userId, ip)];
}

export type ChangeResult =
  | { ok: true; changedAt: Date }
  | {
      ok: false;
      status: 400 | 401 | 429;
      error: string;
      unmet?: string[];
      /** Which field the message belongs under; absent means a form-level message. */
      field?: 'current' | 'new' | 'confirm';
      retryAfterMinutes?: number;
    };

export async function changePassword(
  input: { email: string; currentPassword: string; newPassword: string; confirmPassword?: string; ip: string },
  now = new Date(),
  store: ThrottleStore = prismaThrottleStore
): Promise<ChangeResult> {
  const { currentPassword, newPassword, confirmPassword, ip } = input;
  const policy = validatePassword(newPassword || '');
  if (!policy.ok) return { ok: false, status: 400, error: policy.message, unmet: policy.unmet };
  if (confirmPassword !== undefined && confirmPassword !== newPassword) {
    return { ok: false, status: 400, error: CHANGE_MISMATCH_ERROR, field: 'confirm' };
  }
  if (!isDatabaseConfigured()) return { ok: false, status: 400, error: CHANGE_GENERIC_ERROR };

  const user = await findUserByEmail(normalizeEmail(input.email));
  if (!user) return { ok: false, status: 401, error: CHANGE_SIGNED_OUT_ERROR };

  // Counted before the password check, on the sign-in throttle; a locked key answers with the wait.
  const reservation = await reserveSignInAttemptDetailed(throttleKeys(user.email, ip), [changeUserIpEntry(user.id, ip)], now, store);
  if (!reservation.ok) {
    await dummyPasswordCompare(currentPassword || '');
    const minutes = lockMinutes(reservation.retryAfterMs);
    return { ok: false, status: 429, error: lockoutMessage(minutes), retryAfterMinutes: minutes };
  }
  if (!currentPassword || !(await verifyPassword(currentPassword, user.passwordHash))) {
    return { ok: false, status: 400, error: CHANGE_GENERIC_ERROR, field: 'current' };
  }
  // The current password matched, so equal strings mean the same password.
  if (newPassword === currentPassword) return { ok: false, status: 400, error: CHANGE_SAME_ERROR, field: 'new' };

  const passwordHash = await hashPassword(newPassword);
  await prisma.$transaction(async (tx) => {
    // passwordChangedAt is written with the hash; it ends every session from before now.
    await tx.user.update({ where: { id: user.id }, data: { passwordHash, passwordChangedAt: now } });
    // Any reset link sent before the change no longer works.
    await tx.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: now } });
  });

  try {
    await recordSignInSuccess(throttleKeys(user.email, ip), now, store);
    await store.remove([changeUserIpEntry(user.id, ip)[0]]);
  } catch (err) {
    console.error('password change throttle reset failed', logSafe(err));
  }
  notifyPasswordChanged(user.email);
  return { ok: true, changedAt: now };
}
