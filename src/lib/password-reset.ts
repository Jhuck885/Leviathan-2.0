// Forgot-password flow. A reset link carries a random token; only its SHA-256
// is stored. Links last 30 minutes, work once, and using one voids the others.
import { createHash, randomBytes } from 'node:crypto';
import { prisma, isDatabaseConfigured } from './prisma';
import { canRegisterOrSignIn, hashPassword, normalizeEmail } from './auth-users';
import { validatePassword } from './password-policy';
import {
  emailThrottleKey,
  emailIpThrottleKey,
  hashKey,
  IP_POLICY,
  ipThrottleKey,
  lockMinutes,
  lockoutMessage,
  reserveAttempt,
  reserveAttemptDetailed,
  type ThrottlePolicy,
} from './auth-throttle';

export const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;
export const RESET_GENERIC_MESSAGE = 'If that email has an account, a reset link is on its way. Check your inbox.';
/** Every forgot-password answer carries the same resend wait, whatever the email. */
export const RESET_RESEND_COOLDOWN_SECONDS = 60;
export const RESET_INVALID_MESSAGE = 'This reset link is invalid or has expired.';
export const DEFAULT_APP_BASE_URL = 'https://www.mcidocs.xyz';
export const DEFAULT_EMAIL_FROM = 'Leviathan <no-reply@mcidocs.xyz>';

const MIN = 60 * 1000;
/** Reset emails: 3 per address per hour, and a cap per IP. Counted per request, before any lookup. */
export const RESET_EMAIL_POLICY: ThrottlePolicy = { maxFailures: 3, windowMs: 60 * MIN, lockMs: 60 * MIN };
export const RESET_IP_POLICY: ThrottlePolicy = { maxFailures: 20, windowMs: 60 * MIN, lockMs: 60 * MIN };

/** Error summary for logs: never the message, which can echo query arguments. */
export function logSafe(err: unknown): string {
  if (err && typeof err === 'object') {
    const e = err as { name?: unknown; code?: unknown };
    return [e.name, e.code].filter((x) => typeof x === 'string').join(' ') || 'error';
  }
  return 'error';
}

export function hashResetToken(raw: string): string {
  return createHash('sha256').update(raw).digest('hex');
}

export function newResetToken(): { raw: string; hash: string } {
  const raw = randomBytes(32).toString('base64url');
  return { raw, hash: hashResetToken(raw) };
}

/** Links come only from APP_BASE_URL (never the request host). */
export function appBaseUrl(): string {
  const raw = (process.env.APP_BASE_URL || '').trim() || DEFAULT_APP_BASE_URL;
  return raw.replace(/\/+$/, '');
}

/**
 * The token rides in the URL fragment (#token=…), which browsers never send to the server,
 * so it cannot show up in request logs, proxies or Referer headers.
 */
export function resetLink(rawToken: string): string {
  return `${appBaseUrl()}/reset-password#token=${encodeURIComponent(rawToken)}`;
}

export interface MailMessage {
  to: string | string[];
  cc?: string | string[];
  bcc?: string | string[];
  subject: string;
  text: string;
  html: string;
}

const TEST_RECIPIENT_DOMAIN = '@resend.dev';

/**
 * Outside production, mail may only go to Resend's test addresses (…@resend.dev),
 * so local runs and tests can never reach a real inbox.
 */
export function recipientsAllowed(msg: Pick<MailMessage, 'to' | 'cc' | 'bcc'>, env: string | undefined = process.env.NODE_ENV): boolean {
  if (env === 'production') return true;
  const all = [msg.to, msg.cc, msg.bcc].flatMap((v) => (v == null ? [] : Array.isArray(v) ? v : [v]));
  return all.length > 0 && all.every((a) => typeof a === 'string' && a.trim().toLowerCase().endsWith(TEST_RECIPIENT_DOMAIN));
}

