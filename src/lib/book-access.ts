import { bookRole, looksPlaceholder } from './om-book-role';
import { isOwner } from './owner';

/**
 * Who may see and change an unnumbered book. The owner may do everything. Anyone else: a Working
 * book answers as a key with no book does; a Master can be read but not written; a new unnumbered key
 * cannot be started. Numbered books are not affected.
 */

export const MASTER_READ_ONLY_MESSAGE = 'Masters are read-only. Use Create document from Master.';
export const MASTER_READ_ONLY_CODE = 'MASTER_READ_ONLY';
export const OWNER_ONLY_START_MESSAGE = 'Only the owner can start an unnumbered manual.';
export const OWNER_ONLY_START_CODE = 'OWNER_ONLY_START';
export const MASTER_KEEPS_KEY_MESSAGE = 'A Master keeps its key. Use Create document from Master.';
export const MASTER_KEEPS_KEY_CODE = 'MASTER_KEEPS_KEY';

/** The body GET /api/drafts/[documentNumber] sends for a number with no book. */
export const MISSING_BOOK_BODY = { draft: null, database: true } as const;

export type BookAccessMode = 'read' | 'write';
type StoredBook = { documentNumber?: unknown; ctx?: unknown } | null | undefined;

export type BookAccess =
  | { ok: true }
  | { ok: false; status: 404; body: typeof MISSING_BOOK_BODY }
  | { ok: false; status: 403; body: { error: string; code: string } };

const OK: BookAccess = { ok: true };
const NOT_FOUND: BookAccess = { ok: false, status: 404, body: MISSING_BOOK_BODY };
const OWNER_ONLY_START: BookAccess = { ok: false, status: 403, body: { error: OWNER_ONLY_START_MESSAGE, code: OWNER_ONLY_START_CODE } };

/** `stored` is the book saved under documentNumber, or null when there is none. */
export function bookAccess(email: unknown, documentNumber: string, stored: StoredBook, mode: BookAccessMode): BookAccess {
  if (isOwner(email)) return OK;
  if (!stored) {
    if (mode === 'read' || !looksPlaceholder(documentNumber)) return OK;
    return OWNER_ONLY_START;
  }
  const role = bookRole(documentNumber, stored);
  // A Working book gets the answers a key with no book gets: not found to read, cannot start to write.
  if (role === 'working') return mode === 'write' ? OWNER_ONLY_START : NOT_FOUND;
  if (role === 'master' && mode === 'write') {
    return { ok: false, status: 403, body: { error: MASTER_READ_ONLY_MESSAGE, code: MASTER_READ_ONLY_CODE } };
  }
  return OK;
}

/** A refused bookAccess, thrown from the cabinet; routes answer with its status and body. */
export class BookAccessError extends Error {
  constructor(public readonly status: 403 | 404, public readonly body: Record<string, unknown>) {
    super(typeof body.error === 'string' ? body.error : 'Not found');
    this.name = 'BookAccessError';
  }
}

export function assertBookAccess(email: unknown, documentNumber: string, stored: StoredBook, mode: BookAccessMode): void {
  const access = bookAccess(email, documentNumber, stored, mode);
  if (!access.ok) throw new BookAccessError(access.status, { ...access.body });
}

/** Anyone renaming or renumbering a Master: refused (it keeps its key). */
export class MasterKeepsKeyError extends Error {
  readonly code = MASTER_KEEPS_KEY_CODE;
  constructor() {
    super(MASTER_KEEPS_KEY_MESSAGE);
    this.name = 'MasterKeepsKeyError';
  }
}

export const MASTER_STALE_MESSAGE =
  'The Master changed since you opened it. Reload the page, then make your edits again.';
export const MASTER_STALE_CODE = 'MASTER_STALE';

export const BOOK_STALE_MESSAGE =
  'A newer version of this book was saved somewhere else (another tab or computer) after this page loaded it, so these changes were not saved over it.';
export const BOOK_STALE_CODE = 'BOOK_STALE';

/** A save based on an older stored copy than the one the server holds now (another tab or computer saved since). */
export class BookStaleError extends Error {
  readonly code = BOOK_STALE_CODE;
  constructor() {
    super(BOOK_STALE_MESSAGE);
    this.name = 'BookStaleError';
  }
}

export const BOOK_DELETED_MESSAGE =
  'This book was deleted after this page opened it, so these changes did not bring it back.';
export const BOOK_DELETED_CODE = 'BOOK_DELETED';

/** A save based on a stored copy that is gone now (the book was deleted since): never recreated. */
export class BookDeletedError extends Error {
  readonly code = BOOK_DELETED_CODE;
  constructor() {
    super(BOOK_DELETED_MESSAGE);
    this.name = 'BookDeletedError';
  }
}

/** Owner Save Draft on a Master whose row changed since the tab loaded. */
export class MasterStaleError extends Error {
  readonly code = MASTER_STALE_CODE;
  constructor() {
    super(MASTER_STALE_MESSAGE);
    this.name = 'MasterStaleError';
  }
}

