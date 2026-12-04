/**
 * The accounts that own this app. Owner-only tools check the signed-in email
 * against this list, on the server and in the UI. Not a role and not an env list.
 * No imports, so client components can use it.
 */
export const OWNER_EMAILS = [
  'jhuckabee@motorcontrols.com',
  'pranganath@motorcontrols.com',
] as const;

/**
 * One address from OWNER_EMAILS, for fixtures that need a single owner email.
 * Owner checks use isOwner, which matches every address on the list.
 */
export const OWNER_EMAIL = OWNER_EMAILS[0];

/** Trimmed, lower-cased email, '' for anything that is not a string. */
export function normalizeOwnerEmail(email: unknown): string {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

const OWNER_EMAIL_SET = new Set(OWNER_EMAILS.map((email) => normalizeOwnerEmail(email)));

/** Shown when someone other than the owner tries to delete a register row. */
export const REGISTER_REMOVE_FORBIDDEN_MESSAGE = 'Only the owner can delete this entry. Ask them to delete it.';

/** Shown when someone other than the owner tries to delete a saved book. */
export const BOOK_DELETE_FORBIDDEN_MESSAGE = 'Only the owner can delete a book. Ask them to delete it.';

/** Shown when someone other than the owner tries to remove a section PDF attachment. */
export const PDF_ATTACH_REMOVE_FORBIDDEN_MESSAGE = 'Only the owner can remove an attached PDF. Ask them to remove it.';

/**
 * True only for an owner's signed-in email. Sessions on this app carry no database user id
 * (auth.ts sets the id to the email and the session callback does not expose it), so the email
 * is the only stable key to match. Comparison is trimmed and case-insensitive.
 */
export function isOwner(email: unknown): boolean {
  const e = normalizeOwnerEmail(email);
  return e !== '' && OWNER_EMAIL_SET.has(e);
}
