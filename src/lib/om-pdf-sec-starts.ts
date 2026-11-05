/**
 * Read [[OMSEC:<nonce>:<sec>]] markers from a Chromium-rendered body PDF.
 * Only nonce-scoped tokens count — bare [[OMSEC:n]] user text is ignored.
 */
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs';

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
  GlobalWorkerOptions.workerSrc = './pdf.worker.mjs';
  workerConfigured = true;
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function sectionStartsFromPdfBytes(
  pdfBytes: Uint8Array,
  nonce: string
): Promise<Record<string, number>> {
  const safeNonce = String(nonce).replace(/[^A-Za-z0-9_-]/g, '');
  if (!safeNonce) {
    throw new Error('Publish stopped. Section map nonce is missing.');
  }
  const markRe = new RegExp(`\\[\\[OMSEC:${escapeRe(safeNonce)}:([0-9A-Za-z._-]+)\\]\\]`, 'g');

  ensurePdfjsWorker();
  const data = pdfBytes.buffer.slice(pdfBytes.byteOffset, pdfBytes.byteOffset + pdfBytes.byteLength);
  const loading = getDocument({ data: data as ArrayBuffer, useSystemFonts: true, isEvalSupported: false });
  const pdf = await loading.promise;
  const starts: Record<string, number> = {};
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const text = content.items.map((it) => ('str' in it ? String(it.str) : '')).join('');
    markRe.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = markRe.exec(text))) {
      const sec = m[1];
      const dotted = sec.replace(/_/g, '.');
      if (!starts[sec]) starts[sec] = i;
      if (!starts[dotted]) starts[dotted] = i;
    }
  }
  return starts;
}

/** Extract plain text per 1-based page (shared by placement/TOC automated checks). */
export async function pdfTextByPage(pdfBytes: Uint8Array): Promise<string[]> {
  ensurePdfjsWorker();
  const data = pdfBytes.buffer.slice(pdfBytes.byteOffset, pdfBytes.byteOffset + pdfBytes.byteLength);
  const loading = getDocument({ data: data as ArrayBuffer, useSystemFonts: true, isEvalSupported: false });
  const pdf = await loading.promise;
  const pages: string[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    pages.push(content.items.map((it) => ('str' in it ? String(it.str) : '')).join(''));
  }
  return pages;
}
