/**
 * The builder keeps a copy of each book it opens in this browser (localStorage). Without a cap
 * those copies pile up until the browser refuses to store more, and then opening a book, saving a
 * template or keeping the open book's own copy fails. This keeps the open book plus the few most
 * recently used ones and drops older copies, but only copies the server already holds as they are:
 * a book is reopened from the server copy after its local copy is dropped.
 *
 * Never dropped: the open book; the KEEP_RECENT most recent other books; a book with a save still
 * owed to the server (held, or left at sign-in); a Blank document not saved yet; a copy that differs
 * from the last copy the server confirmed (an unsaved local edit, or pictures kept only here); and
 * the protected masters.
 */

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> & {
  readonly length: number;
  key(index: number): string | null;
};

/** How many books besides the open one keep their local copy. */
export const KEEP_RECENT = 5;

/** Masters whose local keys are never dropped. */
const PROTECTED_EXACT = ['UNNUMBERED-cnztfb3wvftg6ete7ccg'];
const PROTECTED_PREFIX = ['UNNUMBERED-2vdxj3qspqwlnh8dmgpe'];

export function isProtectedBook(doc: string): boolean {
  const d = doc.trim();
  return PROTECTED_EXACT.includes(d) || PROTECTED_PREFIX.some((p) => d.startsWith(p));
}

/** The per-book copies dropped together (the server-known record is kept: it is tiny and still true). */
/** The stored version (server updatedAt) this browser's copy of a book was based on. */
export const BASE_VERSION_PREFIX = 'mci_om_base_';

const COPY_PREFIXES = [
  BASE_VERSION_PREFIX,
  'mci_om_draft_',
  'mci_om_fields_',
  'mci_om_customs_',
  'mci_om_media_',
  'mci_om_coverimg_',
  'mci_om_owed_carried_',
];

/** The fingerprint of the copy the server last confirmed holding in full. */
export const SYNCED_PREFIX = 'mci_om_synced_';
const OWED_PREFIX = 'mci_om_owed_server_save_';
const LEGACY_PENDING_KEY = 'mci_om_pending_server_save';
/** Set by File > Blank document until that blank is saved (see om-start-blank). */
export const BLANK_UNSAVED_PREFIX = 'mci_om_blank_unsaved_';

function readJson(store: Pick<Storage, 'getItem'>, key: string): Record<string, unknown> | null {
  try {
    const raw = store.getItem(key);
    const v = raw ? JSON.parse(raw) : null;
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** JSON with object keys sorted, so the same content always gives the same text. */
function stable(v: unknown): string {
  if (v === undefined) return 'null';
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
  const o = v as Record<string, unknown>;
  return (
    '{' +
    Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => JSON.stringify(k) + ':' + stable(o[k]))
      .join(',') +
    '}'
  );
}

function hash(s: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36) + ':' + s.length;
}

function textCover(cover: unknown): Record<string, unknown> {
  const c = cover && typeof cover === 'object' ? { ...(cover as Record<string, unknown>) } : {};
  delete c.systemImageDataUrl;
  return c;
}

const BOOK_PARTS = ['fields', 'customSections', 'revisionRows', 'sectionOverrides'] as const;

/**
 * Fingerprint of everything this browser holds for the book (full copy, side copies, picture
 * mirror, cover image), or null when the side copies disagree with the full copy (a newer side
 * copy: the book must not be dropped on the full copy's word).
 */
