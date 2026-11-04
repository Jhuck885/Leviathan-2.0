/**
 * The one account that owns this app. Owner-only tools (Edit number) check the signed-in email
 * against this constant, on the server and in the UI. Not a role and not an env list.
 * No imports, so client components can use it.
 */
export const OWNER_EMAIL = 'jhuckabee@motorcontrols.com';

/** Trimmed, lower-cased email, '' for anything that is not a string. */
export function normalizeOwnerEmail(email: unknown): string {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

/** Shown when someone other than the owner tries to delete a register row. */
export const REGISTER_REMOVE_FORBIDDEN_MESSAGE = 'Only the owner can delete this entry. Ask them to delete it.';

/** Shown when someone other than the owner tries to delete a saved book. */
export const BOOK_DELETE_FORBIDDEN_MESSAGE = 'Only the owner can delete a book. Ask them to delete it.';

/** Shown when someone other than the owner tries to remove a section PDF attachment. */
export const PDF_ATTACH_REMOVE_FORBIDDEN_MESSAGE = 'Only the owner can remove an attached PDF. Ask them to remove it.';

/**
 * True only for the owner's signed-in email. Sessions on this app carry no database user id
 * (auth.ts sets the id to the email and the session callback does not expose it), so the email
 * is the only stable key to match.
 */
export function isOwner(email: unknown): boolean {
  const e = normalizeOwnerEmail(email);
  return e !== '' && e === normalizeOwnerEmail(OWNER_EMAIL);
}
