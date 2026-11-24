import type { MediaMap } from '@/lib/om-media';
import { mediaMapForDraftSave } from '@/lib/om-media';
import { saveLocalMediaMirror } from '@/lib/om-local-media';
import { mergeCoverRecords } from '@/lib/om-draft-merge';
import { writeWithRoom } from '@/lib/om-local-book-cache';

export const OM_AUTOSAVE_KEY = 'mci_carta_autosave';
export const OM_AUTOSAVE_EVENT = 'om-autosave-changed';

/** While a Master is open, autosave is forced off (PLAN §2b / spec §7.1). Preference is unchanged. */
let masterAutosaveLocked = false;

export function isMasterAutosaveLocked(): boolean {
  return masterAutosaveLocked;
}

/** Builder sets this when the open book is a Master; clears on leave. */
export function setMasterAutosaveLocked(locked: boolean): void {
  if (masterAutosaveLocked === locked) return;
  masterAutosaveLocked = locked;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OM_AUTOSAVE_EVENT, { detail: isOmAutosaveOn() }));
  }
}

/** While a read-only (superseded) revision is open nothing saves, so AutoSave shows off and disabled. */
let readOnlyRevision = false;

export const AUTOSAVE_READ_ONLY_TITLE = 'AutoSave is off for read-only revisions';

export function isOmReadOnlyRevision(): boolean {
  return readOnlyRevision;
}

/** Builder sets this while a superseded revision is open; clears on leave. Preference is unchanged. */
export function setOmReadOnlyRevision(on: boolean): void {
  if (readOnlyRevision === on) return;
  readOnlyRevision = on;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OM_AUTOSAVE_EVENT, { detail: isOmAutosaveOn() }));
  }
}

export type AutosavePayload = {
  documentNumber: string;
  ctx: Record<string, unknown>;
  fields: Record<string, string>;
  customSections: unknown;
  mediaMap: MediaMap;
  cover: unknown;
  revisionRows: unknown[];
  sectionOverrides: unknown;
  status: 'draft';
  savedAt: string;
};

