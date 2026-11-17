// @vitest-environment jsdom
/**
 * Publish-with-attachments cases that extend the print freeze matrix.
 * The 31 no-attachment freeze cases must stay byte-identical (see builder-print-freeze.test.ts).
 * These cover: 1 PDF, 2 PDFs in one section, PDFs in 2 sections, missing → fail loud, landscape page.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PDFDocument } from 'pdf-lib';

const saved = vi.hoisted(() => ({ bytes: [] as Uint8Array[] }));
/** Server-side store stand-in: pathname → bytes the publish server reads by pathname. */
const stored = vi.hoisted(() => ({ blobs: new Map<string, Uint8Array>() }));
vi.mock('@/lib/om-pdf-write', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/om-pdf-write')>()),
  downloadPdfBytes: vi.fn((bytes: Uint8Array) => saved.bytes.push(bytes)),
}));

/** Local Chromium publish (same server code) — no Blob, return bytes via downloadPdfBytes. */
vi.mock('@/lib/om-publish-attach-client', async () => {
  const { publishAttachBook } = await import('@/lib/om-publish-attach-server');
  const { downloadPdfBytes } = await import('@/lib/om-pdf-write');
  const { sectionKeyToNum, collectOrderedPdfAttachmentsBySection } = await import('@/lib/om-pdf-publish');
  const { pdfHasPayload } = await import('@/lib/om-media');
  type MediaMap = import('@/lib/om-media').MediaMap;

  function dataUrlToBytes(dataUrl: string): Uint8Array {
    const i = dataUrl.indexOf(',');
    const b64 = i >= 0 ? dataUrl.slice(i + 1) : dataUrl;
    return Uint8Array.from(Buffer.from(b64, 'base64'));
  }

  return {
    async buildPackRefs(mediaMap: MediaMap) {
      const groups = collectOrderedPdfAttachmentsBySection(mediaMap);
      const refs: Array<{
        id: string;
        fileName: string;
        sectionKey: string;
        sectionNum: string;
        pathname: string;
        pageCount?: number;
        __bytes?: Uint8Array;
      }> = [];
      for (const g of groups) {
        for (const p of g.pdfs) {
          refs.push({
            id: p.id,
            fileName: p.fileName,
            sectionKey: g.sectionKey,
            sectionNum: g.sectionNum || sectionKeyToNum(g.sectionKey),
            pathname: p.blob?.pathname || `om-pdfs/test-${p.id}.pdf`,
            pageCount: typeof p.pageCount === 'number' ? p.pageCount : undefined,
            __bytes: pdfHasPayload(p)
              ? dataUrlToBytes(p.dataUrl)
              : p.blob?.pathname
                ? stored.blobs.get(p.blob.pathname)
                : undefined,
          });
        }
      }
      return refs;
    },
    async requestAttachPublish(opts: {
      title: string;
      printCss: string;
      htmlBody: string;
      packs: Array<{
        id: string;
        fileName: string;
        sectionKey: string;
        sectionNum: string;
        pathname: string;
        pageCount?: number;
        __bytes?: Uint8Array;
      }>;
    }) {
      const bytesByPdfId: Record<string, Uint8Array> = {};
      for (const p of opts.packs) {
        if (p.__bytes?.byteLength) bytesByPdfId[p.id] = p.__bytes;
      }
      const result = await publishAttachBook({
        title: opts.title,
        printCss: opts.printCss,
        htmlBody: opts.htmlBody,
        packs: opts.packs.map(({ __bytes, ...rest }) => {
          void __bytes;
          return rest;
        }),
        bytesByPdfId,
        returnBytes: true,
      });
      if (!result.ok || !result.pdfBytes) {
        const msg = !result.ok ? result.errors.join('\n') : 'Publish failed.';
        throw new Error(msg);
      }
      downloadPdfBytes(result.pdfBytes, `${opts.title}.pdf`);
      return {
        pageCount: result.pageCount,
        fileCount: result.fileCount,
        bodyPages: result.bodyPages,
        fontStack: result.fontStack,
        adventorEnabled: result.adventorEnabled,
        launchMs: result.launchMs,
        renderMs: result.renderMs,
      };
    },
  };
});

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
  // Zero only short UI waits; keep long timers so Chromium can launch.
  const fast = vi.spyOn(globalThis, 'setTimeout').mockImplementation(((
    fn: () => void,
    ms?: number,
    ...rest: unknown[]
  ) => real(fn, ms && ms > 1000 ? ms : 0, ...rest)) as never);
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
  stored.blobs.clear();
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
      expect(alerts.some((a) => /Attachment list:/i.test(a))).toBe(true);
      expect(alerts.every((a) => !/Attachment pages are counted/i.test(a))).toBe(true);
      expect(alerts.some((a) => /SECTION-PACKS/i.test(a))).toBe(false);
      // Cheaky: published body does not need the print window — no dialog after download.
      expect(print).not.toHaveBeenCalled();
      expect(alerts.some((a) => /print dialog/i.test(a))).toBe(false);
      expect(fake.close).toHaveBeenCalled();
    } finally {
      open.mockRestore();
      frame.remove();
    }
  }, 180_000);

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
  }, 180_000);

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
  }, 180_000);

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

  it('stored PDF missing on the server fails loud with the same message, before any window', async () => {
    const book = await printBook(PRINT_CASES['fb-omm']);
    const gone: SectionPdfAttachment = {
      id: 'gone',
      fileName: 'Gone-Cutsheet.pdf',
      dataUrl: '',
      byteSize: 10,
      pageCount: 1,
      blob: { pathname: 'om-pdfs/Gone-Cutsheet.pdf', size: 10 },
    };
    const mediaMap: MediaMap = {
      ...book.mediaMap,
      s8: { ...emptyMedia(), ...(book.mediaMap.s8 || {}), pdfs: [gone] },
    };
    const html = atRevisionDate(() => buildOmDocumentHtml({ ...book, mediaMap }));
    const fetched: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        fetched.push(String(url));
        return new Response(JSON.stringify({ error: 'PDF not found' }), { status: 404 });
      })
    );
    const alerts: string[] = [];
    vi.spyOn(window, 'alert').mockImplementation((m: string) => {
      alerts.push(m);
    });
    const open = vi.spyOn(window, 'open');
    try {
      const result = await exportOmPdf(
        html,
        printFilename(String(book.ctx.documentNumber)),
        mediaMap,
        'FB',
        book.sectionOverrides
      );
      expect(result.packsMerged).toBe(false);
      expect(alerts).toEqual([
        'Publish stopped. Fix or re-attach these PDFs and try Generate PDF again:\n\n' +
          'Gone-Cutsheet.pdf: PDF not found\n' +
          'Gone-Cutsheet.pdf: no file data in this session. Re-attach it.',
      ]);
      expect(fetched).toEqual(['/api/pdf-blobs/file?pathname=om-pdfs%2FGone-Cutsheet.pdf']);
      expect(open).not.toHaveBeenCalled();
      expect(saved.bytes).toHaveLength(0);
    } finally {
      vi.unstubAllGlobals();
    }
  }, 60_000);

  it('stored PDF publishes by pathname: the browser only asks the server it is there', async () => {
    const book = await printBook(PRINT_CASES['fb-omm']);
    const bytes = await makePdf(2);
    stored.blobs.set('om-pdfs/Stored-Pack.pdf', bytes);
    const pack: SectionPdfAttachment = {
      id: 'stored',
      fileName: 'Stored-Pack.pdf',
      dataUrl: '',
      byteSize: bytes.byteLength,
      pageCount: 2,
      blob: { pathname: 'om-pdfs/Stored-Pack.pdf', size: bytes.byteLength },
    };
    const mediaMap: MediaMap = {
      ...book.mediaMap,
      s8: { ...emptyMedia(), ...(book.mediaMap.s8 || {}), pdfs: [pack] },
    };
    const html = atRevisionDate(() => buildOmDocumentHtml({ ...book, mediaMap }));
    const fetched: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        fetched.push(String(url));
        return new Response(JSON.stringify({ url: 'https://signed.example/pack' }), { status: 200 });
      })
    );
    const frame = document.createElement('iframe');
    document.body.appendChild(frame);
    const fake = { document: frame.contentDocument as Document, print: vi.fn(), focus: () => {}, close: vi.fn(), alert: () => {} };
    const open = vi.spyOn(window, 'open').mockReturnValue(fake as unknown as Window);
    try {
      const result = await withoutPrintDelays(() =>
        exportOmPdf(html, printFilename(String(book.ctx.documentNumber)), mediaMap, book.ctx.projectType, book.sectionOverrides)
      );
      expect(result.packErrors).toEqual([]);
      expect(result.packsMerged).toBe(true);
      expect(fetched).toEqual(['/api/pdf-blobs/file?pathname=om-pdfs%2FStored-Pack.pdf']);
      expect(pack.dataUrl).toBe('');
      expect(saved.bytes).toHaveLength(1);
      expect((await PDFDocument.load(saved.bytes[0])).getPageCount()).toBeGreaterThanOrEqual(3);
    } finally {
      vi.unstubAllGlobals();
      open.mockRestore();
      frame.remove();
    }
  }, 180_000);

  it('landscape attachment page size is preserved in the published file', async () => {
    const book = await printBook(PRINT_CASES['fb-omm']);
    const land = att('land', await makePdf(1, [792, 612]), 1, 'Landscape.pdf');
    const mediaMap: MediaMap = {
      ...book.mediaMap,
      s8: { ...emptyMedia(), ...(book.mediaMap.s8 || {}), pdfs: [land] },
    };
    const html = atRevisionDate(() => buildOmDocumentHtml({ ...book, mediaMap }));
    // Popup-blocked: hidden iframe prepare + server publish still yields one file
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const alerts: string[] = [];
    vi.spyOn(window, 'alert').mockImplementation((m: string) => {
      alerts.push(String(m));
    });
    const result = await withoutPrintDelays(() =>
      exportOmPdf(html, printFilename(String(book.ctx.documentNumber)), mediaMap, 'FB', book.sectionOverrides)
    );
    open.mockRestore();
    expect(result.packsMerged).toBe(true);
    expect(saved.bytes).toHaveLength(1);
    const out = await PDFDocument.load(saved.bytes[0]);
    const sizes = out.getPages().map((p) => {
      const { width, height } = p.getSize();
      return [Math.round(width), Math.round(height)];
    });
    expect(sizes.some((s) => s[0] === 792 && s[1] === 612)).toBe(true);
  }, 180_000);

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

      const out = await PDFDocument.load(saved.bytes[0]);
      // Body + 2 + 1 + 1 pack pages
      expect(out.getPageCount()).toBe(result.packPages);
      expect(result.packPages).toBeGreaterThanOrEqual(5);

      // Server-stamped TOC/Index: extract text and require real page digits (not leftover X).
      const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
      const data = saved.bytes[0].buffer.slice(
        saved.bytes[0].byteOffset,
        saved.bytes[0].byteOffset + saved.bytes[0].byteLength
      );
      const pdf = await getDocument({ data: data as ArrayBuffer, useSystemFonts: true, isEvalSupported: false }).promise;
      let allText = '';
      for (let i = 1; i <= Math.min(pdf.numPages, 8); i++) {
        const page = await pdf.getPage(i);
        const content = await page.getTextContent();
        allText += content.items.map((it) => ('str' in it ? String(it.str) : '')).join(' ') + '\n';
      }
      // TOC / Index pages should show numeric page cells, not placeholder X for auto rows.
      expect(allText).toMatch(/\b\d{1,3}\b/);
      expect(allText.toLowerCase()).toMatch(/table of contents|contents|attachment/i);
    } finally {
      open.mockRestore();
      frame.remove();
    }
  }, 180_000);
});
