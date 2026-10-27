// No server imports: this module is also used by client code.
const normalizeEmail = (e: string) => e.trim().toLowerCase();

/** Admins come from LEVIATHAN_ADMIN_EMAILS (comma-separated). Empty means nobody is an admin. */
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
