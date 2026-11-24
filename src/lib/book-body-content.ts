/**
 * Empty-over-content guard, shared by every builder and book type (one save path).
 *
 * A save whose book body is empty (no field text, no added sections, no figures, tables, notes,
 * HMI plates, PDFs or text boxes with text) never replaces a stored book whose body is not: an editor that opened empty or did
 * not load is refused, so the stored text stays. The cover and revision rows are not body: a page
 * that failed to load still sends its default cover.
 */
import { sectionTextBoxes, type SectionTextBox } from './om-media';

export const EMPTY_SAVE_CODE = 'EMPTY_OVER_CONTENT';
export const EMPTY_SAVE_MESSAGE =
  'Not saved: this page shows no book text, but the saved copy has text, so it was not replaced. Reload the book to see the saved copy.';

type BodyLike = { fields?: unknown; customSections?: unknown; mediaMap?: unknown } | null | undefined;

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function listLength(v: unknown): number {
  return Array.isArray(v) ? v.length : 0;
}

/** Text with tags and non-breaking spaces removed: '<p></p>' or '&nbsp;' is no text. */
function plainText(v: unknown): string {
  return typeof v === 'string' ? v.replace(/<[^>]*>/g, '').replace(/&nbsp;|\u00a0/g, ' ').trim() : '';
}

/** Text boxes with text: the textBoxes list, or the legacy single textBox when the list is empty. */
function textBoxCount(m: Record<string, unknown>): number {
  return sectionTextBoxes(m as { textBoxes?: SectionTextBox[]; textBox?: SectionTextBox }).filter((box) => plainText(box.content)).length;
}

/** How many body items the book holds: filled fields, added sections, media items and text boxes with text. */
export function bodyContentCount(book: BodyLike): number {
  if (!isRecord(book)) return 0;
  let n = 0;
  if (isRecord(book.fields)) {
    for (const v of Object.values(book.fields)) if (plainText(v)) n += 1;
  }
  if (isRecord(book.customSections)) {
    for (const list of Object.values(book.customSections)) n += listLength(list);
  }
  if (isRecord(book.mediaMap)) {
    for (const m of Object.values(book.mediaMap)) {
      if (!isRecord(m)) continue;
      n += listLength(m.images) + listLength(m.tables) + listLength(m.alerts) + listLength(m.hmiPlates) + listLength(m.pdfs);
      n += textBoxCount(m);
    }
  }
  return n;
}

/** True when saving `incoming` would replace the stored book's body with an empty one. */
export function emptiesStoredBody(incoming: BodyLike, stored: BodyLike): boolean {
  return bodyContentCount(incoming) === 0 && bodyContentCount(stored) > 0;
}

/** Starter-text guard (book-starter-content): only template starter text over the user's saved text. */
export const STARTER_SAVE_CODE = 'STARTER_OVER_CONTENT';
export const STARTER_SAVE_MESSAGE =
  "Not saved: this page shows only the template's starter text, but the saved copy has your text, so it was not replaced. Reload the book to see the saved copy.";

export class EmptyOverContentError extends Error {
  readonly code: string = EMPTY_SAVE_CODE;
  readonly status = 409;
  constructor() {
    super(EMPTY_SAVE_MESSAGE);
    this.name = 'EmptyOverContentError';
  }
}
