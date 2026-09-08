import type { MediaMap } from '@/lib/om-media';
import { saveLocalMediaMirror } from '@/lib/om-local-media';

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
