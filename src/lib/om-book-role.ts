import { isPlaceholderDocNumber } from './om-unnumbered';

/**
 * What a saved book is, for who may see and change it:
 * - master: an unnumbered book labelled Master (everyone reads it; only the owner changes it);
 * - working: any other unnumbered book (the owner's own copy; nobody else sees it);
 * - document: a numbered book, as before.
 */
export type BookRole = 'master' | 'working' | 'document';

/**
 * Any spelling of a placeholder key (case, dash kind, spaces). Drive finds a book by a loose name
 * match, so a request for "unnumbered-…" can load UNNUMBERED-…; the access rules must hold for it too.
 */
export function looksPlaceholder(documentNumber: unknown): boolean {
  if (isPlaceholderDocNumber(documentNumber)) return true;
  return String(documentNumber ?? '').replace(/[^A-Za-z0-9]+/g, '').toUpperCase().startsWith('UNNUMBERED');
}

type BookLike = { documentNumber?: unknown; manualStatus?: unknown; role?: unknown; ctx?: unknown } | null | undefined;

function ctxOf(book: BookLike): Record<string, unknown> {
  const c = book?.ctx;
  return c && typeof c === 'object' && !Array.isArray(c) ? (c as Record<string, unknown>) : {};
}

/**
 * The role of a book asked for under `documentNumber`. `book` is the stored book (or a list row
 * with its manualStatus); the number it is stored under counts too, so a loose spelling of a
 * placeholder key is judged as that key.
 */
export function bookRole(documentNumber: unknown, book?: BookLike): BookRole {
  const ctx = ctxOf(book);
  const unnumbered = looksPlaceholder(documentNumber) || looksPlaceholder(book?.documentNumber) || looksPlaceholder(ctx.documentNumber);
  if (!unnumbered) return 'document';
  // Redacted Master GET/list rows carry role after the label was stripped (PLAN §2c).
  if (book?.role === 'master') return 'master';
  const status = book?.manualStatus ?? ctx.manualStatus;
  // A Master row may also be recognised by its back-pointer when the label is somehow missing.
  if (status === 'Master') return 'master';
  if (typeof ctx.masterOf === 'string' && ctx.masterOf.trim()) return 'master';
  return 'working';
}

/** /api/masters/link only accepts Working or Master numbers (placeholders). */
export function mastersLinkApplies(role: BookRole): boolean {
  return role === 'working' || role === 'master';
}

