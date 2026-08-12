/**
 * Client-side PDF pack merge (sections 6–11 / appendix).
 * Uses pdf-lib already in the project. Packs stay in session memory as data URLs.
 */

import { PDFDocument } from 'pdf-lib';
import {
  type SectionPdfAttachment,
  pdfHasPayload,
} from './om-media';

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const i = dataUrl.indexOf(',');
  const b64 = i >= 0 ? dataUrl.slice(i + 1) : dataUrl;
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let n = 0; n < bin.length; n++) out[n] = bin.charCodeAt(n);
  return out;
}

function triggerDownload(bytes: Uint8Array, filename: string): void {
  // Copy into a fresh ArrayBuffer-backed view so Blob accepts it under strict DOM types
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.pdf') ? filename : filename + '.pdf';
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export type MergePacksResult = {
  ok: boolean;
  pageCount: number;
  fileCount: number;
  errors: string[];
  bytes?: Uint8Array;
};

/**
 * Merge ordered section packs into one PDF (page order = attachment order).
 * Skips entries without a session payload (re-attach required after Save Draft).
 */
export async function mergePdfPacks(
  attachments: SectionPdfAttachment[]
): Promise<MergePacksResult> {
  const ready = attachments.filter(pdfHasPayload);
  const errors: string[] = [];

  if (!ready.length) {
    return { ok: false, pageCount: 0, fileCount: 0, errors: ['No PDF packs with data in this session.'] };
  }

  const out = await PDFDocument.create();
  let pageCount = 0;

  for (const att of ready) {
    try {
      const bytes = dataUrlToUint8Array(att.dataUrl);
      const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
      const indices = src.getPageIndices();
      const copied = await out.copyPages(src, indices);
      copied.forEach((p) => out.addPage(p));
      pageCount += indices.length;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${att.fileName}: ${msg}`);
    }
  }

  if (pageCount === 0) {
    return { ok: false, pageCount: 0, fileCount: ready.length, errors };
  }

  const saved = await out.save();
  return {
    ok: true,
    pageCount,
    fileCount: ready.length - errors.length,
    errors,
    bytes: saved,
  };
}

/** Merge packs and trigger a browser download. */
export async function downloadMergedPdfPacks(
  attachments: SectionPdfAttachment[],
  filename: string
): Promise<MergePacksResult> {
  const result = await mergePdfPacks(attachments);
  if (result.ok && result.bytes) {
    triggerDownload(result.bytes, filename);
  }
  return result;
}
