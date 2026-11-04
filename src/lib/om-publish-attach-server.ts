/**
 * Server attach-publish: Chromium of the same branded print HTML + pdf-lib splice.
 * Two-pass TOC/Index from the server's own PDF. No footer page-number stamping.
 * Packs are loaded once into bytesByPdfId and reused across assemble passes.
 */
import { put, issueSignedToken, presignUrl } from '@vercel/blob';
import { JSDOM } from 'jsdom';
import {
  assemblePublishedPdf,
  planPackInserts,
  stampAttachIndexPages,
  stampTocPublishedPages,
} from './om-pdf-publish';
import {
  injectSecMarkers,
  launchPublishBrowser,
  renderHtmlToPdf,
  wrapPrintDocument,
} from './om-chromium-pdf';
import { injectPackSectionEndBreaks } from './om-pack-breaks';
import { sectionStartsFromPdfBytes } from './om-pdf-sec-starts';
import {
  assertPdfByteCap,
  assertPublishHtmlSize,
  assertPublishPageCaps,
} from './om-publish-caps';
import { readBlobBytes } from './pdf-blob-server';
import {
  isValidPdfBlobPathname,
  isValidPublishHtmlPathname,
  OM_PUBLISH_PDF_PREFIX,
  PDF_BLOB_URL_TTL_MS,
  pdfBlobConfigured,
} from './pdf-blob-config';
import type { SectionPdfAttachment } from './om-media';

export type PublishAttachPackRef = {
  id: string;
  fileName: string;
  sectionKey: string;
  sectionNum: string;
  /** Private Blob pathname under om-pdfs/ */
  pathname: string;
  pageCount?: number;
};

export type PublishAttachInput = {
  title: string;
  printCss: string;
  /** Prepared #om-root inner HTML (print DOM after PREPARE steps). */
  htmlBody?: string;
  /** When HTML was uploaded because it exceeded the inline cap. */
  htmlPathname?: string;
  packs: PublishAttachPackRef[];
  origin?: string;
  /**
   * Test/local override: preloaded pack bytes by id. When set, Blob pathnames are not read.
   * Production always leaves this unset so packs load once from Blob.
   */
  bytesByPdfId?: Record<string, Uint8Array>;
  /** When true, skip Blob put and always return pdfBytes (tests / local parity). */
  returnBytes?: boolean;
};

export type PublishAttachOk = {
  ok: true;
  pageCount: number;
  fileCount: number;
  bodyPages: number;
  fontStack: string;
  adventorEnabled: boolean;
  launchMs: number;
  renderMs: number;
  /** Signed download URL when Blob is configured. */
  url?: string;
  expiresAt?: number;
  pathname?: string;
  /** Dev/local fallback when Blob is not configured (may be large). */
  pdfBytes?: Uint8Array;
};

export type PublishAttachFail = { ok: false; errors: string[] };

function stampHtmlBody(
  htmlBody: string,
  sectionStarts: Record<string, number>,
  insertPageCounts: { afterPageIndex: number; pageCount: number }[],
  startPageByPdfId: Record<string, number>
): string {
  const dom = new JSDOM(`<div id="om-root">${htmlBody}</div>`);
  const root = dom.window.document.getElementById('om-root');
  if (!root) throw new Error('Publish stopped. Prepared HTML root is missing.');
  stampTocPublishedPages(root, sectionStarts, insertPageCounts);
  stampAttachIndexPages(root, startPageByPdfId);
  return root.innerHTML;
}

async function loadHtmlBody(input: PublishAttachInput): Promise<string> {
  if (input.htmlPathname) {
    if (!isValidPublishHtmlPathname(input.htmlPathname)) {
      throw new Error('Publish stopped. Invalid print-HTML Blob pathname.');
    }
    const bytes = await readBlobBytes(input.htmlPathname);
    if (!bytes?.byteLength) throw new Error('Publish stopped. Print HTML Blob is missing or empty.');
    assertPublishHtmlSize(bytes.byteLength);
    return Buffer.from(bytes).toString('utf8');
  }
  const html = input.htmlBody || '';
  if (!html || html.length < 20) throw new Error('Publish stopped. Prepared HTML is empty.');
  assertPublishHtmlSize(Buffer.byteLength(html, 'utf8'));
  return html;
}

