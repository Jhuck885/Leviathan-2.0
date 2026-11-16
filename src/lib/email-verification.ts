// Sign-up email check. A new account stays pending until its owner opens the emailed
// link and enters the password chosen at sign-up. Same plumbing as password reset:
// a random token, only its SHA-256 stored, a TTL, one use, and a newer link voids older ones.
import { prisma, isDatabaseConfigured } from './prisma';
import { canRegisterOrSignIn, createUser, normalizeEmail, REGISTER_REFUSED_MESSAGE, verifyPassword } from './auth-users';
import {
  appBaseUrl,
  escapeHtml,
  hashResetToken,
  logSafe,
  newResetToken,
  RESET_EMAIL_POLICY,
  RESET_IP_POLICY,
  sendMail,
  type MailMessage,
} from './password-reset';
import {
  hashKey,
  lockMinutes,
  lockoutMessage,
  recordSignInSuccess,
  reserveAttempt,
  reserveAttemptDetailed,
  signInKeyPolicies,
  throttleKeys,
  type ThrottlePolicy,
} from './auth-throttle';
import {
  VERIFY_INVALID_MESSAGE,
  VERIFY_TOKEN_TTL_HOURS,
  VERIFY_WRONG_PASSWORD_MESSAGE,
} from './email-verification-shared';

export const VERIFY_TOKEN_TTL_MS = VERIFY_TOKEN_TTL_HOURS * 60 * 60 * 1000;
/** Sign-up emails use the reset email quota: 3 per address per hour, and a cap per IP. */
export const VERIFY_EMAIL_POLICY: ThrottlePolicy = RESET_EMAIL_POLICY;
export const VERIFY_IP_POLICY: ThrottlePolicy = RESET_IP_POLICY;

/** The token rides in the URL fragment, which browsers never send to the server. */
export function verifyLink(rawToken: string): string {
  return `${appBaseUrl()}/verify-email#token=${encodeURIComponent(rawToken)}`;
}

export function verifyEmailMessage(to: string, link: string): MailMessage {
  const href = escapeHtml(link);
  const intro = `Confirm this email to finish creating your Leviathan account. The link works once and expires in ${VERIFY_TOKEN_TTL_HOURS} hours.`;
  const outro = "If you didn't create an account, ignore this email; nothing will be set up.";
  return {
    to,
    subject: 'Confirm your email for Leviathan',
    text: `${intro}\n\nConfirm your email:\n${link}\n\n${outro}`,
    html:
      `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#1C1C1C">` +
      `<p style="margin:0 0 20px">${intro}</p>` +
      `<p style="margin:0 0 20px"><a href="${href}" style="display:inline-block;background:#1565A3;color:#FFFFFF;text-decoration:none;border-radius:6px;padding:12px 20px;font-weight:600">Confirm your email</a></p>` +
      `<p style="margin:0 0 20px;font-size:12px;color:#4A4A4A">Or paste this link: <a href="${href}" style="color:#4A4A4A;word-break:break-all">${href}</a></p>` +
      `<p style="margin:0">${outro}</p>` +
      `</div>`,
  };
}

/** Counted per request, before any lookup, so the quota says nothing about the account. */
async function reserveSend(email: string, ip: string, now: Date): Promise<boolean> {
  const entries: Array<[string, ThrottlePolicy]> = [[hashKey('verifyemail', email), VERIFY_EMAIL_POLICY]];
  if (ip) entries.push([hashKey('verifyip', ip), VERIFY_IP_POLICY]);
  return reserveAttempt(entries, now);
}

/** New link for a pending account; any earlier unused link stops working. */
async function issueLink(user: { id: string; email: string }, now: Date, fetchImpl: typeof fetch): Promise<void> {
  const { raw, hash } = newResetToken();
  await prisma.$transaction(async (tx) => {
    await tx.emailVerificationToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: now } });
    await tx.emailVerificationToken.create({
      data: { tokenHash: hash, userId: user.id, expiresAt: new Date(now.getTime() + VERIFY_TOKEN_TTL_MS) },
    });
  });
  await sendMail(verifyEmailMessage(user.email, verifyLink(raw)), fetchImpl);
}

/**
 * Background part of a sign-up. The route has already answered with the generic
 * message, so nothing here changes what the requester sees or how long it takes.
 * - New approved email: create a pending account and email a link.
 * - Pending account: email a fresh link to its inbox, whatever password was sent. Confirming
 *   still needs the account's own password; whoever reads the inbox can reset it to finish.
 * - Anything else (active account, not approved): nothing.
 */
