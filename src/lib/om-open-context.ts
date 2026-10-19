/**
 * Which job details (client, description, division, template, revision…) the builder uses for the
 * manual it opens.
 *
 * `mci_om_context` is shared by every tab and holds whatever manual was opened or saved last. The
 * Generator, Dashboard, Copy and Rename write it for the number they open, so when its number matches
 * the manual being opened it is used as is. When it was written for a different manual (another tab,
 * an older session, a bookmark or reload), it is not used at all: the opened manual's own saved
 * details are, first from its local draft and then from the server copy once that loads.
 */

/** Set on a context built from the opened manual, so the builder knows to take the loaded book's details. */
export const OPENED_FROM_MANUAL = 'openedFromManual';

type Ctx = Record<string, unknown>;
type GetItem = (key: string) => string | null;

function docOf(ctx: Ctx | null | undefined): string {
  if (!ctx || typeof ctx !== 'object') return '';
  return String(ctx.documentNumber || ctx.num || '').trim();
}

function parseObject(raw: string | null | undefined): Ctx | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Ctx) : null;
  } catch {
    return null;
  }
}

/** The manual's own saved details from this browser (its local draft), if any. */
export function readOwnContext(documentNumber: string, getItem: GetItem): Ctx | null {
  const doc = documentNumber.trim();
  if (!doc) return null;
  for (const key of ['mci_om_draft_' + doc, 'mci_om_fields_' + doc]) {
    let row: Ctx | null = null;
    try {
      row = parseObject(getItem(key));
    } catch {
      row = null;
    }
    const ctx = row && row.ctx && typeof row.ctx === 'object' ? (row.ctx as Ctx) : null;
    if (ctx && (!docOf(ctx) || docOf(ctx) === doc)) return ctx;
  }
  return null;
}

/**
 * The context to open `documentNumber` with. `stored` is the shared last-opened context; `own` is
 * the opened manual's saved context (readOwnContext), or null when this browser has none.
 */
export function contextForOpenedManual(documentNumber: string, stored: Ctx | null, own: Ctx | null): Ctx {
  const doc = documentNumber.trim();
  if (stored && docOf(stored) === doc) return { ...stored, documentNumber: doc, num: doc };
  const base: Ctx = own && typeof own === 'object' ? { ...own } : {};
  delete base[OPENED_FROM_MANUAL];
  return { ...base, documentNumber: doc, num: doc, [OPENED_FROM_MANUAL]: true };
}

/** True when `ctx` was built from the opened manual rather than written by a launcher for it. */
export function isOpenedFromManual(ctx: Ctx | null | undefined): boolean {
  return !!ctx && ctx[OPENED_FROM_MANUAL] === true;
}

/**
 * After the book loads: a context built from the manual takes the loaded book's saved details
 * (server or local, whichever is newer). Launcher contexts are returned unchanged.
 */
export function contextAfterLoad(current: Ctx, loadedCtx: unknown): Ctx {
  if (!isOpenedFromManual(current)) return current;
  if (!loadedCtx || typeof loadedCtx !== 'object') return current;
  const doc = docOf(current);
  const saved = { ...(loadedCtx as Ctx) };
  delete saved[OPENED_FROM_MANUAL];
  return { ...saved, documentNumber: doc, num: doc, [OPENED_FROM_MANUAL]: true };
}

/** Set once the server has this number (loaded or saved), so a later 404 means it was moved or deleted. */
export function serverKnownKey(documentNumber: string): string {
  return 'mci_om_server_known_' + documentNumber.trim();
}

/**
 * A manual opened with ?doc= in the URL that the server says does not exist (404, e.g. renamed or
 * deleted) is not opened: no stale local copy and no autosave that would create it again. The one
 * exception is a book a launcher has just started here and the server has never had (a new Generator
 * or unnumbered manual before its first save). Any other answer, including a network error or
 * timeout, opens it as before.
 */
export function isMissingManual(opts: {
  fromUrl: boolean;
  openedCtx: Ctx | null | undefined;
  serverStatus: number | null;
  serverKnown: boolean;
}): boolean {
  if (!opts.fromUrl || opts.serverStatus !== 404) return false;
  return isOpenedFromManual(opts.openedCtx) || opts.serverKnown;
}

export function missingManualMessage(documentNumber: string): string {
  return (
    `There is no saved manual under ${documentNumber}. It may have been renamed or deleted. ` +
    'Open it from the Dashboard.'
  );
}
