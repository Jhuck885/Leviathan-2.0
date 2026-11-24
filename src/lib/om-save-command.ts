/**
 * One save command for the open manual. Save Draft, Ctrl+S, the Leave dialog, Save & Close and
 * Copy to new number all run it, so nothing finds the Save Draft button by its text any more.
 * The builder answers OPEN_BOOK_SAVE_EVENT (see om-open-book-save) with a named result, and each
 * caller acts on that result.
 */
import { HELD_SAVE_MESSAGE } from './om-held-save';

export type SaveFailReason = 'no-context' | 'busy' | 'missing-on-server' | 'timeout' | 'error' | 'read-only';

export type SaveResult =
  /** Server (and Drive) save: HTTP OK and data.ok. */
  | { kind: 'saved'; drive: boolean }
  /** Only the text-only retry reached the server; pictures, HMI plates and the cover image stayed here. */
  | { kind: 'saved-text-only' }
  /** Saved in this browser, but the server did not keep it (HTTP error, data.ok false, network error). */
  | { kind: 'browser-only'; reason: string; status?: number; code?: string }
  /** The server hold is on: saved in this browser only. */
  | { kind: 'held' }
  /** The session ended; the builder is already on its way to the sign-in page. */
  | { kind: 'needs-sign-in' }
  /** Refused before anything was saved, or the 15 s backstop ran out. */
  | { kind: 'failed'; reason: SaveFailReason }
  /** No open builder answered. */
  | { kind: 'none' };

export const MISSING_ON_SERVER_MESSAGE =
  'This manual no longer exists on the server. Your latest work is saved in this browser. Export a working copy to keep it on your computer.';

export const FAILED_MESSAGES: Record<SaveFailReason, string> = {
  'no-context': "The manual isn't loaded yet. Reload and try again.",
  busy: 'A save is already running. Wait for it to finish.',
  'missing-on-server': MISSING_ON_SERVER_MESSAGE,
  timeout: 'Saving took too long. Your work is kept in this browser. Try again.',
  error: 'The save stopped with an error. Your work is kept in this browser. Try again.',
  'read-only': 'This revision is superseded and opens read-only. Nothing on this page saves.',
};

export const NOT_READY_MESSAGE = "The manual isn't ready yet. Try again.";

export const IMAGES_ONLY_HERE =
  'All pictures, HMI plates and the cover image are only in this browser. The manual shows them here, but not on the server or other computers until it saves in full.';
export const COPY_IMAGES_ONLY_HERE =
  'All pictures, HMI plates and the cover image are only in this browser. The copy shows them here, but not on the server or other computers until it saves in full. Copy anyway?';

/** Plain-words reason for any result that did not save in full to the server ('' when it did). */
export function saveResultReason(r: SaveResult): string {
  switch (r.kind) {
    case 'saved':
    case 'needs-sign-in':
      return '';
    case 'saved-text-only':
      return IMAGES_ONLY_HERE;
    case 'browser-only':
      return 'Saved in this browser only. ' + r.reason;
    case 'held':
      return HELD_SAVE_MESSAGE;
    case 'failed':
      return FAILED_MESSAGES[r.reason];
    case 'none':
      return NOT_READY_MESSAGE;
  }
}

/** The server saved the manual (text, and images unless text-only): the unsaved-changes flag can clear. */
export function clearsDirty(r: SaveResult): boolean {
  return r.kind === 'saved' || r.kind === 'saved-text-only';
}

/** What a reply to POST /api/drafts means. `textOnly`: this was the retry without images. */
export function resultFromServerReply(reply: {
  ok: boolean;
  status: number;
  data: { ok?: boolean; error?: string; source?: string; code?: string };
  textOnly?: boolean;
}): SaveResult {
  if (reply.ok && reply.data.ok) {
    if (reply.textOnly) return { kind: 'saved-text-only' };
    return { kind: 'saved', drive: reply.data.source === 'drive' || reply.data.source === 'both' };
  }
  const reason =
    (typeof reply.data.error === 'string' && reply.data.error) ||
    (reply.status ? 'Server said ' + reply.status + '.' : 'The server did not keep this book.');
  const code = typeof reply.data.code === 'string' && reply.data.code ? reply.data.code : undefined;
  // The HTTP status and the server's code say why, so the error card can give the real cause.
  return { kind: 'browser-only', reason, ...(reply.status ? { status: reply.status } : {}), ...(code ? { code } : {}) };
}