export function localCopyFingerprint(store: Pick<Storage, 'getItem'>, doc: string): string | null {
  const draft = readJson(store, 'mci_om_draft_' + doc);
  if (!draft) return null;
  const pack = readJson(store, 'mci_om_fields_' + doc);
  if (pack) {
    for (const f of ['fields', 'revisionRows', 'sectionOverrides'] as const) {
      if (pack[f] !== undefined && stable(pack[f]) !== stable(draft[f])) return null;
    }
    if (pack.cover !== undefined && stable(textCover(pack.cover)) !== stable(textCover(draft.cover))) return null;
  }
  const customs = readJson(store, 'mci_om_customs_' + doc);
  if (customs && stable(customs) !== stable(draft.customSections || {})) return null;
  let coverImg = '';
  let mirror: unknown = null;
  try {
    coverImg = store.getItem('mci_om_coverimg_' + doc) || '';
    const raw = store.getItem('mci_om_media_' + doc);
    mirror = raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
  const parts: Record<string, unknown> = { cover: textCover(draft.cover), coverImg, mirror, mediaMap: draft.mediaMap || {} };
  BOOK_PARTS.forEach((p) => {
    parts[p] = draft[p];
  });
  return hash(stable(parts));
}

/**
 * The server confirmed a full save (text and every picture) of the copy whose fingerprint was
 * `sentFingerprint` when the save took it. Recorded only while the copy here is still that one, so a
 * copy edited during the save is not taken as confirmed.
 */
export function markCopyConfirmed(store: Pick<Storage, 'getItem' | 'setItem'>, doc: string, sentFingerprint: string | null): void {
  if (!sentFingerprint) return;
  try {
    if (localCopyFingerprint(store, doc) === sentFingerprint) store.setItem(SYNCED_PREFIX + doc, sentFingerprint);
  } catch {
    // Not recorded: the copy is simply kept.
  }
}

function localSavedAt(store: Pick<Storage, 'getItem'>, doc: string): number {
  const a = Date.parse(String(readJson(store, 'mci_om_draft_' + doc)?.savedAt || '')) || 0;
  const b = Date.parse(String(readJson(store, 'mci_om_fields_' + doc)?.savedAt || '')) || 0;
  return Math.max(a, b);
}

function contextDoc(store: Pick<Storage, 'getItem'>): string {
  const ctx = readJson(store, 'mci_om_context');
  return String(ctx?.documentNumber || ctx?.num || '').trim();
}

export type PruneOptions = {
  /** The book open in this tab (default: the stored context's book). */
  openDoc?: string;
  keep?: number;
  /** sessionStorage reader for the old per-tab owed save. */
  readLegacy?: (key: string) => string | null;
};

/** Why a book's local copy stays ('' = it may be dropped). */
export function keepReason(store: Store, doc: string, opts: PruneOptions = {}): string {
  if (isProtectedBook(doc)) return 'protected';
  if (store.getItem(OWED_PREFIX + doc) !== null) return 'owed';
  try {
    if (opts.readLegacy && opts.readLegacy(LEGACY_PENDING_KEY) === doc) return 'owed';
  } catch {
    return 'owed';
  }
  if (store.getItem(BLANK_UNSAVED_PREFIX + doc) !== null) return 'blank-unsaved';
  const synced = store.getItem(SYNCED_PREFIX + doc);
  if (!synced) return 'not-confirmed';
  if (localCopyFingerprint(store, doc) !== synced) return 'newer-here';
  return '';
}

/** Books that have a full or side copy in this browser. */
export function localBooks(store: Store): string[] {
  const docs = new Set<string>();
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i) || '';
    const m = /^mci_om_(draft|fields)_(.+)$/.exec(k);
    if (m) docs.add(m[2]);
  }
  return [...docs];
}

/**
 * Drops the local copies of books beyond the open one and the `keep` most recent, where the copy
 * is exactly what the server last confirmed. Returns the books dropped.
 */
export function pruneLocalBookCopies(store: Store, opts: PruneOptions = {}): string[] {
  const keep = opts.keep ?? KEEP_RECENT;
  const open = (opts.openDoc ?? contextDoc(store)).trim();
  const pending = (store.getItem('mci_om_load_from_server') || '').trim();
  const others = localBooks(store)
    .filter((d) => d !== open && d !== pending)
    .sort((a, b) => localSavedAt(store, b) - localSavedAt(store, a));
  const dropped: string[] = [];
  for (const doc of others.slice(keep)) {
    if (keepReason(store, doc, opts)) continue;
    for (const prefix of COPY_PREFIXES) {
      try {
        store.removeItem(prefix + doc);
      } catch {
        // removing never fails in practice; the copy is kept
      }
    }
    store.removeItem(SYNCED_PREFIX + doc);
    dropped.push(doc);
  }
  return dropped;
}

