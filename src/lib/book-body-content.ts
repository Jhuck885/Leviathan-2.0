/**
 * Empty-over-content guard, shared by every builder and book type (one save path).
 *
 * A save whose book body is empty (no field text, no added sections with text or a typed title, no
 * renamed sections, no figures, tables, notes, HMI plates, PDFs or text boxes with text) never replaces a stored book whose body is not: an editor that opened empty or did
 * not load is refused, so the stored text stays. The cover and revision rows are not body: a page
 * that failed to load still sends its default cover.
 */
import { sectionTextBoxes, type SectionTextBox } from './om-media';
import { checkImageSrc } from './om-image-src';
import { WTP_TITLES } from './om-presets/ftx-wtp-verbiage';

export const EMPTY_SAVE_CODE = 'EMPTY_OVER_CONTENT';
export const EMPTY_SAVE_MESSAGE =
  'Not saved: this page shows no book text, but the saved copy has text, so it was not replaced. Reload the book to see the saved copy.';

type BodyLike =
  | { fields?: unknown; customSections?: unknown; mediaMap?: unknown; sectionOverrides?: unknown; ctx?: unknown }
  | null
  | undefined;

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function listLength(v: unknown): number {
  return Array.isArray(v) ? v.length : 0;
}

/**
 * Text with markup and non-breaking spaces removed: '<p></p>', '<br>' or '&nbsp;' is no text.
 * Only real tags are stripped (a '<' followed by a tag name, '/' or '!'), so text a user typed
 * such as '<>' or 'a < b > c' stays text.
 */
export function plainText(v: unknown): string {
  return typeof v === 'string'
    ? v
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/<\/?[a-zA-Z][^<>]*>/g, '')
        .replace(/&nbsp;|\u00a0/g, ' ')
        .trim()
    : '';
}

const hasText = (v: unknown) => !!plainText(v);

/** Text boxes with text: the textBoxes list, or the legacy single textBox when the list is empty. */
function textBoxCount(m: Record<string, unknown>): number {
  return sectionTextBoxes(m as { textBoxes?: SectionTextBox[]; textBox?: SectionTextBox }).filter((box) => hasText(box.content)).length;
}

/**
 * A cell picture: an image data URL or app image path the editor can show (checkImageSrc), or an
 * http(s) image URL. Blanks, stray text and other schemes ('about:blank') are not pictures.
 */
export function isCellPicture(v: unknown): boolean {
  if (typeof v !== 'string') return false;
  const src = v.trim();
  if (!src) return false;
  if (checkImageSrc(src).ok) return true;
  return /^https?:\/\/[^\s/]+\/\S+$/i.test(src);
}

/** A table is content only when a header or a cell holds text (or a cell holds a picture); an empty grid is not. */
export function tableHasContent(t: unknown): boolean {
  if (!isRecord(t)) return false;
  if (Array.isArray(t.headers) && t.headers.some(hasText)) return true;
  if (Array.isArray(t.rows) && t.rows.some((row) => Array.isArray(row) && row.some(hasText))) return true;
  return Array.isArray(t.cellImages) && t.cellImages.some((row) => Array.isArray(row) && row.some(isCellPicture));
}

/** The title + Add Section gives an added section when none was typed. */
export const UNTYPED_SECTION_TITLE = 'Untitled';

/** A title the user typed: text, and not the untyped default. */
function isTypedTitle(v: unknown): boolean {
  const t = plainText(v);
  return !!t && t !== UNTYPED_SECTION_TITLE;
}

/** An added section with text. */
function customHasText(c: unknown): boolean {
  return isRecord(c) && hasText(c.content);
}

/** An added section with no text yet whose title was typed ('Site Notes'). */
function customTitleOnly(c: unknown): boolean {
  return isRecord(c) && !hasText(c.content) && isTypedTitle(c.title);
}

function customCount(book: Record<string, unknown>, test: (c: unknown) => boolean): number {
  if (!isRecord(book.customSections)) return 0;
  let n = 0;
  for (const list of Object.values(book.customSections)) if (Array.isArray(list)) n += list.filter(test).length;
  return n;
}

/** The book's section title overrides (top level, or in ctx as the server stores them). */
function titleOverrides(book: Record<string, unknown>): Record<string, unknown> {
  const top = isRecord(book.sectionOverrides) ? book.sectionOverrides : null;
  const inCtx = isRecord(book.ctx) && isRecord(book.ctx.sectionOverrides) ? book.ctx.sectionOverrides : null;
  const titles = (top && isRecord(top.titles) ? top.titles : null) || (inCtx && isRecord(inCtx.titles) ? inCtx.titles : null);
  return titles || {};
}

/** A section renamed by the user: title text that is not the PS WTP preset's own (the open adds those). */
function renamedCount(book: Record<string, unknown>): number {
  return Object.entries(titleOverrides(book)).filter(([id, t]) => hasText(t) && plainText(t) !== WTP_TITLES[id]).length;
}

/**
 * How many body items the book holds: fields with text, added sections with text or a typed title,
 * template sections renamed (a title override with text), tables with text, figures, notes, HMI
 * plates, PDFs and text boxes with text. One counter for the save guard (client and server), for
 * which copy opens (om-draft-merge) and for what counts as work on open (draftHasPayload).
 */
export function bodyContentCount(book: BodyLike): number {
  if (!isRecord(book)) return 0;
  let n = 0;
  if (isRecord(book.fields)) {
    for (const v of Object.values(book.fields)) if (hasText(v)) n += 1;
  }
  n += customCount(book, customHasText) + typedTitleCount(book);
  if (isRecord(book.mediaMap)) {
    for (const m of Object.values(book.mediaMap)) {
      if (!isRecord(m)) continue;
      n += listLength(m.images) + listLength(m.alerts) + listLength(m.hmiPlates) + listLength(m.pdfs);
      if (Array.isArray(m.tables)) n += m.tables.filter(tableHasContent).length;
      n += textBoxCount(m);
    }
  }
  return n;
}

/**
 * The titles the user typed that hold no text yet: added sections with a typed title and no text,
 * and template sections renamed. Part of bodyContentCount (a typed title is the user's work); the
 * open uses it only to tell a title-only blank book from one with text, so no stock text is added.
 */
export function typedTitleCount(book: BodyLike): number {
  if (!isRecord(book)) return 0;
  return customCount(book, customTitleOnly) + renamedCount(book);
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
