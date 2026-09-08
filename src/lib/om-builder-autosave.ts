import type { MediaMap } from '@/lib/om-media';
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

/** Always writes. Callers that are background autosave must check isOmAutosaveOn first. */
export function persistOmDraftLocal(payload: AutosavePayload): void {
  if (typeof window === 'undefined') return;
  const doc = String(payload.documentNumber || '').trim();
  if (!doc) return;
  try {
    localStorage.setItem('mci_om_draft_' + doc, JSON.stringify(payload));
    localStorage.setItem('mci_om_context', JSON.stringify(payload.ctx));
    saveLocalMediaMirror(doc, payload.mediaMap);
  } catch {
    /* quota / private mode */
  }
}
