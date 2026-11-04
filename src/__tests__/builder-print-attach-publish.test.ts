// @vitest-environment jsdom
/**
 * Publish-with-attachments cases that extend the print freeze matrix.
 * The 31 no-attachment freeze cases must stay byte-identical (see builder-print-freeze.test.ts).
 * These cover: 1 PDF, 2 PDFs in one section, PDFs in 2 sections, missing → fail loud, landscape page.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PDFDocument } from 'pdf-lib';

const saved = vi.hoisted(() => ({ bytes: [] as Uint8Array[] }));
vi.mock('@/lib/om-pdf-write', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/om-pdf-write')>()),
  downloadPdfBytes: vi.fn((bytes: Uint8Array) => saved.bytes.push(bytes)),
}));

import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { exportOmPdf } from '@/lib/om-pdf-export';
import { emptyMedia, type MediaMap, type SectionPdfAttachment } from '@/lib/om-media';
import { printFilename } from '@/lib/om-page-layout';
import { PRINT_CASES, printBook } from './fixtures/builder-print-cases';
import { atRevisionDate } from './fixtures/revision-date';

async function makePdf(pages: number, size: [number, number] = [612, 792]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage(size);
  return doc.save();
}

function att(id: string, bytes: Uint8Array, pageCount: number, fileName: string): SectionPdfAttachment {
  const b64 = Buffer.from(bytes).toString('base64');
  return {
    id,
    fileName,
    dataUrl: `data:application/pdf;base64,${b64}`,
    byteSize: bytes.byteLength,
    pageCount,
  };
}

async function withoutPrintDelays<T>(run: () => Promise<T>): Promise<T> {
  const real = globalThis.setTimeout;
  const fast = vi
    .spyOn(globalThis, 'setTimeout')
    .mockImplementation(((fn: () => void, _ms?: number, ...rest: unknown[]) => real(fn, 0, ...rest)) as never);
  try {
    return await run();
  } finally {
    fast.mockRestore();
  }
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  saved.bytes = [];
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-19T17:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('builder print attach publish (freeze extension)', () => {
  it('1 PDF in s8: publishes one file with pack pages spliced in', async () => {
    const book = await printBook(PRINT_CASES['fb-omm']);
    const pdf = att('p1', await makePdf(2), 2, 'MCI-FLOBOY-A.pdf');
    const mediaMap: MediaMap = {
      ...book.mediaMap,
      s8: { ...emptyMedia(), ...(book.mediaMap.s8 || {}), pdfs: [pdf] },
    };
    const html = atRevisionDate(() => buildOmDocumentHtml({ ...book, mediaMap }));
    expect(html).toMatch(/Included in the published PDF after this section|included in the published PDF after this section/i);

    const frame = document.createElement('iframe');
    document.body.appendChild(frame);
    const doc = frame.contentDocument as Document;
    const alerts: string[] = [];
    const print = vi.fn();
    const close = vi.fn();
    const fake = { document: doc, print, focus: () => {}, close, alert: (m: string) => alerts.push(m) };
    const open = vi.spyOn(window, 'open').mockReturnValue(fake as unknown as Window);
    try {
      const result = await withoutPrintDelays(() =>
        exportOmPdf(html, printFilename(String(book.ctx.documentNumber)), mediaMap, book.ctx.projectType, book.sectionOverrides)
      );
      expect(result.packsMerged).toBe(true);
      expect(result.packErrors).toEqual([]);
      expect(saved.bytes).toHaveLength(1);
      const out = await PDFDocument.load(saved.bytes[0]);
      // Body pages + 2 pack pages
      expect(out.getPageCount()).toBeGreaterThanOrEqual(3);
      expect(alerts.some((a) => /Published PDF downloaded/i.test(a))).toBe(true);
      expect(alerts.some((a) => /SECTION-PACKS/i.test(a))).toBe(false);
      // Cheaky: published body does not need the print window — no dialog after download.
      expect(print).not.toHaveBeenCalled();
      expect(alerts.some((a) => /print dialog/i.test(a))).toBe(false);
      expect(fake.close).toHaveBeenCalled();
    } finally {
      open.mockRestore();
      frame.remove();
    }
  }, 120_000);

  it('2 PDFs in s8 keep pdfs[] order in the published file', async () => {
    const book = await printBook(PRINT_CASES['fb-omm']);
    const a = att('a', await makePdf(1), 1, 'A.pdf');
    const b = att('b', await makePdf(2), 2, 'B.pdf');
    const mediaMap: MediaMap = {
      ...book.mediaMap,
      s8: { ...emptyMedia(), ...(book.mediaMap.s8 || {}), pdfs: [a, b] },
    };
    const html = atRevisionDate(() => buildOmDocumentHtml({ ...book, mediaMap }));
    const frame = document.createElement('iframe');
    document.body.appendChild(frame);
    const doc = frame.contentDocument as Document;
    const open = vi.spyOn(window, 'open').mockReturnValue({
      document: doc,
      print: vi.fn(),
      focus: () => {},
      close: () => {},
      alert: () => {},
    } as unknown as Window);
    try {
      const result = await withoutPrintDelays(() =>
        exportOmPdf(html, printFilename(String(book.ctx.documentNumber)), mediaMap, 'FB', book.sectionOverrides)
      );
      expect(result.packsMerged).toBe(true);
      expect(result.packPages).toBeGreaterThan(0);
      const out = await PDFDocument.load(saved.bytes[0]);
      expect(out.getPageCount()).toBeGreaterThanOrEqual(4); // body + 1 + 2
    } finally {
      open.mockRestore();
      frame.remove();
    }
  }, 120_000);

  it('PDFs in s8 and s9 both land in one published file', async () => {
    const book = await printBook(PRINT_CASES['fb-omm']);
    const mediaMap: MediaMap = {
      ...book.mediaMap,
      s8: { ...emptyMedia(), ...(book.mediaMap.s8 || {}), pdfs: [att('a', await makePdf(1), 1, 'S8.pdf')] },
      s9: { ...emptyMedia(), ...(book.mediaMap.s9 || {}), pdfs: [att('b', await makePdf(1), 1, 'S9.pdf')] },
    };
    const html = atRevisionDate(() => buildOmDocumentHtml({ ...book, mediaMap }));
    const frame = document.createElement('iframe');
    document.body.appendChild(frame);
    const doc = frame.contentDocument as Document;
    const open = vi.spyOn(window, 'open').mockReturnValue({
      document: doc,
      print: vi.fn(),
      focus: () => {},
      close: () => {},
      alert: () => {},
    } as unknown as Window);
    try {
      const result = await withoutPrintDelays(() =>
        exportOmPdf(html, printFilename(String(book.ctx.documentNumber)), mediaMap, 'FB', book.sectionOverrides)
      );
      expect(result.packsMerged).toBe(true);
      expect(result.packPages).toBeGreaterThanOrEqual(2);
    } finally {
      open.mockRestore();
      frame.remove();
    }
  }, 120_000);

  it('missing attachment fails loud: no PDF downloaded', async () => {
    const book = await printBook(PRINT_CASES['fb-omm']);
    const missing: SectionPdfAttachment = {
      id: 'gone',
      fileName: 'Missing-Cutsheet.pdf',
      dataUrl: '',
      byteSize: 0,
      pageCount: 1,
    };
    const mediaMap: MediaMap = {
      ...book.mediaMap,
      s8: { ...emptyMedia(), ...(book.mediaMap.s8 || {}), pdfs: [missing] },
    };
    const html = atRevisionDate(() => buildOmDocumentHtml({ ...book, mediaMap }));
    const alerts: string[] = [];
    vi.spyOn(window, 'alert').mockImplementation((m: string) => {
      alerts.push(m);
    });
    const open = vi.spyOn(window, 'open');
    const result = await exportOmPdf(
      html,
      printFilename(String(book.ctx.documentNumber)),
      mediaMap,
      'FB',
      book.sectionOverrides
    );
    expect(result.packsMerged).toBe(false);
    expect(result.packErrors.some((e) => /Missing-Cutsheet\.pdf/.test(e))).toBe(true);
    expect(saved.bytes).toHaveLength(0);
    expect(open).not.toHaveBeenCalled();
    expect(alerts.some((a) => /Publish stopped/i.test(a))).toBe(true);
  }, 60_000);

  it('landscape attachment page size is preserved in the published file', async () => {
    const book = await printBook(PRINT_CASES['fb-omm']);
    const land = att('land', await makePdf(1, [792, 612]), 1, 'Landscape.pdf');
    const mediaMap: MediaMap = {
      ...book.mediaMap,
      s8: { ...emptyMedia(), ...(book.mediaMap.s8 || {}), pdfs: [land] },
    };
    const html = atRevisionDate(() => buildOmDocumentHtml({ ...book, mediaMap }));
    // Popup-blocked path still publishes one file
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    await expect(
      withoutPrintDelays(() =>
        exportOmPdf(html, printFilename(String(book.ctx.documentNumber)), mediaMap, 'FB', book.sectionOverrides)
      )
    ).rejects.toThrow(/Pop-up blocked/);
    open.mockRestore();
    expect(saved.bytes).toHaveLength(1);
    const out = await PDFDocument.load(saved.bytes[0]);
    const sizes = out.getPages().map((p) => {
      const { width, height } = p.getSize();
      return [Math.round(width), Math.round(height)];
    });
    expect(sizes.some((s) => s[0] === 792 && s[1] === 612)).toBe(true);
  }, 120_000);

  it('TOC and Attachment Index page numbers equal actual pages in the published file', async () => {
    const book = await printBook(PRINT_CASES['fb-omm']);
    const a = att('a', await makePdf(2), 2, 'S8-A.pdf');
    const b = att('b', await makePdf(1), 1, 'S8-B.pdf');
    const c = att('c', await makePdf(1), 1, 'S9-C.pdf');
    const mediaMap: MediaMap = {
      ...book.mediaMap,
      s8: { ...emptyMedia(), ...(book.mediaMap.s8 || {}), pdfs: [a, b] },
      s9: { ...emptyMedia(), ...(book.mediaMap.s9 || {}), pdfs: [c] },
    };
    const html = atRevisionDate(() => buildOmDocumentHtml({ ...book, mediaMap }));
    const frame = document.createElement('iframe');
    document.body.appendChild(frame);
    const doc = frame.contentDocument as Document;
    const print = vi.fn();
    const open = vi.spyOn(window, 'open').mockReturnValue({
      document: doc,
      print,
      focus: () => {},
      close: vi.fn(),
      alert: () => {},
    } as unknown as Window);
    try {
      const result = await withoutPrintDelays(() =>
        exportOmPdf(html, printFilename(String(book.ctx.documentNumber)), mediaMap, 'FB', book.sectionOverrides)
      );
      expect(result.packsMerged).toBe(true);
      expect(print).not.toHaveBeenCalled();
      expect(saved.bytes).toHaveLength(1);

      // Rebuild the stamp the exporter uses: text-body section starts + pack splice starts.
      const { writeOmPdfBytes } = await import('@/lib/om-pdf-write');
      const {
        collectOrderedPdfAttachmentsBySection,
        planPackInserts,
        assemblePublishedPdf,
        stampAttachIndexPages,
        stampTocPublishedPages,
        publishedPageForBodyPage,
      } = await import('@/lib/om-pdf-publish');

      const sectionStarts: Record<string, number> = {};
      const bodyBytes = await writeOmPdfBytes(html, 'T', {
        loadSymbolFont: () => Promise.resolve(null),
        onSectionPage: (sec, page) => {
          if (!sectionStarts[sec]) sectionStarts[sec] = page;
        },
      });
      // Converge once like export (stamp TOC+Index, rewrite)
      const packsBySection = collectOrderedPdfAttachmentsBySection(mediaMap);
      let bodyPageCount = (await PDFDocument.load(bodyBytes)).getPageCount();
      let { inserts } = planPackInserts({
        sectionStartPages: { ...sectionStarts },
        bodyPageCount,
        packsBySection,
      });
      let published = await assemblePublishedPdf(bodyBytes, inserts);
      expect(published.ok).toBe(true);
      const host = document.createElement('div');
      host.innerHTML = html;
      stampTocPublishedPages(host, sectionStarts, published.insertPageCounts);
      stampAttachIndexPages(host, published.startPageByPdfId!);

      for (const k of Object.keys(sectionStarts)) delete sectionStarts[k];
      const stampedBytes = await writeOmPdfBytes(host.innerHTML, 'T', {
        loadSymbolFont: () => Promise.resolve(null),
        onSectionPage: (sec, page) => {
          if (!sectionStarts[sec]) sectionStarts[sec] = page;
        },
      });
      bodyPageCount = (await PDFDocument.load(stampedBytes)).getPageCount();
      ({ inserts } = planPackInserts({
        sectionStartPages: { ...sectionStarts },
        bodyPageCount,
        packsBySection,
      }));
      published = await assemblePublishedPdf(stampedBytes, inserts);
      expect(published.ok).toBe(true);
      host.innerHTML = html;
      stampTocPublishedPages(host, sectionStarts, published.insertPageCounts);
      stampAttachIndexPages(host, published.startPageByPdfId!);

      const insertCounts = published.insertPageCounts;

      // TOC: every auto line equals published page of that section start.
      host.querySelectorAll('.om-toc .toc-line').forEach((line) => {
        const sec = line.getAttribute('data-toc-sec') || '';
        const override = (line.getAttribute('data-toc-override') || '').trim();
        if (/^\d+$/.test(override)) return;
        const bodyStart = sectionStarts[sec];
        if (!bodyStart) return;
        const expected = publishedPageForBodyPage(bodyStart, insertCounts);
        const got = Number((line.querySelector('.toc-page')?.textContent || '').trim());
        expect(got, `TOC ${sec}`).toBe(expected);
      });
      // Index: every stamped pack start equals assemblePublishedPdf starts.
      host.querySelectorAll('.om-attach-line[data-pdf-id]').forEach((line) => {
        if (line.getAttribute('data-attach-missing') === '1') return;
        const id = line.getAttribute('data-pdf-id') || '';
        const expected = published.startPageByPdfId![id];
        if (!expected) return;
        const got = Number((line.querySelector('.om-attach-page')?.textContent || '').trim());
        expect(got, `Index ${id}`).toBe(expected);
      });

      // Exported bytes match the converged assemble page count.
      expect((await PDFDocument.load(saved.bytes[0])).getPageCount()).toBe(published.pageCount);
    } finally {
      open.mockRestore();
      frame.remove();
    }
  }, 180_000);
});
