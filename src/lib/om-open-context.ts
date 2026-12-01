/**
 * Which job details (client, description, division, template, revision…) the builder uses for the
 * manual it opens.
 *
 * `mci_om_context` is shared by every tab and holds whatever manual was opened or saved last. The
 * Generator, Dashboard, Copy and Rename write it for the number they open, so when its number matches
 * the manual being opened it is used for the job details. When it was written for a different manual
 * (another tab, an older session, a bookmark or reload), it is not used at all: the opened manual's
 * own saved details are, first from its local draft and then from the server copy once that loads.
 * The saved details of a book the server has always come from the server copy (contextAfterLoad):
 * the shared context is never used to change that book, even when its document number matches.
 */
import { owedServerSaveKey } from './om-save-command';
import { looksPlaceholder } from './om-book-role';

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
 * After the book loads. `loadedCtx` is the saved context of the copy shown; `serverCtx` is the
 * server copy's, or undefined when the server does not have the book (a new book) or the open is
 * an explicit identity change (Blank Doc not saved yet).
 *
 * A book the server has opens from that saved copy: the shared last-opened context is not used,
 * even when its document number matches. A new book (or an explicit identity change) still takes
 * the loaded copy's details when the context was built from the manual.
 */
export function contextAfterLoad(current: Ctx, loadedCtx: unknown, serverCtx: unknown = loadedCtx): Ctx {
  const server = serverCtx && typeof serverCtx === 'object' ? (serverCtx as Ctx) : null;
  const doc = docOf(current) || (server ? docOf(server) : '');
  if (server) {
    const saved: Ctx = { ...server };
    delete saved[OPENED_FROM_MANUAL];
    delete saved[LAUNCHED_HERE];
    const next: Ctx = { ...saved, documentNumber: doc, num: doc };
    if (sameSavedDetails(current, next)) return current;
    return next;
  }
  const fromManual = isOpenedFromManual(current);
  const loaded = loadedCtx && typeof loadedCtx === 'object' ? (loadedCtx as Ctx) : null;
  if (fromManual && loaded) {
    const saved = { ...loaded };
    delete saved[OPENED_FROM_MANUAL];
    delete saved[LAUNCHED_HERE];
    return { ...saved, documentNumber: doc, num: doc, [OPENED_FROM_MANUAL]: true };
  }
  return current;
}

/** True when `current` already is this book's saved details (no extra persistable keys). */
function sameSavedDetails(current: Ctx, next: Ctx): boolean {
  const skip = new Set([OPENED_FROM_MANUAL, LAUNCHED_HERE]);
  const keys = new Set([...Object.keys(current), ...Object.keys(next)]);
  for (const k of keys) {
    if (skip.has(k)) continue;
    if (stableEq(current[k], next[k])) continue;
    return false;
  }
  return true;
}

function stableEq(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a == null && b == null) return true;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

/** Set once the server has this number (loaded or saved), so a later 404 means it was moved or deleted. */
export function serverKnownKey(documentNumber: string): string {
  return 'mci_om_server_known_' + documentNumber.trim();
}

/** Set on a context by a launcher that starts a book here (Generator O&M or Blank, a new unnumbered manual, Blank Doc). */
export const LAUNCHED_HERE = 'launchedHere';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/**
 * A launcher is about to open documentNumber as a new book: it is marked as launched here, and an
 * earlier book that had the number (deleted or renamed away) no longer counts as on the server.
 */
export function launchContext<T extends Ctx>(documentNumber: string, ctx: T, store: Store): T {
  const doc = documentNumber.trim();
  try {
    store.setItem(serverKnownKey(doc), '0');
  } catch {
    
  }
  return { ...ctx, [LAUNCHED_HERE]: true };
}

export function isLaunchedHere(ctx: Ctx | null | undefined): boolean {
  return !!ctx && ctx[LAUNCHED_HERE] === true;
}

export function withoutLaunchMark(ctx: Ctx): Ctx {
  const next = { ...ctx };
  delete next[LAUNCHED_HERE];
  return next;
}

