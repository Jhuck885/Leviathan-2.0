import type { DocumentRegisterEntry } from '@/domain/types';
import { isEngineeringOmm, isPcnDoc } from '@/domain/config/taxonomies';
import { DEFAULT_WET_TEMPLATE_ID, NEW_BOOK_WET_TEMPLATE_ID, isRoTemplateId } from './om-wet-templates';
import { seedRoTemplateDraft } from './om-ro-template';
import { DEFAULT_PS_TEMPLATE_ID, normalizePsTemplateId } from './om-ps-templates';
import { DEFAULT_CP_TEMPLATE_ID, normalizeCpTemplateId } from './om-cp-templates';
import { isUserTemplateId } from './om-user-templates';
import { defaultWspTemplateId } from './om-wsp-templates';
import { isWspDocType } from './om-template-wsp';
import { launchContext } from './om-open-context';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export const LAUNCH_STORAGE_FULL_MESSAGE =
  'The O&M Builder did not open. This browser has no room left to store the details of the book for this site. ' +
  'Books saved on the server are not affected. Save any book that is open in another tab, then clear this ' +
  "site's stored data in the browser settings (you will need to sign in again), or use another browser, and try again.";

function sameJson(a: unknown, b: unknown): boolean {
  return a !== undefined && b !== undefined && JSON.stringify(a) === JSON.stringify(b);
}

