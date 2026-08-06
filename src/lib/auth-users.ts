/**
 * Auth helpers for Path A.
 *
 * Registration: users with @motorcontrols.com set their own password.
 * Optional allowlist (recommended for 3 writers):
 *   LEVIATHAN_ALLOWED_EMAILS=alice@motorcontrols.com,bob@motorcontrols.com,carol@motorcontrols.com
 *
 * If allowlist is empty, any @motorcontrols.com email may register.
 * No Supabase — Prisma User table + NextAuth credentials.
 */

import bcrypt from 'bcryptjs';
import { prisma, isDatabaseConfigured } from './prisma';

export const AUTH_DOMAIN = '@motorcontrols.com';

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isCompanyEmail(email: string): boolean {
  return normalizeEmail(email).endsWith(AUTH_DOMAIN);
}

/** Optional allowlist of who may register / sign in. Empty = any company email. */
export function getAllowedEmailList(): string[] {
  const raw = (process.env.LEVIATHAN_ALLOWED_EMAILS || '').trim();
  if (!raw) return [];
  return raw
    .split(',')
    .map((e) => normalizeEmail(e))
    .filter((e) => e.endsWith(AUTH_DOMAIN));
}

export function isEmailOnAllowlist(email: string): boolean {
  const list = getAllowedEmailList();
  if (!list.length) return true; // no allowlist configured → any company email
  return list.includes(normalizeEmail(email));
}

export function canRegisterOrSignIn(email: string): { ok: true } | { ok: false; reason: string } {
  const e = normalizeEmail(email);
  if (!e.endsWith(AUTH_DOMAIN)) {
    return { ok: false, reason: `Email must be a ${AUTH_DOMAIN} address.` };
  }
  if (!isEmailOnAllowlist(e)) {
    return {
      ok: false,
      reason: 'This email is not on the approved writer list. Contact the Leviathan admin.',
    };
  }
  return { ok: true };
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, passwordHash: string): Promise<boolean> {
  return bcrypt.compare(password, passwordHash);
}

export async function findUserByEmail(email: string) {
  if (!isDatabaseConfigured()) return null;
  return prisma.user.findUnique({
    where: { email: normalizeEmail(email) },
  });
}

export async function createUser(opts: {
  email: string;
  password: string;
  name?: string;
}) {
  if (!isDatabaseConfigured()) {
    throw new Error('DATABASE_URL is not configured. Cannot register users yet.');
  }
  const email = normalizeEmail(opts.email);
  const gate = canRegisterOrSignIn(email);
  if (!gate.ok) throw new Error(gate.reason);

  if (opts.password.length < 8) {
    throw new Error('Password must be at least 8 characters.');
  }

  const existing = await findUserByEmail(email);
  if (existing) {
    throw new Error('An account with this email already exists. Sign in instead.');
  }

  const local = email.split('@')[0] || 'user';
  const name =
    opts.name?.trim() ||
    local.replace(/[._]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

  const passwordHash = await hashPassword(opts.password);

  return prisma.user.create({
    data: {
      email,
      name,
      passwordHash,
    },
  });
}

/** Login path — DB user with bcrypt. */
export async function verifyUserCredentials(
  email: string,
  password: string
): Promise<{ email: string; name: string } | null> {
  const e = normalizeEmail(email);
  const gate = canRegisterOrSignIn(e);
  if (!gate.ok) return null;

  if (!isDatabaseConfigured()) return null;

  const user = await findUserByEmail(e);
  if (!user) return null;

  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok) return null;

  return {
    email: user.email,
    name: user.name || user.email.split('@')[0],
  };
}

export function authConfigured(): boolean {
  // Registration/login work once DATABASE_URL is set
  return isDatabaseConfigured();
}
