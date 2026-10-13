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

export function readLiveCartaDraft(): LiveCartaDraft | null {
  try {
    const ctx = JSON.parse(localStorage.getItem('mci_om_context') || '{}');
    const doc = String(ctx.documentNumber || '');
    if (!doc) return null;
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

function countText(fields: Record<string, string> | undefined): number {
  return Object.values(fields || {}).filter((v) => String(v || '').trim()).length;
}

/** The open book only. Do not mix in an older server copy or the stock go-by. */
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
  return `Snapshot downloaded. It matches the open book (${textCount} sections).`;
}