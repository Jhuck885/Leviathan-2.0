/**
 * Starter-text guard, next to the empty-over-content guard (book-body-content), on the same one save
 * path for every builder and book type.
 *
 * A save whose body is only the book's own template starter text (none of the user's text) never
 * replaces a stored book that holds the user's text: an editor that opened without the saved copy
 * fills template defaults, and saving that would put defaults over the user's book. Starter text is
 * whatever the book's own template gives a new book: the fields and stock tables the editor seeds
 * (initialOmFields / initialOmMedia) and the template's field map (selectBookTemplate). Nothing is a
 * hard-coded list. A field the user changed, an added section, a text box with text, a figure, PDF,
 * alert, HMI plate or a table that is not a stock one is the user's text.
 */
import { EmptyOverContentError, STARTER_SAVE_CODE, STARTER_SAVE_MESSAGE, bodyContentCount } from './book-body-content';
import { initialOmFields, initialOmMedia } from './om-defaults';
import { selectBookTemplate, type BookTemplateInput } from './om-template-select';


type Ctx = BookTemplateInput & { description?: string | null; client?: string | null; noStockAttachIndex?: unknown };
type BookLike = { ctx?: unknown; fields?: unknown; customSections?: unknown; mediaMap?: unknown } | null | undefined;

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

const norm = (v: unknown) =>
  String(v ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const tableKey = (t: unknown) => {
  if (!isRecord(t)) return '';
  return JSON.stringify([norm(t.title), t.variant || '', t.headers ?? null, t.rows ?? null]);
};

type Starter = { fields: Map<string, Set<string>>; tables: Set<string> };

function ctxOf(book: BookLike): Ctx | null {
  return isRecord(book) && isRecord(book.ctx) ? (book.ctx as Ctx) : null;
}

function addStarter(into: Starter, ctx: Ctx) {
  const projectType = String(ctx.projectType || '');
  const addField = (id: string, v: unknown) => {
    const t = norm(v);
    if (!t) return;
    const set = into.fields.get(id) || new Set<string>();
    set.add(t);
    into.fields.set(id, set);
  };
  // The editor seeds a book as new (blank when the book is blank) on its first open, and with the
  // template's text on any later open (blankDocument false once a body exists): both are starter text.
  for (const blank of new Set([!!ctx.blankDocument, false])) {
    try {
      const seeded = initialOmFields(
        {
          projectType,
          description: String(ctx.description || ''),
          client: String(ctx.client || ''),
          wetTemplateId: ctx.wetTemplateId ?? null,
          psTemplateId: ctx.psTemplateId ?? null,
          blankDocument: blank,
          docType: ctx.docType ?? null,
          documentNumber: ctx.documentNumber ?? null,
        },
        null
      );
      for (const [id, v] of Object.entries(seeded)) addField(id, v);
    } catch {
      // A template that cannot seed has no starter fields.
    }
    try {
      const media = initialOmMedia(
        projectType,
        null,
        blank,
        ctx.psTemplateId ?? null,
        ctx.wetTemplateId ?? null,
        ctx.docType ?? null,
        ctx.documentNumber ?? null,
        { stockAttachIndex: ctx.noStockAttachIndex !== true }
      );
      for (const m of Object.values(media)) {
        if (!isRecord(m) || !Array.isArray(m.tables)) continue;
        for (const t of m.tables) into.tables.add(tableKey(t));
      }
    } catch {
      // No stock tables.
    }
  }
  try {
    for (const [id, v] of Object.entries(selectBookTemplate(ctx).emptyFieldMap())) addField(id, v);
  } catch {
    // Same.
  }
}

/** The starter text of the template(s) these books were made from. */
export function bookStarter(...books: BookLike[]): Starter {
  const starter: Starter = { fields: new Map(), tables: new Set() };
  const seen = new Set<string>();
  for (const b of books) {
    const ctx = ctxOf(b);
    if (!ctx) continue;
    const key = JSON.stringify([ctx.projectType, ctx.wetTemplateId, ctx.psTemplateId, ctx.wspTemplateId, !!ctx.blankDocument, ctx.docType, ctx.documentNumber, ctx.description, ctx.client, ctx.noStockAttachIndex]);
    if (seen.has(key)) continue;
    seen.add(key);
    addStarter(starter, ctx);
  }
  return starter;
}

function hasText(box: unknown): boolean {
  return isRecord(box) && !!norm(box.content);
}

/** How many items of the book body are the user's own (not template starter text). */
export function userContentCount(book: BookLike, starter: Starter): number {
  if (!isRecord(book)) return 0;
  let n = 0;
  if (isRecord(book.fields)) {
    for (const [id, v] of Object.entries(book.fields)) {
      const t = norm(v);
      if (t && !starter.fields.get(id)?.has(t)) n += 1;
    }
  }
  if (isRecord(book.customSections)) {
    for (const list of Object.values(book.customSections)) n += Array.isArray(list) ? list.length : 0;
  }
  if (isRecord(book.mediaMap)) {
    for (const m of Object.values(book.mediaMap)) {
      if (!isRecord(m)) continue;
      for (const k of ['images', 'alerts', 'hmiPlates', 'pdfs'] as const) n += Array.isArray(m[k]) ? (m[k] as unknown[]).length : 0;
      if (Array.isArray(m.tables)) n += m.tables.filter((t) => !starter.tables.has(tableKey(t))).length;
      const boxes = Array.isArray(m.textBoxes) && m.textBoxes.length ? m.textBoxes : m.textBox ? [m.textBox] : [];
      n += boxes.filter(hasText).length;
    }
  }
  return n;
}

/**
 * True when saving `incoming` would put only template starter text over a stored book that holds
 * the user's text. An empty body is the empty guard's case (EMPTY_OVER_CONTENT), not this one.
 */
export function startersOverStoredText(incoming: BookLike, stored: BookLike): boolean {
  if (!stored || bodyContentCount(incoming as never) === 0) return false;
  const starter = bookStarter(incoming, stored);
  return userContentCount(incoming, starter) === 0 && userContentCount(stored, starter) > 0;
}

/** A browser copy with none of the user's text (empty or only starter text): nothing is lost dropping it. */
export function hasNoUserText(book: BookLike): boolean {
  return bodyContentCount(book as never) === 0 || userContentCount(book, bookStarter(book)) === 0;
}

export class StarterOverContentError extends EmptyOverContentError {
  override readonly code: string = STARTER_SAVE_CODE;
  constructor() {
    super();
    this.message = STARTER_SAVE_MESSAGE;
    this.name = 'StarterOverContentError';
  }
}
