/**
 * Attachment Index ↔ section media.pdfs[] (PR2 / cutsheet PR-C).
 *
 * Policy (kept hand rows; derived rows added; never silent-drop):
 * - Hand-typed Index rows (no rowPdfIds link) are kept forever.
 * - Every PDF in this section's pdfs[] gets a linked data row, in pdfs[] order.
 * - When a PDF is removed from pdfs[], its linked row becomes a hand row (pdfId cleared)
 *   so the label is not lost; re-attaching a PDF with the same label re-links that row (page kept).
 * - No Index is ever auto-created; a locked Index is left alone in storage and reconciled at print.
 * - Unavailable / missing PDFs still get a row and are flagged in print.
 * - Page cell: hand override wins; else the published start page (stamped at Generate PDF).
 *   Missing linked rows use '?' so the gap is visible. No invented book page numbers before publish.
 * - Hidden sections: their Index simply does not print (same exclusion as the published body).
 */

import {
  type SectionMedia,
  type SectionPdfAttachment,
  type SectionTable,
  isTableLocked,
  pdfIsAvailable,
  stampPdfNameLooksOk,
  syncedRowKinds,
} from './om-media';

/** Parallel to rows: attachment id for toc data rows; null = hand-typed. Length always matches rows. */
export function syncedRowPdfIds(tbl: Pick<SectionTable, 'rows' | 'rowPdfIds'>): (string | null)[] {
  const n = (tbl.rows || []).length;
  const raw = tbl.rowPdfIds || [];
  const out: (string | null)[] = [];
  for (let i = 0; i < n; i++) {
    const id = raw[i];
    out.push(typeof id === 'string' && id ? id : null);
  }
  return out;
}

/** Naming-convention label for a new Index row; falls back to the file stem. */
export function stampIndexLabel(fileName: string): string {
  const raw = (fileName || '').trim() || 'Attached PDF';
  const stem = raw.replace(/\.pdf$/i, '');
  if (stampPdfNameLooksOk(raw)) {
    const parts = stem.split('-').filter(Boolean);
    if (parts.length >= 3) {
      const manufacturer = parts[0];
      const partNumber = parts[1];
      const description = parts.slice(2).join('-');
      return `${manufacturer} – ${partNumber} – ${description}`;
    }
  }
  return stem;
}

/** True when the page cell is still the auto placeholder (not a hand override). */
export function isAutoIndexPage(page: string | undefined | null): boolean {
  const p = (page || '').trim();
  return !p || p === 'X' || p === '?';
}

export type AttachIndexFlag = 'ok' | 'missing';

export function attachmentIndexFlag(
  pdf: SectionPdfAttachment | undefined | null
): AttachIndexFlag {
  if (!pdf || !pdfIsAvailable(pdf)) return 'missing';
  return 'ok';
}

export function attachmentIndexPageCell(
  pdf: SectionPdfAttachment | undefined | null,
  handPage?: string | null
): string {
  if (handPage != null && !isAutoIndexPage(handPage)) return handPage;
  return attachmentIndexFlag(pdf) === 'missing' ? '?' : 'X';
}

/**
 * Ensure every pdf in `pdfs` has a linked data row; keep all existing hand rows.
 * Does not invent book page numbers. Empty unlinked placeholder rows are dropped
 * once at least one linked row exists (cleans the default blank row on first attach).
 */
