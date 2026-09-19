import type { MediaMap } from '@/lib/om-media';
import { mediaMapForDraftSave } from '@/lib/om-media';
import { saveLocalMediaMirror } from '@/lib/om-local-media';

export const OM_AUTOSAVE_KEY = 'mci_carta_autosave';
export const OM_AUTOSAVE_EVENT = 'om-autosave-changed';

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
    /* ignore */
  }
  window.dispatchEvent(new CustomEvent(OM_AUTOSAVE_EVENT, { detail: on }));
}

function writeKey(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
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

/** Merge sidecar text onto a local draft so a quota-failed blob cannot hide later sections. */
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
  if (customCount(customs) >= customCount(base.customSections)) {
    next.customSections = customs || base.customSections;
  }
  if (pack && fieldCount(pack.fields) >= fieldCount(base.fields)) {
    next.fields = pack.fields || base.fields;
    if (pack.cover) next.cover = pack.cover as T['cover'];
    if (pack.revisionRows) next.revisionRows = pack.revisionRows as T['revisionRows'];
    if (pack.sectionOverrides) next.sectionOverrides = pack.sectionOverrides as T['sectionOverrides'];
    if (pack.ctx) next.ctx = pack.ctx as T['ctx'];
  }
  return next;
}

/** Always writes text first. Images are mirrored separately so quota cannot drop sections. */
export function persistOmDraftLocal(payload: AutosavePayload): void {
  if (typeof window === 'undefined') return;
  const doc = String(payload.documentNumber || '').trim();
  if (!doc) return;

  const slim: AutosavePayload = {
    ...payload,
    mediaMap: mediaMapForDraftSave(payload.mediaMap || {}),
  };

  writeKey('mci_om_customs_' + doc, JSON.stringify(payload.customSections || {}));
  writeKey(
    'mci_om_fields_' + doc,
    JSON.stringify({
      fields: payload.fields || {},
      cover: payload.cover || {},
      revisionRows: payload.revisionRows || [],
      sectionOverrides: payload.sectionOverrides || {},
      ctx: payload.ctx || {},
      savedAt: payload.savedAt,
    })
  );
  writeKey('mci_om_context', JSON.stringify(payload.ctx));
  writeKey('mci_om_draft_' + doc, JSON.stringify(slim));
  try {
    saveLocalMediaMirror(doc, payload.mediaMap);
  } catch {
    /* quota on photos only */
  }
}