function parsed(store: Store, key: string): Record<string, unknown> | null {
  try {
    const raw = store.getItem(key);
    const v = raw ? JSON.parse(raw) : null;
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * Removes the builder's side copies (mci_om_fields_, mci_om_customs_) of a book whose full local
 * copy (mci_om_draft_) was written in the same save and holds exactly the same content, so reading
 * the book gives the same result without them. Master templates (UNNUMBERED-) are left alone.
 * Returns how many keys were removed.
 */
export function removeDuplicateSideCopies(store: Store & { length: number; key(i: number): string | null }): number {
  const keys: string[] = [];
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (k) keys.push(k);
  }
  let removed = 0;
  for (const key of keys) {
    const m = /^mci_om_(fields|customs)_(.+)$/.exec(key);
    if (!m || /^UNNUMBERED-/i.test(m[2])) continue;
    const draft = parsed(store, 'mci_om_draft_' + m[2]);
    if (!draft) continue;
    let duplicate = false;
    if (m[1] === 'customs') {
      const customs = parsed(store, key);
      duplicate = !!customs && sameJson(customs, draft.customSections);
    } else {
      const pack = parsed(store, key);
      duplicate =
        !!pack &&
        typeof pack.savedAt === 'string' &&
        pack.savedAt === draft.savedAt &&
        (['fields', 'cover', 'revisionRows', 'sectionOverrides', 'ctx'] as const).every((f) => sameJson(pack[f], draft[f]));
    }
    if (!duplicate) continue;
    try {
      store.removeItem(key);
      removed++;
    } catch {
      
    }
  }
  return removed;
}

/**
 * Stores the launcher's context for documentNumber (marked as launched here) so the builder starts
 * that book. Returns false when this browser would not store it; the caller must then not open the
 * builder, which would otherwise start from whatever context was stored before.
 *
 * When storage is full, room is made without losing anything: first the previous context (the
 * last book's details, replaced here anyway), then the builder's side copies that duplicate a full
 * local copy exactly. If that is still not enough the previous context is put back.
 */
export function writeLaunchContext(
  documentNumber: string,
  ctx: Record<string, unknown>,
  store: Store & Partial<Pick<Storage, 'length' | 'key'>>
): boolean {
  // launchContext marks the context (the single source of the launch mark) and records that the
  // number is not yet on the server. That record is held back and written only once the context
  // itself is stored, so a launch this browser refuses leaves it as it was.
  const held: Array<[string, string]> = [];
  const marked = launchContext(documentNumber, ctx, {
    getItem: (k) => store.getItem(k),
    setItem: (k, v) => {
      held.push([k, v]);
    },
    removeItem: () => {},
  });
  const json = JSON.stringify(marked);
  const put = (value: string): boolean => {
    try {
      store.setItem('mci_om_context', value);
      return true;
    } catch {
      return false;
    }
  };
  if (!put(json)) {
    let previous: string | null = null;
    try {
      previous = store.getItem('mci_om_context');
      store.removeItem('mci_om_context');
    } catch {
      previous = null;
    }
    let ok = put(json);
    if (!ok && typeof store.key === 'function' && typeof store.length === 'number') {
      if (removeDuplicateSideCopies(store as Store & { length: number; key(i: number): string | null }) > 0) ok = put(json);
    }
    if (!ok) {
      if (previous !== null) put(previous);
      return false;
    }
  }
  for (const [k, v] of held) {
    try {
      store.setItem(k, v);
    } catch {
      
    }
  }
  return true;
}

/** Whether the register row gets the O&M button (a Current O&M, Engineering O&M, PCN or WSP row). */
export function registerRowOpensOm(entry: Pick<DocumentRegisterEntry, 'category' | 'docType' | 'status'>): boolean {
  const opens =
    isWspDocType(entry.docType) ||
    isEngineeringOmm(entry.category, entry.docType) ||
    isPcnDoc(entry.category, entry.docType) ||
    entry.category === 'om';
  return opens && entry.status === 'Current';
}

/** What the server holds for a register row's number before its O&M button opens the builder. */
export type SavedBook =
  | { status: 'new' }
  | { status: 'exists'; ctx: Record<string, unknown> }
  | { status: 'unknown' };

/** Looks up the book saved under documentNumber: 'new' on 404, 'unknown' when the server gives no answer. */
export async function fetchSavedBook(
  documentNumber: string,
  fetchFn: typeof fetch = fetch,
  timeoutMs = 8000
): Promise<SavedBook> {
  const ctrl = typeof AbortController === 'undefined' ? null : new AbortController();
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    const res = await fetchFn('/api/drafts/' + encodeURIComponent(documentNumber), ctrl ? { signal: ctrl.signal } : undefined);
    if (res.status === 404) return { status: 'new' };
    if (!res.ok) return { status: 'unknown' };
    const data = (await res.json()) as { draft?: { ctx?: unknown } | null };
    if (!data?.draft) return { status: 'new' };
    const ctx = data.draft.ctx && typeof data.draft.ctx === 'object' ? (data.draft.ctx as Record<string, unknown>) : {};
    return { status: 'exists', ctx };
  } catch {
    return { status: 'unknown' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const TEMPLATE_KEYS = ['wetTemplateId', 'psTemplateId', 'wspTemplateId'] as const;

/**
 * The context a register row's O&M button opens the builder with. A new book starts on its
 * system's new-book template (the WET RO Template for TRT); one the server gave no answer for
 * starts on the system default (plh-goby for TRT). A book already saved under the number keeps
 * the template in its saved context.
 */
export function registerOmContext(entry: DocumentRegisterEntry, saved: SavedBook = { status: 'new' }): Record<string, string> {
  const ctx = registerOmBaseContext(entry, saved.status === 'new');
  if (saved.status !== 'exists') return ctx;
  for (const key of TEMPLATE_KEYS) {
    delete ctx[key];
    const v = saved.ctx[key];
    if (typeof v === 'string' && v) ctx[key] = v;
  }
  return ctx;
}

function registerOmBaseContext(entry: DocumentRegisterEntry, isNew: boolean): Record<string, string> {
  const wspRow = isWspDocType(entry.docType);
  const engOmmRow = isEngineeringOmm(entry.category, entry.docType);
  const ctx: Record<string, string> = {
    documentNumber: entry.documentNumber,
    projectType: entry.projectType,
    projectNumber: entry.projectNumber,
    client: entry.client,
    description: entry.description,
    docType: entry.docType,
    docTypeName: entry.docTypeName,
    revision: entry.revision,
    revisionLabel: entry.revisionLabel,
  };
  if (!wspRow && !engOmmRow && entry.projectType === 'PS') ctx.psTemplateId = DEFAULT_PS_TEMPLATE_ID;
  if (!wspRow && !engOmmRow && entry.projectType === 'TRT') ctx.wetTemplateId = isNew ? NEW_BOOK_WET_TEMPLATE_ID : DEFAULT_WET_TEMPLATE_ID;
  if (!wspRow && !engOmmRow && entry.projectType === 'CP') ctx.psTemplateId = DEFAULT_CP_TEMPLATE_ID;
  if (wspRow) ctx.wspTemplateId = defaultWspTemplateId(entry.projectType);
  if (engOmmRow) ctx.blankDocument = '1';
  return ctx;
}

/** Why the builder did not open: the new book could not be stored on the RO Template. */
export function seedFailedMessage(documentNumber: string, why?: string): string {
  return (
    `The O&M Builder did not open. The book for ${documentNumber} could not be stored on the RO Template` +
    (why ? ` (${why.replace(/\.$/, '')})` : '') +
    '. Nothing was saved. Try again.'
  );
}

/**
 * Stores a new book on the RO Template on the server. On failure nothing is kept: the browser copy
 * the seed wrote is removed, so the builder never opens a book the server does not have.
 * Never rejects.
 */
export async function storeRoTemplateBook(
  documentNumber: string,
  ctx: Record<string, unknown>,
  post: (draft: Record<string, unknown>) => Promise<{ ok: boolean; error?: string }>
): Promise<{ ok: boolean; error?: string }> {
  let posted: { ok: boolean; error?: string };
  try {
    posted = await post(await seedRoTemplateDraft(documentNumber, ctx));
  } catch {
    posted = { ok: false, error: 'The RO Template could not be loaded.' };
  }
  if (!posted.ok && typeof window !== 'undefined') {
    try {
      localStorage.removeItem('mci_om_draft_' + documentNumber);
    } catch {
      // No localStorage: the seed kept no browser copy either.
    }
  }
  return posted;
}

/**
 * A number with no book yet that opens on the RO Template is stored as an RO Template book first,
 * as the generator's O&M button does. Saved books, and numbers the server gave no answer for, are
 * never seeded. When the seed fails (`ok` false) the caller must not open the builder.
 */
export async function seedRegisterLaunch(
  documentNumber: string,
  ctx: Record<string, string>,
  saved: SavedBook,
  post: (draft: Record<string, unknown>) => Promise<{ ok: boolean; error?: string }>
): Promise<{ seeded: boolean; ok: boolean; error?: string }> {
  if (saved.status !== 'new' || ctx.projectType !== 'TRT' || !isRoTemplateId(ctx.wetTemplateId)) return { seeded: false, ok: true };
  const posted = await storeRoTemplateBook(documentNumber, ctx, post);
  return { seeded: true, ...posted };
}

/**
 * Whether Register & Open stores the new number's Current row and its book in one request
 * (POST /api/drafts/open-new): every official template the generator does not already store a
 * book for after registering. User templates, Blank and the RO Template keep registering first and
 * then storing their seeded book, as before.
 */
export function storesBookWithRow(s: {
  projectType: string | null;
  category: string | null;
  docType: string;
  wetTemplateId: string;
  psTemplateId: string;
  wspTemplateId: string;
}): boolean {
  if (isEngineeringOmm(s.category, s.docType)) return false;
  if (!isWspDocType(s.docType) && !isPcnDoc(s.category, s.docType) && s.category !== 'om') return false;
  if (isWspDocType(s.docType)) return !isUserTemplateId(s.wspTemplateId);
  if (s.projectType === 'TRT') {
    return !isUserTemplateId(s.wetTemplateId) && s.wetTemplateId !== 'blank' && !isRoTemplateId(s.wetTemplateId);
  }
  if (s.projectType === 'PS') return !isUserTemplateId(s.psTemplateId) && normalizePsTemplateId(s.psTemplateId) !== 'blank';
  if (s.projectType === 'CP') return !isUserTemplateId(s.psTemplateId) && normalizeCpTemplateId(s.psTemplateId) !== 'blank';
  return true;
}

/**
 * The book an official template opens as: only its number and launch details, with nothing typed,
 * so the builder starts it exactly as it starts a number with no book.
 */
export function templateBookPayload(documentNumber: string, ctx: Record<string, unknown>): Record<string, unknown> {
  return {
    documentNumber,
    ctx,
    fields: {},
    customSections: {},
    mediaMap: {},
    cover: {},
    revisionRows: [],
    status: 'draft',
    savedAt: new Date().toISOString(),
  };
}

/** Adds the number's Current row and stores its template book together; neither is kept without the other. */
export async function storeBookWithRow(
  documentNumber: string,
  ctx: Record<string, unknown>
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch('/api/drafts/open-new', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(templateBookPayload(documentNumber, ctx)),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) return { ok: true };
    return { ok: false, error: data.error || 'The number was not registered.' };
  } catch {
    return { ok: false, error: 'The server did not answer. The number was not registered.' };
  }
}
