/**
 * Read §OMSEC§N§ markers from a Chromium-rendered body PDF (server's own output).
 * Loads each page's text once; does not keep attachment PDFs in memory.
 */
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

const MARK_RE = /§OMSEC§([0-9A-Za-z._-]+)§/g;

export async function sectionStartsFromPdfBytes(pdfBytes: Uint8Array): Promise<Record<string, number>> {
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