/** Load each pack once; fail loud on any missing/bad file. */
async function loadPackBytesOnce(
  packs: PublishAttachPackRef[]
): Promise<{ bytesByPdfId: Record<string, Uint8Array>; errors: string[] }> {
  const bytesByPdfId: Record<string, Uint8Array> = {};
  const errors: string[] = [];
  for (const p of packs) {
    try {
      if (!isValidPdfBlobPathname(p.pathname)) {
        throw new Error('Invalid attachment Blob pathname.');
      }
      const bytes = await readBlobBytes(p.pathname);
      if (!bytes?.byteLength) throw new Error('Attachment Blob is missing or empty. Re-attach it.');
      assertPdfByteCap(bytes.byteLength, p.fileName);
      bytesByPdfId[p.id] = bytes;
    } catch (err) {
      errors.push(`${p.fileName}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return { bytesByPdfId, errors };
}

function packsBySectionFromRefs(
  packs: PublishAttachPackRef[]
): { sectionKey: string; sectionNum: string; pdfs: SectionPdfAttachment[] }[] {
  const byKey = new Map<string, { sectionKey: string; sectionNum: string; pdfs: SectionPdfAttachment[] }>();
  for (const p of packs) {
    let g = byKey.get(p.sectionKey);
    if (!g) {
      g = { sectionKey: p.sectionKey, sectionNum: p.sectionNum, pdfs: [] };
      byKey.set(p.sectionKey, g);
    }
    g.pdfs.push({
      id: p.id,
      fileName: p.fileName,
      pageCount: p.pageCount,
      // Placeholder so plan/assemble typing is happy; real bytes come from bytesByPdfId.
      dataUrl: 'data:application/pdf;base64,AA==',
      byteSize: 2,
      blob: { pathname: p.pathname },
    } as SectionPdfAttachment);
  }
  return Array.from(byKey.values());
}

export async function publishAttachBook(input: PublishAttachInput): Promise<PublishAttachOk | PublishAttachFail> {
  const packs = input.packs || [];
  assertPublishPageCaps({ bodyPages: 0, totalPages: 0, packFiles: packs.length });

  let htmlBody: string;
  try {
    htmlBody = await loadHtmlBody(input);
  } catch (err) {
    return { ok: false, errors: [err instanceof Error ? err.message : String(err)] };
  }

  const sectionKeys = Array.from(new Set(packs.map((p) => p.sectionKey).filter(Boolean)));
  htmlBody = injectPackSectionEndBreaks(htmlBody, sectionKeys);
  htmlBody = injectSecMarkers(htmlBody);

  let bytesByPdfId: Record<string, Uint8Array>;
  if (input.bytesByPdfId && Object.keys(input.bytesByPdfId).length) {
    bytesByPdfId = input.bytesByPdfId;
    const missing = packs.filter((p) => !bytesByPdfId[p.id]?.byteLength);
    if (missing.length) {
      return {
        ok: false,
        errors: missing.map((p) => `${p.fileName}: no file data in this session. Re-attach it.`),
      };
    }
  } else {
    const loaded = await loadPackBytesOnce(packs);
    if (loaded.errors.length) return { ok: false, errors: loaded.errors };
    bytesByPdfId = loaded.bytesByPdfId;
  }

  const packsBySection = packsBySectionFromRefs(packs);
  const { browser, launchMs } = await launchPublishBrowser();
  let renderMs = 0;
  let fontStack = "'Century Gothic', CenturyGothic, sans-serif";
  let adventorEnabled = false;

  try {
    const runPass = async (body: string) => {
      const doc = wrapPrintDocument({
        title: input.title,
        printCss: input.printCss,
        bodyHtml: body,
        origin: input.origin,
      });
      const rendered = await renderHtmlToPdf({ htmlDocument: doc, browser });
      renderMs += rendered.renderMs;
      fontStack = rendered.fontStack;
      adventorEnabled = rendered.adventorEnabled;
      return rendered;
    };

    // Pass 1: draft TOC/Index → measure section starts from server PDF → plan + assemble.
    let pass = await runPass(htmlBody);
    let sectionStarts = await sectionStartsFromPdfBytes(pass.bytes);
    let { inserts } = planPackInserts({
      sectionStartPages: sectionStarts,
      bodyPageCount: pass.pageCount,
      packsBySection,
    });
    let published = await assemblePublishedPdf(pass.bytes, inserts, bytesByPdfId);
    if (!published.ok || !published.bytes) {
      return { ok: false, errors: published.errors.length ? published.errors : ['Publish failed.'] };
    }

    // Pass 2 (+ optional converge): stamp TOC/Index from server's own pages, re-render, reassemble.
    let stamped = '';
    for (let i = 0; i < 3; i++) {
      const nextHtml = stampHtmlBody(
        htmlBody,
        sectionStarts,
        published.insertPageCounts,
        published.startPageByPdfId
      );
      if (nextHtml === stamped) break;
      stamped = nextHtml;
      const marked = injectSecMarkers(injectPackSectionEndBreaks(stamped, sectionKeys));
      pass = await runPass(marked);
      sectionStarts = await sectionStartsFromPdfBytes(pass.bytes);
      ({ inserts } = planPackInserts({
        sectionStartPages: sectionStarts,
        bodyPageCount: pass.pageCount,
        packsBySection,
      }));
      published = await assemblePublishedPdf(pass.bytes, inserts, bytesByPdfId);
      if (!published.ok || !published.bytes) {
        return { ok: false, errors: published.errors.length ? published.errors : ['Publish failed.'] };
      }
    }

    assertPublishPageCaps({
      bodyPages: pass.pageCount,
      totalPages: published.pageCount,
      packFiles: packs.length,
    });
    assertPdfByteCap(published.bytes!.byteLength, 'Published PDF');

    const fileCount = packs.length;
    let url: string | undefined;
    let expiresAt: number | undefined;
    let outPath: string | undefined;
    let pdfBytes: Uint8Array | undefined = published.bytes;

    if (!input.returnBytes && pdfBlobConfigured()) {
      const safe = (input.title || 'book').replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 80);
      const pathname = `${OM_PUBLISH_PDF_PREFIX}${safe}-${Date.now()}.pdf`;
      const stored = await put(pathname, Buffer.from(published.bytes!), {
        access: 'private',
        contentType: 'application/pdf',
        addRandomSuffix: true,
      });
      outPath = stored.pathname;
      const validUntil = Date.now() + PDF_BLOB_URL_TTL_MS;
      const token = await issueSignedToken({
        pathname: outPath,
        operations: ['get'],
        validUntil,
      });
      const { presignedUrl } = await presignUrl(token, {
        operation: 'get',
        pathname: outPath,
        access: 'private',
        validUntil,
      });
      url = presignedUrl;
      expiresAt = validUntil;
      pdfBytes = undefined;
    }

        return {
      ok: true,
      pageCount: published.pageCount,
      fileCount,
      bodyPages: pass.pageCount,
      fontStack,
      adventorEnabled,
      launchMs,
      renderMs,
      url,
      expiresAt,
      pathname: outPath,
      pdfBytes,
    };
  } catch (err) {
    return { ok: false, errors: [err instanceof Error ? err.message : String(err)] };
  } finally {
    try {
      await browser.close();
    } catch {
      /* ignore */
    }
  }
}
