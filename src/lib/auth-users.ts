/**
 * Allowed writers for Path A (Vercel bridge).
 *
 * Configure via env (Vercel → Settings → Environment Variables):
 *
 *   LEVIATHAN_USERS=alice@motorcontrols.com:ChangeMe1,bob@motorcontrols.com:ChangeMe2,carol@motorcontrols.com:ChangeMe3
 *
 * Rules:
 *   - email MUST end with @motorcontrols.com
 *   - max 10 users (we only need 3)
 *   - password min 8 chars
 *
 * On Windows host later, swap this for Entra ID / SQL Server users without rewriting pages.
 */

import bcrypt from 'bcryptjs';

export type AuthUser = {
  email: string;
  name: string;
  password: string;
};

const DOMAIN = '@motorcontrols.com';

function parseUsersFromEnv(): AuthUser[] {
  const raw = (process.env.LEVIATHAN_USERS || '').trim();
  if (!raw) return [];

  const out: AuthUser[] = [];
  for (const part of raw.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const colon = trimmed.indexOf(':');
    if (colon < 1) continue;
    const email = trimmed.slice(0, colon).trim().toLowerCase();
    const password = trimmed.slice(colon + 1);
    if (!email.endsWith(DOMAIN)) continue;
    if (password.length < 8) continue;
    const local = email.split('@')[0] || 'user';
    out.push({
      email,
      name: local.replace(/[._]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      password,
    });
  }
  return out.slice(0, 10);
}

/** Cached parse — env does not change at runtime on Vercel. */
let cached: AuthUser[] | null = null;

export function getAllowedUsers(): AuthUser[] {
  if (!cached) cached = parseUsersFromEnv();
  return cached;
}

export function isEmailAllowed(email: string): boolean {
  const e = email.trim().toLowerCase();
  if (!e.endsWith(DOMAIN)) return false;
  const users = getAllowedUsers();
  if (!users.length) return false;
  return users.some((u) => u.email === e);
}

export async function verifyUserCredentials(
  email: string,
  password: string
): Promise<{ email: string; name: string } | null> {
  const e = email.trim().toLowerCase();
  if (!e.endsWith(DOMAIN)) return null;
  const user = getAllowedUsers().find((u) => u.email === e);
  if (!user) return null;
  // Constant-time-ish compare via bcrypt hash of the configured password
  const hash = await bcrypt.hash(user.password, 8);
  const ok = await bcrypt.compare(password, hash);
  // Also accept direct match for first login simplicity (env passwords are plaintext by design for 3-user internal tool)
  if (ok || password === user.password) {
    return { email: user.email, name: user.name };
  }
  return null;
}

export function authConfigured(): boolean {
  return getAllowedUsers().length > 0;
}