/**
 * Same, for books whose copy this browser never saw confirmed (copies kept before this change):
 * each is compared with the server copy first, and recorded as confirmed only when it matches.
 * At most `maxChecks` books are asked about per run.
 */
export async function pruneLocalBookCopiesWithServer(
  store: Store,
  opts: PruneOptions & { fetchFn?: typeof fetch; maxChecks?: number } = {}
): Promise<string[]> {
  const keep = opts.keep ?? KEEP_RECENT;
  const open = (opts.openDoc ?? contextDoc(store)).trim();
  const fetchFn = opts.fetchFn ?? fetch;
  const candidates = localBooks(store)
    .filter((d) => d !== open)
    .sort((a, b) => localSavedAt(store, b) - localSavedAt(store, a))
    .slice(keep)
    .filter((d) => keepReason(store, d, opts) === 'not-confirmed')
    .slice(0, opts.maxChecks ?? 8);
  for (const doc of candidates) {
    try {
      const res = await fetchFn('/api/drafts/' + encodeURIComponent(doc));
      if (!res.ok) continue;
      const data = (await res.json()) as { draft?: Record<string, unknown> | null };
      const server = data?.draft;
      if (!server) continue;
      if (serverMatchesLocal(store, doc, server)) {
        const fp = localCopyFingerprint(store, doc);
        if (fp) store.setItem(SYNCED_PREFIX + doc, fp);
      }
    } catch {
      // No answer: the copy is kept.
    }
  }
  return pruneLocalBookCopies(store, opts);
}

/**
 * The server copy holds exactly what this browser does: same text parts, same pictures (the
 * mirror, when there is one, must equal the server's pictures) and the same cover image.
 */
export function serverMatchesLocal(store: Pick<Storage, 'getItem'>, doc: string, server: Record<string, unknown>): boolean {
  const draft = readJson(store, 'mci_om_draft_' + doc);
  if (!draft || localCopyFingerprint(store, doc) === null) return false;
  for (const p of BOOK_PARTS) {
    if (stable(draft[p] ?? null) !== stable(server[p] ?? null)) return false;
  }
  if (stable(textCover(draft.cover)) !== stable(textCover(server.cover))) return false;
  const serverMedia = server.mediaMap || {};
  if (stable(draft.mediaMap || {}) !== stable(serverMedia)) return false;
  const mirror = readJson(store, 'mci_om_media_' + doc);
  if (mirror && stable(mirror) !== stable(serverMedia)) return false;
  const coverImg = store.getItem('mci_om_coverimg_' + doc) || '';
  const serverImg = String((server.cover as Record<string, unknown> | undefined)?.systemImageDataUrl || '');
  if (coverImg && coverImg !== serverImg) return false;
  return true;
}

/** Runs `write`; when the browser refuses for lack of room, drops old confirmed copies and tries once more. */
export function writeWithRoom(store: Store, write: () => void, opts: PruneOptions = {}): boolean {
  try {
    write();
    return true;
  } catch {
    // full: make room below
  }
  if (pruneLocalBookCopies(store, opts).length === 0) return false;
  try {
    write();
    return true;
  } catch {
    return false;
  }
}

/** File > Blank document cleared this book in this browser only; the server keeps its copy until Save Draft. */
/**
 * The identity the book had when Blank Doc cleared it (om-book-identity identitySignature): the save
 * of that blank sends it as the explicit identity change, so the server accepts the switch to blank.
 */
export const BLANK_FROM_PREFIX = 'mci_om_blank_from_';

