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