/**
 * Whether this browser has seen the book on the server. '1' is set when it loads or saves, '0' by a
 * launcher. Books last opened before this was recorded have no key; a local copy then counts as known,
 * since the builder saved books to the server by default.
 */
export function isServerKnown(documentNumber: string, getItem: GetItem): boolean {
  const doc = documentNumber.trim();
  const v = getItem(serverKnownKey(doc));
  if (v === '1') return true;
  if (v === '0') return false;
  return !!(getItem('mci_om_draft_' + doc) || getItem('mci_om_fields_' + doc));
}

/** After a Dashboard delete: forget the server record, a save owed for it and a stored context naming the deleted number. */
export function forgetDeletedBook(documentNumber: string, store: Store): void {
  const doc = documentNumber.trim();
  try {
    store.removeItem(serverKnownKey(doc));
    store.removeItem(owedServerSaveKey(doc));
    const raw = store.getItem('mci_om_context');
    if (raw) {
      const ctx = JSON.parse(raw) as Ctx;
      if (String(ctx?.documentNumber || ctx?.num || '').trim() === doc) store.removeItem('mci_om_context');
    }
  } catch {
    
  }
}

/**
 * A manual the server says does not exist (404, e.g. renamed or deleted) is not opened: no stale
 * local copy and no autosave that would create it again. It is opened only when a launcher just
 * started it here, or when neither a stored context for it nor a record of it on the server exists
 * in this browser (a new book reloaded before its first save).
 */
export function isMissingManual(opts: {
  openedCtx: Ctx | null | undefined;
  serverStatus: number | null;
  serverKnown: boolean;
  launched: boolean;
}): boolean {
  if (opts.serverStatus !== 404 || opts.launched) return false;
  return isOpenedFromManual(opts.openedCtx) || opts.serverKnown;
}

/** No definite answer from the server (timeout, network error, 5xx, 401): open, but do not autosave yet. */
export function needsServerHold(opts: { serverStatus: number | null; launched: boolean }): boolean {
  if (opts.launched) return false;
  return opts.serverStatus !== 200 && opts.serverStatus !== 404;
}

export function serverHoldMessage(serverStatus: number | null): string {
  const why = serverStatus === null ? 'did not answer' : `answered ${serverStatus}`;
  return `The server ${why} when this manual opened. AutoSave is paused until it confirms the manual; trying again every 15 seconds.`;
}

/**
 * The context the builder starts from for bootDoc (the ?doc= number, or '' when there is none):
 * null when there is nothing to open. A launcher's mark is removed from the stored context here.
 */
export function readBootContext(bootDoc: string, store: Store): { ctx: Ctx | null; launched: boolean } | null {
  let raw = '';
  try {
    raw = store.getItem('mci_om_context') || '';
  } catch {
    raw = '';
  }
  if (!bootDoc && !raw) return null;
  let ctx: Ctx | null = null;
  if (raw) {
    try {
      const obj = JSON.parse(raw);
      ctx = obj && typeof obj === 'object' ? (obj as Ctx) : null;
    } catch {
      ctx = null;
    }
  }
  if (bootDoc) {
    ctx = contextForOpenedManual(bootDoc, ctx, readOwnContext(bootDoc, (k) => store.getItem(k)));
  }
  const launched = isLaunchedHere(ctx);
  if (ctx && launched) {
    ctx = withoutLaunchMark(ctx);
    try {
      store.setItem('mci_om_context', JSON.stringify(ctx));
    } catch {
      
    }
  }
  return { ctx, launched };
}

export const UNNUMBERED_NOT_AVAILABLE_MESSAGE = "This manual isn't available.";

export function missingManualMessage(documentNumber: string): string {
  // An unnumbered key says nothing about the book (or whether there is one).
  if (looksPlaceholder(documentNumber)) return UNNUMBERED_NOT_AVAILABLE_MESSAGE;
  return (
    `There is no saved manual under ${documentNumber}. It may have been renamed or deleted. ` +
    'Open it from the Dashboard.'
  );
}