/** Send through Resend's HTTP API. Returns false (and logs) when not configured or on a send error. */
export async function sendMail(msg: MailMessage, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  if (!recipientsAllowed(msg)) {
    // Looks like a normal send to the caller; nothing leaves the machine. No address or link in the log.
    console.warn('email not sent: non-production run, recipient is not a resend.dev test address');
    return true;
  }
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.error('password reset email not sent: RESEND_API_KEY is not set');
    return false;
  }
  try {
    const res = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: process.env.EMAIL_FROM || DEFAULT_EMAIL_FROM, ...msg }),
    });
    if (!res.ok) {
      console.error('password reset email not sent: Resend responded', res.status);
      return false;
    }
    return true;
  } catch (err) {
    console.error('password reset email not sent', logSafe(err));
    return false;
  }
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** Plain HTML, one button, the raw link, no images. The only variable part is the escaped link. */
export function resetEmail(to: string, link: string): MailMessage {
  const href = escapeHtml(link);
  const intro = 'Someone asked to reset the password for this account. The link works once and expires in 30 minutes.';
  const outro = "If you didn't ask for this, ignore this email; your password won't change.";
  return {
    to,
    subject: 'Reset your Leviathan password',
    text: `${intro}\n\nSet a new password:\n${link}\n\n${outro}`,
    html:
      `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#1C1C1C">` +
      `<p style="margin:0 0 20px">${intro}</p>` +
      `<p style="margin:0 0 20px"><a href="${href}" style="display:inline-block;background:#1565A3;color:#FFFFFF;text-decoration:none;border-radius:6px;padding:12px 20px;font-weight:600">Set a new password</a></p>` +
      `<p style="margin:0 0 20px;font-size:12px;color:#4A4A4A">Or paste this link: <a href="${href}" style="color:#4A4A4A;word-break:break-all">${href}</a></p>` +
      `<p style="margin:0">${outro}</p>` +
      `</div>`,
  };
}

export function passwordChangedEmail(to: string): MailMessage {
  return {
    to,
    subject: 'Your Leviathan password was changed',
    text: "The password for this Leviathan account was just changed.\n\nIf this wasn't you, reset it from the sign-in page and tell your administrator.",
    html: "<p>The password for this Leviathan account was just changed.</p><p>If this wasn't you, reset it from the sign-in page and tell your administrator.</p>",
  };
}

/**
 * Optional "your password was changed" notice. Off unless PASSWORD_CHANGED_NOTICE=true,
 * because it emails a real inbox. Fire-and-forget; never blocks or fails the change.
 */
export function notifyPasswordChanged(email: string, fetchImpl: typeof fetch = fetch): void {
  if (process.env.PASSWORD_CHANGED_NOTICE !== 'true') return;
  void sendMail(passwordChangedEmail(email), fetchImpl).catch(() => undefined);
}

/**
 * Background part of a reset request. The caller has already answered with the
 * generic message, so nothing here changes what the requester sees or how long it takes.
 */
export async function processResetRequest(
  rawEmail: string,
  ip: string,
  now = new Date(),
  fetchImpl: typeof fetch = fetch
): Promise<void> {
  try {
    const email = normalizeEmail(rawEmail || '');
    if (!email || email.length > 254 || !email.includes('@')) return;
    const entries: Array<[string, ThrottlePolicy]> = [[hashKey('resetemail', email), RESET_EMAIL_POLICY]];
    if (ip) entries.push([hashKey('resetip', ip), RESET_IP_POLICY]);
    // Reserved atomically before anything is looked up or sent.
    // Known limit: the per-address quota counts every request, so anyone who knows an address
    // can use up its 3 an hour and delay that person's reset. Accepted for now; it never
    // reveals whether the account exists.
    const allowed = await reserveAttempt(entries, now);
    if (!allowed) return;
    if (!isDatabaseConfigured()) return;
    if (!canRegisterOrSignIn(email).ok) {
      // Same database round trip as a real lookup, so this path takes about as long.
      await prisma.user.findUnique({ where: { email: '' }, select: { id: true } }).catch(() => null);
      return;
    }
    const user = await prisma.user.findUnique({ where: { email }, select: { id: true, email: true } });
    if (!user) return;
    const { raw, hash } = newResetToken();
    await prisma.$transaction(async (tx) => {
      // A new link replaces any earlier one.
      await tx.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: now } });
      await tx.passwordResetToken.create({
        data: { tokenHash: hash, userId: user.id, expiresAt: new Date(now.getTime() + RESET_TOKEN_TTL_MS) },
      });
    });
    await sendMail(resetEmail(user.email, resetLink(raw)), fetchImpl);
  } catch (err) {
    console.error('password reset request failed', logSafe(err));
  }
}