export async function processRegistration(
  input: { email: string; password: string; name?: string },
  ip: string,
  now = new Date(),
  fetchImpl: typeof fetch = fetch
): Promise<void> {
  try {
    const email = normalizeEmail(input.email || '');
    if (!email || email.length > 254 || !isDatabaseConfigured()) return;
    if (!canRegisterOrSignIn(email).ok) return;
    const existing = await prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, passwordHash: true, emailVerifyPending: true },
    });
    if (existing) {
      if (!existing.emailVerifyPending) return;
      // The pending row keeps its password either way; the link only goes to the inbox.
      if (await reserveSend(email, ip, now)) await issueLink(existing, now, fetchImpl);
      return;
    }
    let user: { id: string; email: string };
    try {
      user = await createUser({ email, password: input.password, name: input.name, pending: true });
    } catch (err) {
      // Lost a race with another sign-up for the same email: say nothing.
      if (err instanceof Error && err.message === REGISTER_REFUSED_MESSAGE) return;
      throw err;
    }
    if (await reserveSend(email, ip, now)) await issueLink(user, now, fetchImpl);
  } catch (err) {
    console.error('sign-up request failed', logSafe(err));
  }
}

/** Background part of "send a new link". Same answer and timing for every email. */
export async function processVerificationResend(
  rawEmail: string,
  ip: string,
  now = new Date(),
  fetchImpl: typeof fetch = fetch
): Promise<void> {
  try {
    const email = normalizeEmail(rawEmail || '');
    if (!email || email.length > 254 || !email.includes('@')) return;
    if (!(await reserveSend(email, ip, now))) return;
    if (!isDatabaseConfigured() || !canRegisterOrSignIn(email).ok) return;
    const user = await prisma.user.findUnique({ where: { email }, select: { id: true, email: true, emailVerifyPending: true } });
    if (!user || !user.emailVerifyPending) return;
    await issueLink(user, now, fetchImpl);
  } catch (err) {
    console.error('sign-up link resend failed', logSafe(err));
  }
}

async function usableToken(rawToken: string, now: Date) {
  if (!rawToken || rawToken.length > 200 || !isDatabaseConfigured()) return null;
  const row = await prisma.emailVerificationToken.findUnique({ where: { tokenHash: hashResetToken(rawToken) } });
  if (!row || row.usedAt || row.expiresAt.getTime() <= now.getTime()) return null;
  const user = await prisma.user.findUnique({
    where: { id: row.userId },
    select: { id: true, email: true, passwordHash: true, emailVerifyPending: true },
  });
  return user && user.emailVerifyPending ? user : null;
}

/** Read-only: whether the link is live, plus the email for the "For …" line. The submit claims it. */
export async function checkVerifyToken(
  rawToken: string,
  now = new Date()
): Promise<{ usable: false } | { usable: true; email: string }> {
  const user = await usableToken(rawToken, now);
  return user ? { usable: true, email: user.email } : { usable: false };
}

export type ConfirmResult =
  | { ok: true; email: string }
  | { ok: false; status: 400 | 429; error: string; invalidToken?: boolean; wrongPassword?: boolean; retryAfterMinutes?: number };

/**
 * Finish a sign-up: the link proves the inbox, the password proves it is the same person
 * who signed up. Uses the sign-in form's throttle for the password check, and claims the
 * token with one conditional update so a link works once.
 */
export async function confirmEmailWithToken(
  rawToken: string,
  password: string,
  ip: string,
  now = new Date()
): Promise<ConfirmResult> {
  const invalid: ConfirmResult = { ok: false, status: 400, error: VERIFY_INVALID_MESSAGE, invalidToken: true };
  const user = await usableToken(rawToken, now);
  if (!user) return invalid;
  const keys = throttleKeys(user.email, ip);
  const reservation = await reserveAttemptDetailed(signInKeyPolicies(keys), now);
  if (!reservation.ok) {
    const minutes = lockMinutes(reservation.retryAfterMs);
    return { ok: false, status: 429, error: lockoutMessage(minutes), retryAfterMinutes: minutes };
  }
  if (!password || !(await verifyPassword(password, user.passwordHash))) {
    return { ok: false, status: 400, error: VERIFY_WRONG_PASSWORD_MESSAGE, wrongPassword: true };
  }
  const tokenHash = hashResetToken(rawToken);
  const done = await prisma.$transaction(async (tx) => {
    // Database clock, so two submits of one link cannot both win.
    const claimed = await tx.$executeRaw`UPDATE "EmailVerificationToken" SET "usedAt" = (now() AT TIME ZONE 'UTC')
      WHERE "tokenHash" = ${tokenHash} AND "usedAt" IS NULL AND "expiresAt" > (now() AT TIME ZONE 'UTC')`;
    if (claimed !== 1) return false;
    await tx.user.update({ where: { id: user.id }, data: { emailVerifyPending: false } });
    await tx.emailVerificationToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: now } });
    return true;
  });
  if (!done) return invalid;
  try {
    await recordSignInSuccess(keys, now);
  } catch (err) {
    console.error('sign-in throttle reset failed', logSafe(err));
  }
  return { ok: true, email: user.email };
}