export function reconcileAttachmentIndex(
  tbl: SectionTable,
  pdfs: SectionPdfAttachment[]
): SectionTable {
  if (tbl.variant !== 'toc') return tbl;

  const list = Array.isArray(pdfs) ? pdfs : [];
  const pdfById = new Map(list.map((p) => [p.id, p]));

  let rows = (tbl.rows || []).map((r) => r.slice());
  let kinds = syncedRowKinds({ rows, rowKinds: tbl.rowKinds });
  let rowPdfIds = syncedRowPdfIds({ rows, rowPdfIds: tbl.rowPdfIds });

  // Orphaned links (PDF removed from pdfs[]) become hand rows — label kept.
  rowPdfIds = rowPdfIds.map((id) => (id && pdfById.has(id) ? id : null));

  const linked = new Set(rowPdfIds.filter((id): id is string => !!id));

  // Every PDF not yet represented: re-link an unlinked hand row with the same label
  // (keeps its page override; stops remove/re-attach from growing rows), else append, in pdfs[] order.
  for (const p of list) {
    if (linked.has(p.id)) continue;
    const key = normalizeIndexLabel(stampIndexLabel(p.fileName));
    const match = key
      ? rows.findIndex(
          (r, i) => kinds[i] === 'data' && !rowPdfIds[i] && normalizeIndexLabel((r || [])[0] || '') === key
        )
      : -1;
    if (match >= 0) {
      rowPdfIds[match] = p.id;
      linked.add(p.id);
      continue;
    }
    rows.push([stampIndexLabel(p.fileName), attachmentIndexPageCell(p)]);
    kinds.push('data');
    rowPdfIds.push(p.id);
    linked.add(p.id);
  }

  // Drop blank unlinked data placeholders when we have real linked rows.
  if (linked.size > 0) {
    const keep: number[] = [];
    for (let i = 0; i < rows.length; i++) {
      const title = ((rows[i] || [])[0] || '').trim();
      const isBlankHand = kinds[i] === 'data' && !rowPdfIds[i] && !title;
      if (!isBlankHand) keep.push(i);
    }
    if (keep.length !== rows.length) {
      rows = keep.map((i) => rows[i]);
      kinds = keep.map((i) => kinds[i]);
      rowPdfIds = keep.map((i) => rowPdfIds[i]);
    }
  }

  // Refresh auto page cells for linked rows (hand overrides stay).
  for (let i = 0; i < rows.length; i++) {
    const id = rowPdfIds[i];
    if (!id) continue;
    const page = (rows[i] || [])[1];
    rows[i] = [
      (rows[i] || [])[0] || '',
      attachmentIndexPageCell(pdfById.get(id), page),
    ];
  }

  const next: SectionTable = {
    ...tbl,
    rows,
    rowKinds: kinds,
    rowPdfIds,
  };
  // Omit empty parallel array noise when nothing is linked.
  if (!rowPdfIds.some(Boolean)) delete next.rowPdfIds;
  return next;
}


/**
 * Which Attachment Index in this section receives attached PDFs (#175).
 * First unlocked toc; if every toc is locked, the first toc (print overlay only).
 * Returns -1 when the section has no Index (never auto-create).
 */
export function attachIndexFillTargetIndex(
  tables: Array<Pick<SectionTable, 'variant'> & Partial<SectionTable>> | SectionTable[]
): number {
  const list = tables || [];
  const unlocked = list.findIndex((t) => t.variant === 'toc' && !isTableLocked(t as SectionTable));
  if (unlocked >= 0) return unlocked;
  return list.findIndex((t) => t.variant === 'toc');
}

/**
 * Apply reconcile to the section's unlocked Attachment Index. Never creates an Index.
 * Locked indexes are left alone in stored media; print still overlays via render.
 */
export function mediaWithReconciledAttachIndex(media: SectionMedia): SectionMedia {
  const pdfs = media.pdfs || [];
  const tables = [...(media.tables || [])];
  const unlocked = tables.findIndex((t) => t.variant === 'toc' && !isTableLocked(t));

  if (unlocked >= 0) {
    tables[unlocked] = reconcileAttachmentIndex(tables[unlocked], pdfs);
    return { ...media, tables, pdfs };
  }

  // No editable Index: never create one (a locked Index is reconciled at print only;
  // auto-creating an Index in a section without one is held pending a product decision).
  return { ...media, tables, pdfs };
}

/** Print/builder display title for a linked row; flags missing attachments. */
export function attachmentIndexDisplayTitle(
  title: string,
  pdf: SectionPdfAttachment | undefined | null
): string {
  const base = (title || '').trim() || (pdf ? stampIndexLabel(pdf.fileName) : 'Attached PDF');
  if (attachmentIndexFlag(pdf) === 'missing') return `${base} [missing]`;
  return base;
}

/**
 * Print/export title for a linked row: label in UPPERCASE to match the all-caps stock Index.
 * Display only; the stored label and builder text are unchanged. The [missing] flag stays as is.
 */
export function attachmentIndexPrintTitle(
  title: string,
  pdf: SectionPdfAttachment | undefined | null
): string {
  const base = (title || '').trim() || (pdf ? stampIndexLabel(pdf.fileName) : 'Attached PDF');
  const upper = base.toUpperCase();
  if (attachmentIndexFlag(pdf) === 'missing') return `${upper} [missing]`;
  return upper;
}


/** Label key for matching a PDF to a hand row: case, whitespace and dash style ignored. */
export function normalizeIndexLabel(label: string): string {
  return (label || '')
    .replace(/<[^>]*>/g, '')
    .toLowerCase()
    .replace(/[\u2010-\u2015\u2212-]/g, '-')
    .replace(/\s*-\s*/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}
