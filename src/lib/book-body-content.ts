/**
 * Empty-over-content guard, shared by every builder and book type (one save path).
 *
 * A save whose book body is empty (no field text, no added sections, no figures, tables, notes or
 * HMI plates) never replaces a stored book whose body is not: an editor that opened empty or did
 * not load is refused, so the stored text stays. The cover and revision rows are not body: a page
 * that failed to load still sends its default cover.
 */

export const EMPTY_SAVE_CODE = 'EMPTY_OVER_CONTENT';
export const EMPTY_SAVE_MESSAGE =
  'Not saved: this page shows no book text, but the saved copy has text. Nothing was overwritten. Reload the book to see it.';

type BodyLike = { fields?: unknown; customSections?: unknown; mediaMap?: unknown } | null | undefined;

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function listLength(v: unknown): number {
  return Array.isArray(v) ? v.length : 0;
}

/** How many body items the book holds: filled fields, added sections and media items. */
export function bodyContentCount(book: BodyLike): number {
  if (!isRecord(book)) return 0;
  let n = 0;
  if (isRecord(book.fields)) {
    for (const v of Object.values(book.fields)) if (typeof v === 'string' && v.trim()) n += 1;
  }
  if (isRecord(book.customSections)) {
    for (const list of Object.values(book.customSections)) n += listLength(list);
  }
  if (isRecord(book.mediaMap)) {
    for (const m of Object.values(book.mediaMap)) {
      if (!isRecord(m)) continue;
      n += listLength(m.images) + listLength(m.tables) + listLength(m.alerts) + listLength(m.hmiPlates) + listLength(m.pdfs);
    }
  }
  return n;
}

/** True when saving `incoming` would replace the stored book's body with an empty one. */
export function emptiesStoredBody(incoming: BodyLike, stored: BodyLike): boolean {
  return bodyContentCount(incoming) === 0 && bodyContentCount(stored) > 0;
}

export class EmptyOverContentError extends Error {
  readonly code = EMPTY_SAVE_CODE;
  readonly status = 409;
  constructor() {
    super(EMPTY_SAVE_MESSAGE);
    this.name = 'EmptyOverContentError';
  }
}