/** A builder may still report a plain boolean (older wiring); anything else is taken as a result. */
export function toSaveResult(v: SaveResult | boolean | undefined | null): SaveResult {
  if (v === true) return { kind: 'saved', drive: false };
  if (!v) return { kind: 'failed', reason: 'busy' };
  return v;
}

export type SaveCommandDeps = {
  hasContext: () => boolean;
  /** The manual is gone from the server (missingDoc). */
  isMissing: () => boolean;
  /** AutoSave is paused for the server (serverHold). */
  isHeld: () => boolean;
  /** Keep the work in this browser now, even with AutoSave off. */
  persistLocal: (force: boolean) => void;
  /** POST the manual to the server. */
  post: () => Promise<SaveResult>;
  /** Held: remember that this book owes the server a save, run once the hold clears. */
  markPending?: () => void;
  /** The book opened read-only (a superseded revision): nothing saves, and nothing is kept here. */
  isReadOnly?: () => boolean;
};

/**
 * The checks every save path goes through before the server is asked: no manual, missing on the
 * server (keep the work here first, so the message is true) and the server hold.
 */
export async function runSaveCommand(deps: SaveCommandDeps): Promise<SaveResult> {
  if (!deps.hasContext()) return { kind: 'failed', reason: 'no-context' };
  if (deps.isReadOnly?.()) return { kind: 'failed', reason: 'read-only' };
  if (deps.isMissing()) {
    deps.persistLocal(true);
    return { kind: 'failed', reason: 'missing-on-server' };
  }
  if (deps.isHeld()) {
    deps.persistLocal(true);
    deps.markPending?.();
    return { kind: 'held' };
  }
  const result = await deps.post();
  // Another save was running: keep this one's work in this browser (even with AutoSave off).
  if (result.kind === 'failed' && result.reason === 'busy') deps.persistLocal(true);
  return result;
}

/**
 * A server save still owed for a book (a held save, or the save left at sign-in), one localStorage
 * key per book: another book held in the same tab, or a closed tab, does not lose it. The builder
 * runs it once the book loads without a hold; the page keeps its unsaved flag while it is there.
 * The value is when it was marked (ms), and who was signed in: `{"at":ms,"by":tag}`, the tag being a
 * hash of the email (a bare ms value, as written before, belongs to whoever opens the book). Only a
 * server save of that book that took its copy at or after the mark clears it: one by the same person
 * (or for an unowned mark), or one that carried the held work (see clearOwedServerSave).
 */
export const OWED_SERVER_SAVE_PREFIX = 'mci_om_owed_server_save_';
/** The one per-tab value used before (sessionStorage). Still read, so a save owed across an update is kept. */
export const LEGACY_PENDING_SERVER_SAVE_KEY = 'mci_om_pending_server_save';

/** Change # or Issue revision while this browser still owes the server a save of the book. */
export const OWED_SAVE_WAITING_MESSAGE =
  'This book has a save waiting for the server. Open it and click Save Draft so it saves first.';

/**
 * The same, when the book is open here and its save just landed but a mark is still there (one made
 * while that save was running, or before the signed-in person was known): one more Save Draft here
 * clears it, so that is all it asks.
 */
export const OWED_SAVE_OPEN_HERE_MESSAGE =
  'This book still has a save waiting for the server. Click Save Draft, then try again.';

type OwedStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function owedServerSaveKey(documentNumber: string): string {
  return OWED_SERVER_SAVE_PREFIX + documentNumber.trim();
}

const ownerOf = (email: string | undefined) => (email || '').trim().toLowerCase();

/**
 * The mark keeps a hash of the email, not the email itself, so the address does not sit in plain
 * text in this browser after sign-out. Same email, same value, so the owner check still works.
 */
