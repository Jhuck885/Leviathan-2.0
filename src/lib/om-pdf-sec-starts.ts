/**
 * Read §OMSEC§N§ markers from a Chromium-rendered body PDF (server's own output).
 * Loads each page's text once; does not keep attachment PDFs in memory.
 */
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs';

const MARK_RE = /§OMSEC§([0-9A-Za-z._-]+)§/g;

let workerConfigured = false;

function ensurePdfjsWorker(): void {
  if (workerConfigured) return;
  const candidates = [
    join(process.cwd(), 'public/pdfjs/pdf.worker.min.mjs'),
    join(process.cwd(), 'node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs'),
    join(process.cwd(), 'node_modules/pdfjs-dist/build/pdf.worker.mjs'),
  ];
  for (const abs of candidates) {
    if (existsSync(abs)) {
      GlobalWorkerOptions.workerSrc = pathToFileURL(abs).href;
      workerConfigured = true;
      return;
    }
  }
  // Last resort: relative name (local vitest with traced worker next to the chunk).
  GlobalWorkerOptions.workerSrc = './pdf.worker.mjs';
  workerConfigured = true;
}

export async function sectionStartsFromPdfBytes(pdfBytes: Uint8Array): Promise<Record<string, number>> {
  ensurePdfjsWorker();
  const data = pdfBytes.buffer.slice(pdfBytes.byteOffset, pdfBytes.byteOffset + pdfBytes.byteLength);
  const loading = getDocument({ data: data as ArrayBuffer, useSystemFonts: true, isEvalSupported: false });
  const pdf = await loading.promise;
  const starts: Record<string, number> = {};
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const text = content.items.map((it) => ('str' in it ? String(it.str) : '')).join('');
    MARK_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = MARK_RE.exec(text))) {
      const sec = m[1];
      // display form: 8_1 → 8.1 for TOC keys that use dots
      const dotted = sec.replace(/_/g, '.');
      if (!starts[sec]) starts[sec] = i;
      if (!starts[dotted]) starts[dotted] = i;
    }
  }
  return starts;
}