export function isOmAutosaveOn(): boolean {
  if (masterAutosaveLocked || readOnlyRevision) return false;
  if (typeof window === 'undefined') return true;
  try {
    const raw = localStorage.getItem(OM_AUTOSAVE_KEY);
    if (raw === '0' || raw === 'off' || raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

export function setOmAutosaveOn(on: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(OM_AUTOSAVE_KEY, on ? '1' : '0');
  } catch {
    
  }
  window.dispatchEvent(new CustomEvent(OM_AUTOSAVE_EVENT, { detail: on }));
}

/** When the browser is full, older books' copies the server already holds make room for the open book. */
function writeKey(key: string, value: string, openDoc?: string): boolean {
  return writeWithRoom(localStorage, () => localStorage.setItem(key, value), { openDoc });
}

function readJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function customCount(raw: unknown): number {
  if (!raw || typeof raw !== 'object') return 0;
  return Object.values(raw as Record<string, unknown[]>).reduce(
    (n, list) => n + (Array.isArray(list) ? list.length : 0),
    0
  );
}

function fieldCount(raw: unknown): number {
  if (!raw || typeof raw !== 'object') return 0;
  return Object.values(raw as Record<string, unknown>).filter(
    (v) => typeof v === 'string' && v.trim().length > 0
  ).length;
}

function coverImageKey(doc: string): string {
  return 'mci_om_coverimg_' + doc;
}

function coverText(cover: unknown): Record<string, unknown> {
  const src = cover && typeof cover === 'object' ? (cover as Record<string, unknown>) : {};
  const next = { ...src };
  delete next.systemImageDataUrl;
  return next;
}

function coverImage(cover: unknown): string {
  if (!cover || typeof cover !== 'object') return '';
  const img = String((cover as { systemImageDataUrl?: string }).systemImageDataUrl || '');
  return img.length > 32 ? img : '';
}


export function applyLocalDraftSidecars<T extends { fields?: Record<string, string>; customSections?: unknown; cover?: unknown; revisionRows?: unknown; sectionOverrides?: unknown; ctx?: unknown; savedAt?: string }>(
  documentNumber: string,
  draft: T | null
): T | null {
  if (typeof window === 'undefined') return draft;
  const doc = String(documentNumber || '').trim();
  if (!doc) return draft;
  const customs = readJson('mci_om_customs_' + doc);
  const pack = readJson('mci_om_fields_' + doc) as {
    fields?: Record<string, string>;
    cover?: unknown;
    revisionRows?: unknown;
    sectionOverrides?: unknown;
    ctx?: unknown;
    savedAt?: string;
  } | null;

  if (!draft && !customs && !pack) return draft;
  const base = (draft || {}) as T;
  const next = { ...base } as T;
  const packTime = Date.parse(String(pack?.savedAt || '')) || 0;
  const draftTime = Date.parse(String(base.savedAt || '')) || 0;
  const sameSave = packTime > 0 && draftTime > 0 && Math.abs(packTime - draftTime) < 5000;
  if (customs && customCount(customs) > 0 && customCount(customs) >= customCount(base.customSections)) {
    next.customSections = customs;
  }
  if (pack && fieldCount(pack.fields) > 0 && fieldCount(pack.fields) >= fieldCount(base.fields)) {
    if (pack.fields) next.fields = pack.fields;
    if (pack.revisionRows) next.revisionRows = pack.revisionRows as T['revisionRows'];
    if (pack.sectionOverrides) next.sectionOverrides = pack.sectionOverrides as T['sectionOverrides'];
    if (pack.savedAt && !sameSave) next.savedAt = pack.savedAt;
    const cover = mergeCoverRecords(
      pack.cover && typeof pack.cover === 'object' ? (pack.cover as Record<string, unknown>) : undefined,
      base.cover && typeof base.cover === 'object' ? (base.cover as Record<string, unknown>) : undefined
    );
    if (cover) next.cover = cover as T['cover'];
    if (pack.ctx && !base.ctx) next.ctx = pack.ctx as T['ctx'];
  }
  try {
    const img = localStorage.getItem(coverImageKey(doc)) || '';
    if (img.length > 32) {
      const cover =
        next.cover && typeof next.cover === 'object' ? { ...(next.cover as Record<string, unknown>) } : {};
      if (String(cover.systemImageDataUrl || '').length < 32) {
        cover.systemImageDataUrl = img;
        next.cover = cover as T['cover'];
      }
    }
  } catch {
    
  }
  return next;
}


export function persistOmDraftLocal(payload: AutosavePayload): void {
  if (typeof window === 'undefined') return;
  const doc = String(payload.documentNumber || '').trim();
  if (!doc) return;

  const textCover = coverText(payload.cover);
  const img = coverImage(payload.cover);
  const slim: AutosavePayload = {
    ...payload,
    cover: textCover,
    mediaMap: mediaMapForDraftSave(payload.mediaMap || {}),
  };

  writeKey('mci_om_customs_' + doc, JSON.stringify(payload.customSections || {}), doc);
  writeKey(
    'mci_om_fields_' + doc,
    JSON.stringify({
      fields: payload.fields || {},
      cover: textCover,
      revisionRows: payload.revisionRows || [],
      sectionOverrides: payload.sectionOverrides || {},
      ctx: payload.ctx || {},
      savedAt: payload.savedAt,
    }),
    doc
  );
  writeKey('mci_om_context', JSON.stringify(payload.ctx), doc);
  writeKey('mci_om_draft_' + doc, JSON.stringify(slim), doc);
  if (img) writeKey(coverImageKey(doc), img, doc);
  else {
    try {
      localStorage.removeItem(coverImageKey(doc));
    } catch {
      
    }
  }
  try {
    saveLocalMediaMirror(doc, payload.mediaMap);
  } catch {
    
  }
}
