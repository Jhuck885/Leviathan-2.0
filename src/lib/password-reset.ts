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
  reserveAttempt,
  type ThrottlePolicy,
} from './auth-throttle';

export const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;
export const RESET_GENERIC_MESSAGE = "If that email has an account, we've sent a link.";
export const RESET_INVALID_MESSAGE = 'This reset link has expired or was already used.';
export const DEFAULT_APP_BASE_URL = 'https://www.mcidocs.xyz';
export const DEFAULT_EMAIL_FROM = 'Leviathan <no-reply@mcidocs.xyz>';

const MIN = 60 * 1000;
export const RESET_EMAIL_IP_POLICY: ThrottlePolicy = { maxFailures: 5, windowMs: 15 * MIN, lockMs: 15 * MIN };
export const RESET_EMAIL_POLICY: ThrottlePolicy = { maxFailures: 10, windowMs: 15 * MIN, lockMs: 15 * MIN };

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

export function resetLink(rawToken: string): string {
  return `${appBaseUrl()}/reset-password?token=${encodeURIComponent(rawToken)}`;
}

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/** Send through Resend's HTTP API. Returns false (and logs) when not configured or refused. */
export async function sendMail(msg: MailMessage, fetchImpl: typeof fetch = fetch): Promise<boolean> {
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
    console.error('password reset email not sent', err);
    return false;
  }
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function resetEmail(to: string, link: string): MailMessage {
  return {
    to,
    subject: 'Reset your Leviathan password',
    text: `Someone asked to reset the password for this Leviathan account.\n\nReset it here (the link works once and expires in 30 minutes):\n${link}\n\nIf this wasn't you, ignore this email; your password stays the same.`,
    html: `<p>Someone asked to reset the password for this Leviathan account.</p><p><a href="${escapeHtml(link)}">Reset your password</a></p><p>The link works once and expires in 30 minutes.</p><p>If this wasn't you, ignore this email; your password stays the same.</p>`,
  };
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
    const allowed = await reserveAttempt(
      [
        [hashKey('resetemailip', `${email}|${ip}`), RESET_EMAIL_IP_POLICY],
        [hashKey('resetemail', email), RESET_EMAIL_POLICY],
      ],
      now
    );
    if (!allowed) return;
    if (!canRegisterOrSignIn(email).ok || !isDatabaseConfigured()) return;
    const user = await prisma.user.findUnique({ where: { email }, select: { id: true, email: true } });
    if (!user) return;
    const { raw, hash } = newResetToken();
    await prisma.passwordResetToken.create({
      data: { tokenHash: hash, userId: user.id, expiresAt: new Date(now.getTime() + RESET_TOKEN_TTL_MS) },
    });
    await sendMail(resetEmail(user.email, resetLink(raw)), fetchImpl);
  } catch (err) {
    console.error('password reset request failed', err);
  }
}

/** True when the token exists, is unused and has not expired. */
export async function isResetTokenUsable(rawToken: string, now = new Date()): Promise<boolean> {
  if (!rawToken || rawToken.length > 200 || !isDatabaseConfigured()) return false;
  const row = await prisma.passwordResetToken.findUnique({ where: { tokenHash: hashResetToken(rawToken) } });
  return !!row && !row.usedAt && row.expiresAt.getTime() > now.getTime();
}

export type ResetResult =
  | { ok: true }
  | { ok: false; status: 400; error: string; unmet?: string[]; invalidToken?: boolean };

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
  const tokenHash = hashResetToken(rawToken);
  const passwordHash = await hashPassword(password);

  const email = await prisma.$transaction(async (tx) => {
    // Claim the token atomically so two submits cannot both use it.
    const claimed = await tx.passwordResetToken.updateMany({
      where: { tokenHash, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
    });
    if (claimed.count !== 1) return null;
    const token = await tx.passwordResetToken.findUnique({ where: { tokenHash } });
    if (!token) return null;
    const user = await tx.user.findUnique({ where: { id: token.userId }, select: { id: true, email: true } });
    if (!user) return null;
    await tx.user.update({ where: { id: user.id }, data: { passwordHash, passwordChangedAt: now } });
    await tx.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: now } });
    return user.email;
  });
  if (!email) return { ok: false, status: 400, error: RESET_INVALID_MESSAGE, invalidToken: true };

  try {
    const keys = [emailThrottleKey(email)];
    if (ip) keys.push(emailIpThrottleKey(email, ip));
    await prisma.authThrottle.deleteMany({ where: { key: { in: keys } } });
  } catch (err) {
    console.error('sign-in throttle reset failed', err);
  }
  return { ok: true };
}
