// No server imports: this module is also used by client code.
import { isOwner } from './owner';
const normalizeEmail = (e: string) => e.trim().toLowerCase();

/** Token the client must send to confirm a full register wipe. */
export const REGISTER_CLEAR_CONFIRM = 'CLEAR-ALL-REGISTER';

/** Admins come from LEVIATHAN_ADMIN_EMAILS (comma-separated). Empty means nobody can wipe. */
export function getRegisterAdminEmails(): string[] {
  return (process.env.LEVIATHAN_ADMIN_EMAILS || '')
    .split(',')
    .map((e) => normalizeEmail(e))
    .filter(Boolean);
}

export function isRegisterAdmin(email: string | null | undefined): boolean {
  if (!email) return false;
  return getRegisterAdminEmails().includes(normalizeEmail(email));
}

export type ClearCheck = { ok: true } | { ok: false; status: 401 | 403 | 400; error: string };

export function checkRegisterClear(email: string | null | undefined, confirm: unknown): ClearCheck {
  if (!email) return { ok: false, status: 401, error: 'Unauthorized' };
  // Clearing deletes register rows: owner-only, like every other delete, and still an admin.
  if (!isOwner(email) || !isRegisterAdmin(email)) {
    return { ok: false, status: 403, error: 'Only a register admin can clear the register.' };
  }
  if (confirm !== REGISTER_CLEAR_CONFIRM) {
    return { ok: false, status: 400, error: 'Clearing the register requires explicit confirmation.' };
  }
  return { ok: true };
}
