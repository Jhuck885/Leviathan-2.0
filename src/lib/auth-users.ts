

import bcrypt from 'bcryptjs';
import { prisma, isDatabaseConfigured } from './prisma';
import { validatePassword } from './password-policy';

// One message for every register refusal that would otherwise reveal whether
// an email is approved or already has an account.
export const REGISTER_REFUSED_MESSAGE =
  'We could not create an account for this email. If you already have one, sign in. Otherwise contact the Leviathan admin.';

export const AUTH_DOMAIN = '@motorcontrols.com';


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
  /** New sign-ups start pending until the emailed link is used. */
  pending?: boolean;
}) {
  if (!isDatabaseConfigured()) {
    throw new Error('DATABASE_URL is not configured. Cannot register users yet.');
  }
  const email = normalizeEmail(opts.email);
  const policy = validatePassword(opts.password);
  if (!policy.ok) throw new Error(policy.message);

  if (!isCompanyEmail(email)) throw new Error(`Email must be a ${AUTH_DOMAIN} address.`);
  if (!canRegisterOrSignIn(email).ok) throw new Error(REGISTER_REFUSED_MESSAGE);

  const existing = await findUserByEmail(email);
  if (existing) throw new Error(REGISTER_REFUSED_MESSAGE);

  const local = email.split('@')[0] || 'user';
  const name =
    opts.name?.trim() ||
    local.replace(/[._]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

  const passwordHash = await hashPassword(opts.password);

  try {
    return await prisma.user.create({
      data: {
        email,
        name,
        passwordHash,
        passwordChangedAt: new Date(),
        ...(opts.pending ? { emailVerifyPending: true } : {}),
      },
    });
  } catch (err) {
    // Unique email lost a race with another register call.
    if ((err as { code?: string })?.code === 'P2002') throw new Error(REGISTER_REFUSED_MESSAGE);
    throw err;
  }
}

/**
 * Password-change lookup for session checks. `exists: false` means the user row is gone.
 * Throws on database errors; the caller decides what that means.
 */
export async function getPasswordChangedAt(
  email: string
): Promise<{ exists: boolean; changedAtMs: number | null }> {
  if (!isDatabaseConfigured()) return { exists: true, changedAtMs: null };
  const row = await prisma.user.findUnique({
    where: { email: normalizeEmail(email) },
    select: { passwordChangedAt: true },
  });
  if (!row) return { exists: false, changedAtMs: null };
  return { exists: true, changedAtMs: row.passwordChangedAt ? row.passwordChangedAt.getTime() : null };
}

// Compared against when there is no real hash, so every refusal costs one bcrypt
// check. Built at module load so the first refusal is not slower than later ones.
const DUMMY_HASH = bcrypt.hashSync(`unused-${Math.random()}`, 10);

/** One bcrypt check against a throwaway hash, so a refusal takes as long as a real check. */
export async function dummyPasswordCompare(password: string): Promise<void> {
  await verifyPassword(password, DUMMY_HASH);
}

async function refuseAfterDummyCompare(password: string): Promise<null> {
  await dummyPasswordCompare(password);
  return null;
}

export async function verifyUserCredentials(
  email: string,
  password: string
): Promise<{ email: string; name: string; pending: boolean } | null> {
  const e = normalizeEmail(email);
  if (!canRegisterOrSignIn(e).ok) return refuseAfterDummyCompare(password);
  if (!isDatabaseConfigured()) return refuseAfterDummyCompare(password);

  const user = await findUserByEmail(e);
  if (!user) return refuseAfterDummyCompare(password);

  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok) return null;

  return {
    email: user.email,
    name: user.name || user.email.split('@')[0],
    // Right password, but the sign-up email link has not been used yet.
    pending: user.emailVerifyPending === true,
  };
}

export function authConfigured(): boolean {
  return isDatabaseConfigured();
}