/**
 * Whether the token exists, is unused and has not expired, plus the account email for
 * the "For …" line (the holder of a live link already has that inbox). Read-only: the
 * submit is what claims the token.
 */
export async function checkResetToken(
  rawToken: string,
  now = new Date()
): Promise<{ usable: false } | { usable: true; email: string }> {
  if (!rawToken || rawToken.length > 200 || !isDatabaseConfigured()) return { usable: false };
  const row = await prisma.passwordResetToken.findUnique({ where: { tokenHash: hashResetToken(rawToken) } });
  if (!row || row.usedAt || row.expiresAt.getTime() <= now.getTime()) return { usable: false };
  const user = await prisma.user.findUnique({ where: { id: row.userId }, select: { email: true } });
  return user ? { usable: true, email: user.email } : { usable: false };
}

export async function isResetTokenUsable(rawToken: string, now = new Date()): Promise<boolean> {
  return (await checkResetToken(rawToken, now)).usable;
}

export type ResetResult =
  | { ok: true }
  | { ok: false; status: 400 | 429; error: string; unmet?: string[]; invalidToken?: boolean; retryAfterMinutes?: number };

/** Set a new password from a reset link. */
export async function resetPasswordWithToken(
  rawToken: string,
  password: string,
  ip: string,
  now = new Date()
): Promise<ResetResult> {
  const policy = validatePassword(password || '');
  if (!policy.ok) return { ok: false, status: 400, error: policy.message, unmet: policy.unmet };
  if (!rawToken || rawToken.length > 200 || !isDatabaseConfigured()) {
    return { ok: false, status: 400, error: RESET_INVALID_MESSAGE, invalidToken: true };
  }
  // Same per-IP sign-in throttle as the login form, reserved before the token is checked.
  if (ip) {
    const reservation = await reserveAttemptDetailed([[ipThrottleKey(ip), IP_POLICY]], now);
    if (!reservation.ok) {
      const minutes = lockMinutes(reservation.retryAfterMs);
      return { ok: false, status: 429, error: lockoutMessage(minutes), retryAfterMinutes: minutes };
    }
  }
  const tokenHash = hashResetToken(rawToken);
  const passwordHash = await hashPassword(password);

  const email = await prisma.$transaction(async (tx) => {
    // Claim the token atomically (database clock) so two submits cannot both use it;
    // the password update below runs in the same transaction.
    const claimed = await tx.$executeRaw`UPDATE "PasswordResetToken" SET "usedAt" = (now() AT TIME ZONE 'UTC')
      WHERE "tokenHash" = ${tokenHash} AND "usedAt" IS NULL AND "expiresAt" > (now() AT TIME ZONE 'UTC')`;
    if (claimed !== 1) return null;
    const token = await tx.passwordResetToken.findUnique({ where: { tokenHash } });
    if (!token) return null;
    const user = await tx.user.findUnique({ where: { id: token.userId }, select: { id: true, email: true } });
    if (!user) return null;
    // A reset link also proves the inbox, so it finishes a pending sign-up too.
    await tx.user.update({ where: { id: user.id }, data: { passwordHash, passwordChangedAt: now, emailVerifyPending: false } });
    await tx.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: now } });
    return user.email;
  });
  if (!email) return { ok: false, status: 400, error: RESET_INVALID_MESSAGE, invalidToken: true };

  try {
    const keys = [emailThrottleKey(email)];
    if (ip) keys.push(emailIpThrottleKey(email, ip));
    await prisma.authThrottle.deleteMany({ where: { key: { in: keys } } });
  } catch (err) {
    console.error('sign-in throttle reset failed', logSafe(err));
  }
  notifyPasswordChanged(email);
  return { ok: true };
}
