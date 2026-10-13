import { isWspDocType } from './om-template-wsp';
import { applyLocalDraftSidecars } from './om-builder-autosave';
import { applyFtxStandardVerbiage } from './om-presets/ftx-standard-verbiage';

export type LiveCartaDraft = {
  projectType: string;
  docType: string;
  documentNumber: string;
  fields: Record<string, string>;
  customSections: unknown;
  sectionOverrides: unknown;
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
    };
  } catch {
    return null;
  }
}

function countText(fields: Record<string, string> | undefined): number {
  return Object.values(fields || {}).filter((v) => String(v || '').trim()).length;
}

function countCustoms(raw: unknown): number {
  if (!raw || typeof raw !== 'object') return 0;
  return Object.values(raw as Record<string, unknown[]>).reduce(
    (n, list) => n + (Array.isArray(list) ? list.length : 0),
    0
  );
}

/** Stock Flowtronex paragraphs live in the program. An untouched book stores them as blank fields. */
function fieldsForSnapshot(live: LiveCartaDraft): Record<string, string> {
  const fields = { ...(live.fields || {}) };
  const type = String(live.projectType || '').toUpperCase();
  const kind = isWspDocType(live.docType) ? 'WSP' : 'OMM';
  if (kind === 'OMM' && (type === 'PS' || type === 'FB' || type === '')) {
    return applyFtxStandardVerbiage(fields);
  }
  return fields;
}

export async function downloadOfficialSnapshot(live?: LiveCartaDraft | null): Promise<string> {
  const local = readLiveCartaDraft();
  const number =
    (live?.documentNumber || '').trim() ||
    (local?.documentNumber || '').trim();
  if (!number) return 'Open the book, then download the snapshot.';
  const server = await fetchSavedBook(number);
  const source = mergeBooks(
    [live, local, server].filter((row): row is LiveCartaDraft => !!row && !!row.documentNumber)
  );
  const kind = isWspDocType(source.docType) ? 'WSP' : 'OMM';
  const fields = fieldsForSnapshot({ ...source, documentNumber: number });
  const customSections = source.customSections || {};
  const sectionOverrides = source.sectionOverrides || {};
  const textCount = countText(fields);
  if (!textCount && !countCustoms(customSections)) {
    return 'Snapshot refused. The saved book came back with no section text.';
  }
  const payload = {
    kind,
    sourceDocumentNumber: number,
    exportedAt: new Date().toISOString(),
    fields,
    customSections,
    sectionOverrides,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${number.replace(/[^A-Za-z0-9._-]+/g, '_')}-TEMPLATE-SNAPSHOT.json`;
  a.click();
  URL.revokeObjectURL(url);
  return `Snapshot downloaded (${textCount} sections, ${kind} ${number}).`;
}

async function fetchSavedBook(documentNumber: string): Promise<LiveCartaDraft | null> {
  try {
    const res = await fetch('/api/drafts/' + encodeURIComponent(documentNumber));
    if (!res.ok) return null;
    const data = await res.json();
    const draft = data?.draft;
    if (!draft || typeof draft !== 'object') return null;
    const ctx = draft.ctx && typeof draft.ctx === 'object' ? draft.ctx : {};
    return {
      projectType: String(ctx.projectType || draft.projectType || 'PS'),
      docType: String(ctx.docType || draft.docType || ''),
      documentNumber: String(draft.documentNumber || documentNumber),
      fields: (draft.fields || {}) as Record<string, string>,
      customSections: draft.customSections || {},
      sectionOverrides: draft.sectionOverrides || ctx.sectionOverrides || {},
    };
  } catch {
    return null;
  }
}

function mergeBooks(rows: LiveCartaDraft[]): LiveCartaDraft {
  const base = rows[0];
  const fields: Record<string, string> = {};
  let customSections: unknown = {};
  let customCount = -1;
  let sectionOverrides: unknown = {};
  let hiddenCount = -1;
  let projectType = '';
  let docType = '';
  rows.forEach((row) => {
    Object.entries(row.fields || {}).forEach(([id, value]) => {
      const text = String(value || '');
      if (text.trim() && !String(fields[id] || '').trim()) fields[id] = text;
    });
    const customs = countCustoms(row.customSections);
    if (customs > customCount) {
      customCount = customs;
      customSections = row.customSections || {};
    }
    const hidden = Array.isArray((row.sectionOverrides as { hidden?: unknown } | undefined)?.hidden)
      ? ((row.sectionOverrides as { hidden: unknown[] }).hidden.length)
      : 0;
    if (hidden > hiddenCount) {
      hiddenCount = hidden;
      sectionOverrides = row.sectionOverrides || {};
    }
    if (!projectType && row.projectType) projectType = row.projectType;
    if (!docType && row.docType) docType = row.docType;
  });
  return {
    projectType: projectType || base.projectType || 'PS',
    docType: docType || base.docType || '',
    documentNumber: base.documentNumber,
    fields,
    customSections,
    sectionOverrides,
  };
}