export function markBlankUnsaved(store: Pick<Storage, 'setItem'>, doc: string, fromIdentity?: string): void {
  store.setItem(BLANK_UNSAVED_PREFIX + doc.trim(), String(Date.now()));
  if (fromIdentity) store.setItem(BLANK_FROM_PREFIX + doc.trim(), fromIdentity);
}

export function isBlankUnsaved(read: (key: string) => string | null, doc: string): boolean {
  try {
    return !!doc.trim() && read(BLANK_UNSAVED_PREFIX + doc.trim()) !== null;
  } catch {
    return false;
  }
}

/** The identity Blank Doc changed `doc` from, while that blank is not saved yet ('' when none). */
export function blankFromIdentity(read: (key: string) => string | null, doc: string): string {
  try {
    if (!isBlankUnsaved(read, doc)) return '';
    return read(BLANK_FROM_PREFIX + doc.trim()) || '';
  } catch {
    return '';
  }
}

export function clearBlankUnsaved(store: Pick<Storage, 'removeItem'>, doc: string): void {
  try {
    store.removeItem(BLANK_UNSAVED_PREFIX + doc.trim());
    store.removeItem(BLANK_FROM_PREFIX + doc.trim());
  } catch {
    // nothing to clear
  }
}

/** Pictures (figures, HMI plates, and table cell images) that carry their image data. */
export function pictureCount(map: unknown): number {
  let n = 0;
  if (!map || typeof map !== 'object') return 0;
  Object.values(
    map as Record<
      string,
      {
        images?: { dataUrl?: string }[];
        hmiPlates?: { dataUrl?: string }[];
        tables?: { cellImages?: (string | null)[][] }[];
      }
    >
  ).forEach((m) => {
    (m?.images || []).forEach((i) => {
      if (i?.dataUrl) n++;
    });
    (m?.hmiPlates || []).forEach((p) => {
      if (p?.dataUrl) n++;
    });
    (m?.tables || []).forEach((t) => {
      (t.cellImages || []).forEach((row) => {
        (row || []).forEach((src) => {
          if (typeof src === 'string' && src.length) n++;
        });
      });
    });
  });
  return n;
}

/**
 * Drops everything this browser keeps for one book (full and side copies, pictures, cover image,
 * the version it was based on, its confirmed and blank-unsaved marks), so the next open loads the
 * server copy. Owed-save marks are the caller's (clearOwedServerSave).
 */
export function dropLocalBookCopy(store: Pick<Storage, 'removeItem'>, doc: string): void {
  for (const prefix of [...COPY_PREFIXES, SYNCED_PREFIX, BLANK_UNSAVED_PREFIX, BLANK_FROM_PREFIX]) {
    try {
      store.removeItem(prefix + doc);
    } catch {
      // removing never fails in practice
    }
  }
}

/** A local copy put aside because its template identity differs from the server copy's (see om-book-identity). */
export const HELD_COPY_PREFIX = 'mci_om_held_copy_';
const HELD_KEYS = ['mci_om_draft_', 'mci_om_fields_', 'mci_om_customs_', 'mci_om_media_', 'mci_om_coverimg_'];

/**
 * Puts this browser's copy of `doc` aside under HELD_COPY_PREFIX + doc: it is never applied, merged
 * or sent, and a save owed for it is no longer owed. The copy's keys are kept as they were.
 * The held record is written and read back before the live keys are dropped. On a quota (or verify)
 * failure the live keys stay, and the result is failed so the notice does not say the copy was kept.
 */
export type HeldCopyKind = 'kept' | 'failed';
export type SetAsideResult = { stored: HeldCopyKind; held: string } | false;

