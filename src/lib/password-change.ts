// Signed-in password change: current password, new password, confirm.
import { prisma, isDatabaseConfigured } from './prisma';
import { dummyPasswordCompare, findUserByEmail, hashPassword, normalizeEmail, verifyPassword } from './auth-users';
import { validatePassword } from './password-policy';
import {
  emailThrottleKey,
  hashKey,
  prismaThrottleStore,
  reserveAttempt,
  type ThrottlePolicy,
  type ThrottleStore,
} from './auth-throttle';

export const CHANGE_GENERIC_ERROR = "Couldn't change your password. Check your current password and try again.";
export const CHANGE_MISMATCH_ERROR = 'Passwords do not match.';
export const CHANGE_SIGNED_OUT_ERROR = 'Your session has ended. Sign in again.';

const MIN = 60 * 1000;
export const CHANGE_USER_IP_POLICY: ThrottlePolicy = { maxFailures: 5, windowMs: 15 * MIN, lockMs: 15 * MIN };
export const CHANGE_USER_POLICY: ThrottlePolicy = { maxFailures: 20, windowMs: 15 * MIN, lockMs: 15 * MIN };

export function changeThrottleEntries(userId: string, ip: string): Array<[string, ThrottlePolicy]> {
  return [
    [hashKey('pwchangeuserip', `${userId}|${ip}`), CHANGE_USER_IP_POLICY],
    [hashKey('pwchangeuser', userId), CHANGE_USER_POLICY],
  ];
}

export type ChangeResult =
  | { ok: true; changedAt: Date }
  | { ok: false; status: 400 | 401; error: string; unmet?: string[] };

export async function changePassword(
  input: { email: string; currentPassword: string; newPassword: string; confirmPassword?: string; ip: string },
  now = new Date(),
  store: ThrottleStore = prismaThrottleStore
): Promise<ChangeResult> {
  const { currentPassword, newPassword, confirmPassword, ip } = input;
  const policy = validatePassword(newPassword || '');
  if (!policy.ok) return { ok: false, status: 400, error: policy.message, unmet: policy.unmet };
  if (confirmPassword !== undefined && confirmPassword !== newPassword) {
    return { ok: false, status: 400, error: CHANGE_MISMATCH_ERROR };
  }
  if (!isDatabaseConfigured()) return { ok: false, status: 400, error: CHANGE_GENERIC_ERROR };

  const user = await findUserByEmail(normalizeEmail(input.email));
  if (!user) return { ok: false, status: 401, error: CHANGE_SIGNED_OUT_ERROR };

  // Counted before the password check; a locked key gets the same answer as a wrong password.
  const entries = changeThrottleEntries(user.id, ip);
  if (!(await reserveAttempt(entries, now, store))) {
    await dummyPasswordCompare(currentPassword || '');
    return { ok: false, status: 400, error: CHANGE_GENERIC_ERROR };
  }
  if (!currentPassword || !(await verifyPassword(currentPassword, user.passwordHash))) {
    return { ok: false, status: 400, error: CHANGE_GENERIC_ERROR };
  }

  const passwordHash = await hashPassword(newPassword);
  await prisma.$transaction(async (tx) => {
    // passwordChangedAt ends every session that signed in before now.
    await tx.user.update({ where: { id: user.id }, data: { passwordHash, passwordChangedAt: now } });
    // Any reset link sent before the change no longer works.
    await tx.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: now } });
  });

  try {
    await prisma.authThrottle.deleteMany({
      where: { key: { in: [...entries.map(([k]) => k), emailThrottleKey(user.email)] } },
    });
  } catch (err) {
    console.error('password change throttle reset failed', err);
  }
  return { ok: true, changedAt: now };
}
