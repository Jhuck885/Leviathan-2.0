import { isWspDocType } from './om-template-wsp';

export type LiveCartaDraft = {
  projectType: string;
  docType: string;
  documentNumber: string;
  fields: Record<string, string>;
  customSections: unknown;
  sectionOverrides: unknown;
};

export function readLiveCartaDraft(): LiveCartaDraft | null {
  try {
    const ctx = JSON.parse(localStorage.getItem('mci_om_context') || '{}');
    const doc = String(ctx.documentNumber || '');
    if (!doc) return null;
    const raw = localStorage.getItem('mci_om_draft_' + doc);
    const draft = raw ? JSON.parse(raw) : {};
    return {
      projectType: String(ctx.projectType || draft?.ctx?.projectType || 'PS'),
      docType: String(ctx.docType || draft?.ctx?.docType || ''),
      documentNumber: doc,
      fields: draft.fields || {},
      customSections: draft.customSections || {},
      sectionOverrides: draft.sectionOverrides || draft?.ctx?.sectionOverrides || {},
    };
  } catch {
    return null;
  }
}

export function downloadOfficialSnapshot(): string {
  const live = readLiveCartaDraft();
  if (!live) return 'Save Draft first, then download the snapshot.';
  const kind = isWspDocType(live.docType) ? 'WSP' : 'OMM';
  const payload = {
    kind,
    sourceDocumentNumber: live.documentNumber,
    exportedAt: new Date().toISOString(),
    fields: live.fields,
    customSections: live.customSections,
    sectionOverrides: live.sectionOverrides,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${live.documentNumber.replace(/[^A-Za-z0-9._-]+/g, '_')}-TEMPLATE-SNAPSHOT.json`;
  a.click();
  URL.revokeObjectURL(url);
  return `Snapshot downloaded (${kind} ${live.documentNumber}). Attach that JSON here or put it in Drive Templates.`;
}