export function setAsideLocalCopy(store: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>, doc: string, heldAt = Date.now()): SetAsideResult {
  const d = doc.trim();
  if (!d) return false;
  const keys: Record<string, string> = {};
  for (const prefix of HELD_KEYS) {
    try {
      const raw = store.getItem(prefix + d);
      if (raw !== null) keys[prefix] = raw;
    } catch {
      // unreadable: nothing to keep for this key
    }
  }
  if (!Object.keys(keys).length) return false;
  const held = JSON.stringify({ documentNumber: d, heldAt: new Date(heldAt).toISOString(), keys });
  try {
    store.setItem(HELD_COPY_PREFIX + d, held);
  } catch {
    // The live keys stay. The honest notice can still offer these bytes for this visit.
    try {
      store.setItem(HELD_NOTICE_PREFIX + d, 'failed');
    } catch {
      // no room for the mark
    }
    return { stored: 'failed', held };
  }
  // Only drop the live keys after the held record is actually there and matches what we wrote.
  let kept = false;
  try {
    kept = store.getItem(HELD_COPY_PREFIX + d) === held;
  } catch {
    kept = false;
  }
  if (!kept) {
    try {
      store.removeItem(HELD_COPY_PREFIX + d);
    } catch {
      // could not clear a bad write
    }
    try {
      store.setItem(HELD_NOTICE_PREFIX + d, 'failed');
    } catch {
      // no room for the mark
    }
    return { stored: 'failed', held };
  }
  dropLocalBookCopy(store, d);
  try {
    store.removeItem(OWED_PREFIX + d);
    store.setItem(HELD_NOTICE_PREFIX + d, 'kept');
  } catch {
    // nothing owed, or no room for the notice mark
  }
  return { stored: 'kept', held };
}

/** 'kept' or 'failed' until the person has the file (or has dismissed a failed notice with nothing to download). 'downloaded' after a successful download, 'restored' after Keep my version. */
const HELD_NOTICE_PREFIX = 'mci_om_held_notice_';

/** Whether the set-aside notice should show for `doc`. The mark is not used up by reading it. */
export function heldCopyNotice(read: ((key: string) => string | null) | Pick<Storage, 'getItem'>, doc: string): HeldCopyKind | null {
  try {
    const get = typeof read === 'function' ? read : (k: string) => read.getItem(k);
    const key = doc.trim();
    const mark = get(HELD_NOTICE_PREFIX + key);
    if (mark === 'downloaded' || mark === 'restored') return null;
    if (mark === 'failed') return 'failed';
    if (mark === 'kept' || get(HELD_COPY_PREFIX + key)) return 'kept';
    return null;
  } catch {
    return null;
  }
}

/**
 * After a successful download (they have the file), after Keep my version put the copy into the
 * editor ('restored'), or after dismissing a failed notice with nothing left to download.
 */
export function clearHeldCopyNotice(store: Pick<Storage, 'setItem'>, doc: string, mark: 'downloaded' | 'restored' = 'downloaded'): void {
  try {
    store.setItem(HELD_NOTICE_PREFIX + doc.trim(), mark);
  } catch {
    // no room for the mark: the next open may show the notice again
  }
}

/** The exact bytes of the copy put aside, if this browser still has them. */
export function readHeldCopyRaw(read: (key: string) => string | null, doc: string): string | null {
  try {
    return read(HELD_COPY_PREFIX + doc.trim());
  } catch {
    return null;
  }
}

/** The copy of `doc` put aside, if any (raw keys as they were). */
export function readHeldCopy(read: (key: string) => string | null, doc: string): { heldAt: string; keys: Record<string, string> } | null {
  try {
    const raw = readHeldCopyRaw(read, doc);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && parsed.keys ? parsed : null;
  } catch {
    return null;
  }
}

/** The file "Download copy" offers: the exact held bytes, never applied onto the book. */
export function heldCopyFile(heldBytes: string, documentNumber: string): { name: string; body: string; type: 'application/json' } {
  const safe = documentNumber.trim().replace(/[^\w.\-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 120);
  return { name: (safe || 'book') + '-browser-copy.json', body: heldBytes, type: 'application/json' };
}
