/**
 * Auth helpers for Path A.
 *
 * Registration: approved @motorcontrols.com writers set their own password at /register.
 * Built-in allowlist + optional LEVIATHAN_ALLOWED_EMAILS env (merged, not replaced).
 * No Supabase — Prisma User table + NextAuth credentials.
 */

import bcrypt from 'bcryptjs';
import { prisma, isDatabaseConfigured } from './prisma';

export const AUTH_DOMAIN = '@motorcontrols.com';

/**
 * Approved writers (code source of truth).
 * Env LEVIATHAN_ALLOWED_EMAILS can add more; it does not remove these.
 */
export const DEFAULT_ALLOWED_EMAILS: readonly string[] = [
  'jhuckabee@motorcontrols.com',
  'ysantos@motorcontrols.com',
  'hbowden@motorcontrols.com',
  'lindsey@motorcontrols.com',
  'eborders@motorcontrols.com',
  'lsandidge@motorcontrols.com',
  'agutierrez@motorcontrols.com',
  'jfaa@motorcontrols.com',
];

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isCompanyEmail(email: string): boolean {
  return normalizeEmail(email).endsWith(AUTH_DOMAIN);
}

/** Merged allowlist: defaults + optional env list. */
export function getAllowedEmailList(): string[] {
  const fromEnv = (process.env.LEVIATHAN_ALLOWED_EMAILS || '')
    .split(',')
    .map((e) => normalizeEmail(e))
    .filter((e) => e.endsWith(AUTH_DOMAIN));

  const set = new Set<string>([
    ...DEFAULT_ALLOWED_EMAILS.map(normalizeEmail),
    ...fromEnv,
  ]);
  return Array.from(set);
}

export function isEmailOnAllowlist(email: string): boolean {
  const list = getAllowedEmailList();
  if (!list.length) return true;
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
  return isDatabaseConfigured();
}
