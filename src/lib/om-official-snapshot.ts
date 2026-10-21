import { isWspDocType } from './om-template-wsp';
import { applyLocalDraftSidecars } from './om-builder-autosave';

export type LiveCartaDraft = {
  projectType: string;
  docType: string;
  documentNumber: string;
  fields: Record<string, string>;
  customSections: unknown;
  sectionOverrides: unknown;
  cover?: unknown;
  revisionRows?: unknown;
  mediaMap?: unknown;
};

export const OM_SNAPSHOT_EVENT = 'mci-om-snapshot';

/** The button's label (VERT 2026-10-21; renamed from the old "official snapshot" label). File name and contents are unchanged. */
export const EXPORT_WORKING_COPY_LABEL = 'Export working copy (.json)';
export const EXPORT_WORKING_COPY_TITLE =
  'Saves the manual as it is now, including unsaved changes, to your computer. Not an official copy.';

/**
 * This browser's copy of the open manual (mci_om_context). With `documentNumber`, the copy of that
 * manual instead; the stored context then only supplies the type when it is for the same manual.
 */
export function readLiveCartaDraft(documentNumber?: string): LiveCartaDraft | null {
  try {
    const stored = JSON.parse(localStorage.getItem('mci_om_context') || '{}');
    const doc = String(documentNumber || stored.documentNumber || '');
    if (!doc) return null;
    const ctx = documentNumber && String(stored.documentNumber || '') !== documentNumber ? {} : stored;
    const raw = localStorage.getItem('mci_om_draft_' + doc);
    const draft = raw ? JSON.parse(raw) : {};
    const merged = applyLocalDraftSidecars(doc, draft) || draft;
    return {
      projectType: String(ctx.projectType || merged?.ctx?.projectType || 'PS'),
      docType: String(ctx.docType || merged?.ctx?.docType || ''),
      documentNumber: doc,
      fields: merged.fields || {},
      customSections: merged.customSections || {},
      sectionOverrides: merged.sectionOverrides || merged?.ctx?.sectionOverrides || {},
      cover: merged.cover,
      revisionRows: merged.revisionRows,
      mediaMap: merged.mediaMap,
    };
  } catch {
    return null;
  }
}

export function countText(fields: Record<string, string> | undefined): number {
  return Object.values(fields || {}).filter((v) => String(v || '').trim()).length;
}


export async function downloadOfficialSnapshot(live?: LiveCartaDraft | null): Promise<string> {
  const source = live?.documentNumber ? live : readLiveCartaDraft();
  if (!source?.documentNumber) return 'Open the book, then download the snapshot.';
  const kind = isWspDocType(source.docType) ? 'WSP' : 'OMM';
  const fields = { ...(source.fields || {}) };
  const textCount = countText(fields);
  if (!textCount) {
    return 'Snapshot refused. The open book has no section text.';
  }
  const payload = {
    kind,
    sourceDocumentNumber: source.documentNumber,
    exportedAt: new Date().toISOString(),
    fields,
    customSections: source.customSections || {},
    sectionOverrides: source.sectionOverrides || {},
    cover: source.cover || {},
    revisionRows: source.revisionRows || [],
    mediaMap: source.mediaMap || {},
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${source.documentNumber.replace(/[^A-Za-z0-9._-]+/g, '_')}-TEMPLATE-SNAPSHOT.json`;
  a.click();
  URL.revokeObjectURL(url);
  return `Working copy exported. It matches the open book (${textCount} ${textCount === 1 ? 'section' : 'sections'}).`;
}

/** The live draft from the open builder (it answers OM_SNAPSHOT_EVENT), or null when none answers. */
export function readOpenBuilderDraft(): LiveCartaDraft | null {
  const detail: { draft?: LiveCartaDraft | null } = {};
  window.dispatchEvent(new CustomEvent(OM_SNAPSHOT_EVENT, { detail }));
  return detail.draft ?? null;
}
