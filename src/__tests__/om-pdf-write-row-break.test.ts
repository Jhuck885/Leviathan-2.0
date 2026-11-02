// @vitest-environment jsdom
// Backup (text) PDF: a table row is kept on one page. A row that does not fit at the foot of a page
// starts the next page; a row taller than a page still splits where it falls.
import { describe, expect, it } from 'vitest';
import { PDFDocument, PDFName, PDFRawStream, PDFRef, decodePDFRawStream } from 'pdf-lib';
import { writeOmPdfBytes } from '@/lib/om-pdf-write';

/** Every string drawn on each page, joined with spaces, page by page. */
async function pageTexts(bytes: Uint8Array): Promise<string[]> {
  const pdf = await PDFDocument.load(bytes);
  return pdf.getPages().map((page) => {
    const contents = page.node.get(PDFName.of('Contents'));
    const refs = contents instanceof PDFRef ? [contents] : (pdf.context.lookup(contents) as unknown as { asArray(): PDFRef[] }).asArray();
    const parts: string[] = [];
    refs.forEach((r) => {
      const ops = Buffer.from(decodePDFRawStream(pdf.context.lookup(r) as PDFRawStream).decode()).toString('latin1');
      for (const m of ops.matchAll(/<([0-9A-Fa-f]*)> Tj/g)) parts.push(Buffer.from(m[1], 'hex').toString('latin1'));
    });
    return parts.join(' ');
  });
}

const write = (html: string) => writeOmPdfBytes(html, 'T', { loadSymbolFont: () => Promise.resolve(null) });
const paras = (n: number) => Array.from({ length: n }, (_, i) => `<p>Paragraph ${i + 1}</p>`).join('');
/** A row whose last cell wraps to about `lines` lines, between RowStart and RowEnd. */
const row = (lines: number) =>
  `<table><tr><td>RowStart Problem</td><td>${'Remedy text that wraps over several printed lines. '.repeat(lines * 2)} RowEnd</td></tr></table>`;
const pageOf = (pages: string[], word: string) => pages.findIndex((t) => t.includes(word)) + 1;

describe('backup PDF writer: table rows across page breaks', () => {
  it('a row that does not fit at the foot of a page starts the next page, whole', async () => {
    let moved = 0;
    // Paragraph counts that leave from about one to six lines of room at the foot of page 1.
    for (let n = 34; n <= 40; n += 1) {
      const pages = await pageTexts(await write(paras(n) + row(6) + '<p>After the table</p>'));
      const start = pageOf(pages, 'RowStart');
      expect({ n, start, end: pageOf(pages, 'RowEnd') }).toEqual({ n, start, end: start });
      if (start > pageOf(pages, `Paragraph ${n}`)) moved += 1;
    }
    expect(moved).toBeGreaterThan(0);
  });

  it('a row that fits stays where it is', async () => {
    const pages = await pageTexts(await write(paras(3) + row(6)));
    expect(pages.length).toBe(1);
  });

  it('a row taller than a page splits where it falls (no blank foot, no blank page)', async () => {
    const pages = await pageTexts(await write(paras(30) + row(70)));
    expect(pageOf(pages, 'RowStart')).toBe(1);
    // Larger backup body (12pt) packs fewer lines/page than the prior 10pt baseline.
    expect(pageOf(pages, 'RowEnd')).toBe(3);
  });

  it('a header row is not left alone at the foot of a page', async () => {
    const table = '<table><thead><tr><th>HeadRow Problem</th><th>Remedy</th></tr></thead><tbody>' +
      '<tr><td>FirstRow Problem</td><td>Remedy text.</td></tr></tbody></table>';
    let moved = 0;
    for (let n = 28; n <= 50; n += 1) {
      const pages = await pageTexts(await write(paras(n) + table));
      const head = pageOf(pages, 'HeadRow');
      expect({ n, head, first: pageOf(pages, 'FirstRow') }).toEqual({ n, head, first: head });
      if (head > pageOf(pages, `Paragraph ${n}`)) moved += 1;
    }
    expect(moved).toBeGreaterThan(0);
  });

  // A first row of several lines: the header kept only its first line, and the row, moved whole, left
  // the caption and header alone at the foot (Table 5-1 in the default TRT and PS books).
  const captioned = (lines: number) =>
    '<p class="om-table-title">CaptionLine Table 5-1</p><table><thead><tr><th>HeadRow Problem</th><th>Remedy</th></tr></thead><tbody>' +
    `<tr><td>FirstRow Problem</td><td>${'Remedy text that wraps over several printed lines. '.repeat(lines * 2)} FirstEnd</td></tr></tbody></table>`;

  it('a caption and header row stay with the whole first row under them', async () => {
    let moved = 0;
    for (let n = 32; n <= 42; n += 1) {
      const pages = await pageTexts(await write(paras(n) + captioned(3)));
      const caption = pageOf(pages, 'CaptionLine');
      const at = { head: pageOf(pages, 'HeadRow'), first: pageOf(pages, 'FirstRow'), end: pageOf(pages, 'FirstEnd') };
      expect({ n, ...at }).toEqual({ n, head: caption, first: caption, end: caption });
      if (caption > pageOf(pages, `Paragraph ${n}`)) moved += 1;
    }
    expect(moved).toBeGreaterThan(1);
  });

  it('over a first row taller than a page, the caption and header keep its first line (the row splits)', async () => {
    let moved = 0;
    for (let n = 34; n <= 42; n += 1) {
      const pages = await pageTexts(await write(paras(n) + captioned(70)));
      const caption = pageOf(pages, 'CaptionLine');
      expect({ n, head: pageOf(pages, 'HeadRow'), first: pageOf(pages, 'FirstRow') }).toEqual({ n, head: caption, first: caption });
      expect(pageOf(pages, 'FirstEnd')).toBeGreaterThan(caption);
      if (caption > pageOf(pages, `Paragraph ${n}`)) moved += 1;
    }
    expect(moved).toBeGreaterThan(0);
  });
});