export function owedOwnerTag(email: string | undefined): string {
  const s = ownerOf(email);
  if (!s) return '';
  // cyrb53: a small stable 53-bit string hash (not a secret; it only keeps the address out of view).
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 'h:' + (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** The mark's owner is this person (a mark written with the plain email before is still theirs). */
function ownedBy(by: string, owner: string | undefined): boolean {
  return by === owedOwnerTag(owner) || by === ownerOf(owner);
}

/** The stored mark: when (ms, NaN if unreadable) and whose (owner tag; '' = anyone's). */
export function readOwedMark(raw: string): { at: number; by: string } {
  if (raw.trim().startsWith('{')) {
    try {
      const v = JSON.parse(raw) as { at?: unknown; by?: unknown };
      return { at: Number(v.at), by: typeof v.by === 'string' ? v.by.trim().toLowerCase() : '' };
    } catch {
      return { at: NaN, by: '' };
    }
  }
  return { at: Number(raw), by: '' };
}

export function markOwedServerSave(
  documentNumber: string,
  store: OwedStore,
  now: number = Date.now(),
  owner?: string
): void {
  if (!documentNumber.trim()) return;
  const by = owedOwnerTag(owner);
  store.setItem(owedServerSaveKey(documentNumber), by ? JSON.stringify({ at: now, by }) : String(now));
}

/**
 * This book owes the server a save (its own key, or the old per-tab value naming it). With `owner`
 * given, a mark made by someone else signed in on this browser does not count.
 */
export function hasOwedServerSave(
  documentNumber: string,
  read: (key: string) => string | null,
  readLegacy?: (key: string) => string | null,
  owner?: string
): boolean {
  const doc = documentNumber.trim();
  if (!doc) return false;
  const raw = read(owedServerSaveKey(doc));
  if (raw !== null) {
    if (owner === undefined) return true;
    const { by } = readOwedMark(raw);
    return !by || ownedBy(by, owner);
  }
  return !!readLegacy && readLegacy(LEGACY_PENDING_SERVER_SAVE_KEY) === doc;
}

/**
 * A server save of this book landed; `copiedAt` is when it took its copy of the book. A save owed
 * from a mark made after that (a hold that came on mid-save) stays owed. Another person's mark
 * (when `owner` is given) stays too, unless the landed save carried their held work: `carried` is
 * the exact mark that was there when the open copy was loaded from this browser's copy (which holds
 * that work), so the landed save sent it. A mark that changed since, or a book loaded from the
 * server copy instead, is left for its owner.
 */
export function clearOwedServerSave(
  documentNumber: string,
  store: OwedStore,
  copiedAt: number,
  owner?: string,
  carried?: string | null
): void {
  const key = owedServerSaveKey(documentNumber);
  const raw = store.getItem(key);
  if (raw === null) return;
  const { at: markedAt, by } = readOwedMark(raw);
  if (owner !== undefined && by && !ownedBy(by, owner) && raw !== carried) return;
  if (Number.isFinite(markedAt) && markedAt > copiedAt) return;
  store.removeItem(key);
}

/**
 * This tab just kept its copy of the book in this browser, over the copy that was there. Another
 * person's owed mark whose held work this screen does not carry is dropped: that work was in the
 * copy just written over, so nobody can send it any more, and Change # / Issue revision would wait
 * for it forever (PR #79 r7 T19C). The signed-in person's own mark, an unowned (older) mark, and a
 * mark this screen carries are kept; nothing is dropped while who is signed in is not known yet.
 */
export function dropOverwrittenOwedMark(
  documentNumber: string,
  store: OwedStore,
  owner: string | undefined,
  carried: string | null | undefined
): boolean {
  if (!ownerOf(owner)) return false;
  const key = owedServerSaveKey(documentNumber);
  const raw = store.getItem(key);
  if (raw === null || raw === carried) return false;
  const { by } = readOwedMark(raw);
  if (!by || ownedBy(by, owner)) return false;
  store.removeItem(key);
  return true;
}

/**
 * Which owed mark this browser's copy of the book holds the work of: written with each copy a
 * builder keeps here, `{"raw": the mark, "savedAt": that copy's savedAt}`. A copy written any other
 * way (the dashboard putting the server copy here, a builder that loaded the server copy) does not
 * match it, so it does not count as carrying anyone's held work.
 */
export const OWED_CARRIED_PREFIX = 'mci_om_owed_carried_';

export function recordOwedCarried(
  documentNumber: string,
  store: OwedStore,
  raw: string | null | undefined,
  savedAt: string
): void {
  const key = OWED_CARRIED_PREFIX + documentNumber.trim();
  if (!raw) store.removeItem(key);
  else store.setItem(key, JSON.stringify({ raw, savedAt }));
}

/**
 * At load, from this browser's copy (savedAt as stored): the book's current owed mark when that copy
 * holds its work, else null.
 */
export function owedCarriedByLocalCopy(
  documentNumber: string,
  read: (key: string) => string | null,
  localSavedAt: unknown
): string | null {
  const doc = documentNumber.trim();
  const mark = read(owedServerSaveKey(doc));
  const rec = read(OWED_CARRIED_PREFIX + doc);
  if (mark === null || !rec || typeof localSavedAt !== 'string' || !localSavedAt) return null;
  try {
    const v = JSON.parse(rec) as { raw?: unknown; savedAt?: unknown };
    return v.raw === mark && v.savedAt === localSavedAt ? mark : null;
  } catch {
    return null;
  }
}

/**
 * Unsaved-changes flag by edit revision: a save clears it only when no edit came after that save
 * took its copy of the book. An edit typed while a save is running keeps the flag.
 */
export function createEditRevision() {
  let rev = 0;
  let savedFrom = -1;
  return {
    edit: () => {
      rev += 1;
    },
    saveStarted: () => {
      savedFrom = rev;
    },
    clears: (r: SaveResult) => clearsDirty(r) && savedFrom === rev,
  };
}

/** Sent on window when the save command takes its copy of the book (before the server is asked). */
export const OM_SAVE_START_EVENT = 'mci-om-save-start';

/** Save & Close: close only on 'saved', or on 'saved-text-only' after "Close anyway". */
export type CloseAction =
  | { kind: 'close' }
  | { kind: 'ask'; question: string }
  | { kind: 'stay'; message: string; failed: boolean }
  | { kind: 'nothing' };
export function closeActionFor(r: SaveResult): CloseAction {
  if (r.kind === 'saved') return { kind: 'close' };
  if (r.kind === 'saved-text-only') return { kind: 'ask', question: IMAGES_ONLY_HERE + ' Close anyway?' };
  if (r.kind === 'needs-sign-in') return { kind: 'nothing' };
  if (r.kind === 'failed') return { kind: 'stay', message: 'Save failed \u00b7 Retry. ' + saveResultReason(r), failed: true };
  return { kind: 'stay', message: saveResultReason(r), failed: false };
}

/** The Leave dialog's Save: go on 'saved' (or when nothing is open), otherwise stay and say why. */
export type LeaveAction =
  | { kind: 'leave' }
  | { kind: 'nothing' }
  | { kind: 'stay'; message: string; offerExport: boolean };
export function leaveActionFor(r: SaveResult): LeaveAction {
  if (r.kind === 'saved' || r.kind === 'none') return { kind: 'leave' };
  if (r.kind === 'needs-sign-in') return { kind: 'nothing' };
  const missing = r.kind === 'failed' && r.reason === 'missing-on-server';
  return { kind: 'stay', message: saveResultReason(r) + ' Leave anyway?', offerExport: missing };
}

/** Copy to new number: copy on 'saved'; ask on 'saved-text-only'; anything else stops with its reason. */
export type CopyAction = { kind: 'copy' } | { kind: 'ask'; question: string } | { kind: 'stop'; message: string };
export function copyActionFor(r: SaveResult): CopyAction {
  if (r.kind === 'saved') return { kind: 'copy' };
  // A read-only revision cannot change on this page, so the stored book is the one on screen.
  if (r.kind === 'failed' && r.reason === 'read-only') return { kind: 'copy' };
  if (r.kind === 'saved-text-only') return { kind: 'ask', question: COPY_IMAGES_ONLY_HERE };
  const why = r.kind === 'needs-sign-in' ? 'Sign in again, then try again.' : saveResultReason(r);
  return { kind: 'stop', message: 'This book did not save. No copy was made. ' + why };
}

/**
 * Sent on window when the Leave dialog's Don't save is chosen: the builder drops this book's copy in
 * this browser and any AutoSave still pending, so the changes are really discarded.
 */
/** The newer-copy notice shows (detail: true) or clears (false); the page hides the Unsaved strip meanwhile. */
export const OM_NEWER_COPY_EVENT = 'mci-om-newer-copy';
export const OM_DISCARD_LOCAL_EVENT = 'mci-om-discard-local';

/** Sent on window after every save the command runs, so the page can clear its unsaved-changes flag. */
export const OM_SAVE_RESULT_EVENT = 'mci-om-save-result';

/**
 * A write outside the save command (the same-number field change through /api/drafts/rename) moved
 * the stored row's version: the open page adopts it, so its next save is not refused as stale.
 */
export const OM_SERVER_VERSION_EVENT = 'mci-om-server-version';
export type ServerVersionDetail = { documentNumber: string; version: string; updatedAt: string };

let versionWrites = 0;

/**
 * Such a write is running: saves wait for it (the save-now and Save Draft requests treat it as a save
 * in flight), so none is sent on the version it is about to replace. Call the returned function once.
 */
export function beginVersionWrite(): () => void {
  versionWrites += 1;
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    versionWrites -= 1;
  };
}

export function versionWriteRunning(): boolean {
  return versionWrites > 0;
}

export function announceServerVersion(detail: ServerVersionDetail) {
  if (typeof window === 'undefined' || !detail.version) return;
  window.dispatchEvent(new CustomEvent<ServerVersionDetail>(OM_SERVER_VERSION_EVENT, { detail }));
}
