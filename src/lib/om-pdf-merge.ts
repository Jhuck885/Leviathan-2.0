

import { PDFDocument, PDFName, PDFNumber } from 'pdf-lib';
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
      if (src.isEncrypted) {
        // pdf-lib cannot decrypt; copying would produce blank pages.
        throw new Error('PDF is encrypted or password-protected. Save an unprotected copy and re-attach it.');
      }
      const indices = src.getPageIndices();
      // A truncated/corrupt file can still parse but lose pages: compare the
      // page tree's declared /Count with the pages actually recovered.
      const declared = src.catalog.Pages().lookupMaybe(PDFName.of('Count'), PDFNumber)?.asNumber();
      if (declared !== undefined && declared !== indices.length) {
        throw new Error(
          `PDF looks truncated or damaged: ${indices.length} of ${declared} pages could be read. Re-export the file and re-attach it.`
        );
      }
      const copied = await out.copyPages(src, indices);
      copied.forEach((p) => out.addPage(p));
      pageCount += indices.length;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${att.fileName}: ${msg}`);
    }
  }

  // Any failed pack fails the whole merge: a partial pack would silently drop
  // cutsheets, so report the per-file errors instead of a short download.
  if (pageCount === 0 || errors.length) {
    return { ok: false, pageCount: 0, fileCount: ready.length - errors.length, errors };
  }

  const saved = await out.save();
  return {
    ok: true,
    pageCount,
    fileCount: ready.length,
    errors,
    bytes: saved,
  };
}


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
