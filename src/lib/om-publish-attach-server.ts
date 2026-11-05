/**
 * Server attach-publish: Chromium of the same branded print HTML + pdf-lib splice.
 * Two-pass TOC/Index from the server's own PDF. No footer page-number stamping.
 * Packs are loaded once into bytesByPdfId and reused across assemble passes.
 */
import { put, issueSignedToken, presignUrl, del } from '@vercel/blob';
import { JSDOM } from 'jsdom';
import {
  assemblePublishedPdf,
  planPackInserts,
  stampAttachIndexPages,
  stampTocPublishedPages,
} from './om-pdf-publish';
import {
  injectSecMarkers,
  stripSecMarkersFromHtml,
  newOmsecPublishNonce,
  isOmsecNonceMarkerToken,
  launchPublishBrowser,
  renderHtmlToPdf,
  wrapPrintDocument,
} from './om-chromium-pdf';
import { injectPackSectionEndBreaks } from './om-pack-breaks';
import { pdfTextByPage, sectionStartsFromPdfBytes } from './om-pdf-sec-starts';
import { sectionAnchorPage } from './om-publish-page-map';
import {
  assertPdfByteCap,
  assertPublishHtmlSize,
  assertPublishPageCaps,
  PublishByteBudget,
  withPublishDeadline,
  isPublishDeadlineError,
} from './om-publish-caps';
import { readBlobBytes } from './pdf-blob-server';
import {
  isValidPdfBlobPathname,
  isValidPublishHtmlPathname,
  isValidPublishPdfPathname,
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


/**
 * Chrome / Generate PDF always runs prepareOmPrintDocument (om-print-shell thead
 * running header) before print. Attach-publish must match when the client sent
 * raw buildOmDocumentHtml without that shell.
 */
export async function ensurePreparedPrintHtml(htmlBody: string, projectType?: string): Promise<string> {
  if (/\bom-print-shell\b/.test(htmlBody)) return htmlBody;
  // Dynamic import avoids cycle: this module → om-pdf-export → om-publish-attach-client
  // (vitest mock factory for attach-publish loads this module while initializing).
  const { prepareOmPrintDocument } = await import('./om-pdf-export');
  const dom = new JSDOM(
    `<!DOCTYPE html><html><head></head><body><div id="om-root">${htmlBody}</div></body></html>`
  );
  prepareOmPrintDocument(dom.window.document, projectType);
  const root = dom.window.document.getElementById('om-root');
  if (!root) throw new Error('Publish stopped. Prepared HTML root is missing.');
  return root.innerHTML;
}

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

async function loadHtmlBody(
  input: PublishAttachInput,
  budget: PublishByteBudget
): Promise<string> {
  if (input.htmlPathname) {
    if (!isValidPublishHtmlPathname(input.htmlPathname)) {
      throw new Error('Publish stopped. Invalid print-HTML Blob pathname.');
    }
    const bytes = await readBlobBytes(input.htmlPathname);
    if (!bytes?.byteLength) throw new Error('Publish stopped. Print HTML Blob is missing or empty.');
    assertPublishHtmlSize(bytes.byteLength);
    budget.add(bytes.byteLength, 'Print HTML');
    return Buffer.from(bytes).toString('utf8');
  }
  const html = input.htmlBody || '';
  if (!html || html.length < 20) throw new Error('Publish stopped. Prepared HTML is empty.');
  const byteLength = Buffer.byteLength(html, 'utf8');
  assertPublishHtmlSize(byteLength);
  budget.add(byteLength, 'Print HTML');
  return html;
}

/** Load each pack once; fail loud on any missing/bad file. */
async function loadPackBytesOnce(
  packs: PublishAttachPackRef[],
  budget: PublishByteBudget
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
      budget.add(bytes.byteLength, p.fileName);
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

/** Delete a temporary print-HTML blob only (om-publish-html/). Never library/ or om-pdfs/. */
export async function deletePublishHtmlBlob(pathname: string | undefined): Promise<void> {
  if (!pathname || !isValidPublishHtmlPathname(pathname)) return;
  if (!pdfBlobConfigured()) return;
  try {
    await del(pathname);
  } catch (err) {
    console.warn('[om-publish] print-HTML blob cleanup failed', pathname, err);
  }
}

/**
 * Cleanup path for finished attach-publish PDFs under om-published/ only.
 * Refuses in production (VERCEL_ENV=production). Never touches library/ or om-pdfs/.
 */
export async function cleanupPublishedPdfBlob(pathname: string): Promise<{ ok: boolean; error?: string }> {
  if (process.env.VERCEL_ENV === 'production' || process.env.NODE_ENV === 'production') {
    return { ok: false, error: 'Published PDF cleanup is disabled in production.' };
  }
  if (!isValidPublishPdfPathname(pathname)) {
    return { ok: false, error: 'Invalid published PDF pathname.' };
  }
  if (!pdfBlobConfigured()) {
    return { ok: false, error: 'Blob is not configured.' };
  }
  try {
    await del(pathname);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

async function publishAttachBookInner(
  input: PublishAttachInput,
  browserRef?: { current: { close: () => Promise<void> } | null }
): Promise<PublishAttachOk | PublishAttachFail> {
  const packs = input.packs || [];
  assertPublishPageCaps({ bodyPages: 0, totalPages: 0, packFiles: packs.length });
  const budget = new PublishByteBudget();

  let htmlBody: string;
  try {
    htmlBody = await loadHtmlBody(input, budget);
  } catch (err) {
    return { ok: false, errors: [err instanceof Error ? err.message : String(err)] };
  }

  // Match Chrome print: install om-print-shell running header when the client
  // sent raw HTML (evidence / non-prepared callers). Prepared UI HTML is left alone.
  try {
    const typeGuess = /MCI[\u2013\u2014-]([A-Z]{2,3})/i.exec(input.title || '')?.[1];
    htmlBody = await ensurePreparedPrintHtml(htmlBody, typeGuess);
  } catch (err) {
    return { ok: false, errors: [err instanceof Error ? err.message : String(err)] };
  }

  const sectionKeys = Array.from(new Set(packs.map((p) => p.sectionKey).filter(Boolean)));
  htmlBody = injectPackSectionEndBreaks(htmlBody, sectionKeys);
  // Per-publish crypto nonce — page map + strip match only these spans.
  const omsecNonce = newOmsecPublishNonce();
  htmlBody = injectSecMarkers(htmlBody, omsecNonce);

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
    for (const p of packs) {
      try {
        assertPdfByteCap(bytesByPdfId[p.id].byteLength, p.fileName);
        budget.add(bytesByPdfId[p.id].byteLength, p.fileName);
      } catch (err) {
        return { ok: false, errors: [err instanceof Error ? err.message : String(err)] };
      }
    }
  } else {
    const loaded = await loadPackBytesOnce(packs, budget);
    if (loaded.errors.length) return { ok: false, errors: loaded.errors };
    bytesByPdfId = loaded.bytesByPdfId;
  }

  const packsBySection = packsBySectionFromRefs(packs);
  let browser: Awaited<ReturnType<typeof launchPublishBrowser>>['browser'];
  let launchMs = 0;
  try {
    const launched = await launchPublishBrowser();
    browser = launched.browser;
    launchMs = launched.launchMs;
    if (browserRef) browserRef.current = browser;
  } catch (err) {
    return { ok: false, errors: [err instanceof Error ? err.message : String(err)] };
  }

  let renderMs = 0;
  let fontStack = "'Century Gothic', CenturyGothic, sans-serif";
  let adventorEnabled = false;

  try {
    const runPass = async (body: string) => {
      const doc = wrapPrintDocument({
        title: input.title,
        printCss: input.printCss,
        bodyHtml: body,
      });
      const rendered = await renderHtmlToPdf({ htmlDocument: doc, browser });
      renderMs += rendered.renderMs;
      fontStack = rendered.fontStack;
      adventorEnabled = rendered.adventorEnabled;
      return rendered;
    };

    // Pass 1: draft TOC/Index → measure section starts from server PDF → plan + assemble.
    let pass = await runPass(htmlBody);
    let sectionStarts = await sectionStartsFromPdfBytes(pass.bytes, omsecNonce);
    let inserts;
    try {
      ({ inserts } = planPackInserts({
        sectionStartPages: sectionStarts,
        bodyPageCount: pass.pageCount,
        packsBySection,
      }));
    } catch (err) {
      return { ok: false, errors: [err instanceof Error ? err.message : String(err)] };
    }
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
      const marked = injectSecMarkers(injectPackSectionEndBreaks(stamped, sectionKeys), omsecNonce);
      pass = await runPass(marked);
      sectionStarts = await sectionStartsFromPdfBytes(pass.bytes, omsecNonce);
      try {
        ({ inserts } = planPackInserts({
          sectionStartPages: sectionStarts,
          bodyPageCount: pass.pageCount,
          packsBySection,
        }));
      } catch (err) {
        return { ok: false, errors: [err instanceof Error ? err.message : String(err)] };
      }
      published = await assemblePublishedPdf(pass.bytes, inserts, bytesByPdfId);
      if (!published.ok || !published.bytes) {
        return { ok: false, errors: published.errors.length ? published.errors : ['Publish failed.'] };
      }
    }

    // Strip nonce-scoped markers from the deliverable once the page map is built:
    // re-render stamped HTML without markers, keep inserts from the marked pass so
    // splice anchors / TOC / Index digits stay put. Fail loud if body page count
    // or any section start page moves. Bare / wrong-nonce [[OMSEC:…]] user text is preserved.
    const markedBodyPages = pass.pageCount;
    const markedSectionStarts = { ...sectionStarts };
    const cleanSource = stamped || htmlBody;
    const cleanHtml = injectPackSectionEndBreaks(
      stripSecMarkersFromHtml(cleanSource, omsecNonce),
      sectionKeys
    );
    pass = await runPass(cleanHtml);
    if (pass.pageCount !== markedBodyPages) {
      return {
        ok: false,
        errors: [
          `Publish stopped. Removing section map markers changed the body page count ` +
            `(${markedBodyPages} → ${pass.pageCount}). Retry Generate PDF.`,
        ],
      };
    }
    {
      // Clean PDF has no real markers — never scan for nonce-shaped user text.
      // Compare against the real-nonce page map via print headings only, walking
      // majors in order so a later "see 9.0" xref cannot steal §9's start page.
      const cleanPages = await pdfTextByPage(pass.bytes);
      const moved: string[] = [];
      const majors = Object.keys(markedSectionStarts)
        .filter((k) => /^\d+$/.test(k))
        .sort((a, b) => Number(a) - Number(b));
      let afterPage = 1;
      for (const key of majors) {
        const markedPage = markedSectionStarts[key]!;
        const cleanPage = sectionAnchorPage(cleanPages, key, undefined, { afterPage });
        if (cleanPage !== markedPage) {
          moved.push(`§${key}: marked p${markedPage} → clean p${cleanPage}`);
        }
        if (cleanPage > 0) afterPage = cleanPage;
        else if (markedPage > 0) afterPage = markedPage;
      }
      if (moved.length) {
        return {
          ok: false,
          errors: [
            `Publish stopped. Removing section map markers moved section start pages ` +
              `(${moved.join('; ')}). Retry Generate PDF.`,
          ],
        };
      }
    }
    published = await assemblePublishedPdf(pass.bytes, inserts, bytesByPdfId);
    if (!published.ok || !published.bytes) {
      return { ok: false, errors: published.errors.length ? published.errors : ['Publish failed.'] };
    }
    {
      const pages = await pdfTextByPage(published.bytes);
      const leaked = pages.some((t) => isOmsecNonceMarkerToken(t, omsecNonce));
      if (leaked) {
        return {
          ok: false,
          errors: ['Publish stopped. Section map markers remained in the published PDF text layer.'],
        };
      }
    }

    assertPublishPageCaps({
      bodyPages: pass.pageCount,
      totalPages: published.pageCount,
      packFiles: packs.length,
    });
    assertPdfByteCap(published.bytes!.byteLength, 'Published PDF');
    budget.add(published.bytes!.byteLength, 'Published PDF');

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
    if (browserRef) browserRef.current = null;
    try {
      await browser!.close();
    } catch {
      /* ignore */
    }
  }
}

export async function publishAttachBook(
  input: PublishAttachInput
): Promise<PublishAttachOk | PublishAttachFail> {
  const browserRef: { current: { close: () => Promise<void> } | null } = { current: null };
  try {
    return await withPublishDeadline(
      publishAttachBookInner(input, browserRef),
      undefined,
      async () => {
        const b = browserRef.current;
        browserRef.current = null;
        if (b) {
          try {
            await b.close();
          } catch {
            /* ignore */
          }
        }
      }
    );
  } catch (err) {
    // Deadline (and unexpected throws): fail-loud object, not an uncaught 500.
    const msg = err instanceof Error ? err.message : String(err);
    if (!isPublishDeadlineError(err)) {
      console.error('[om-publish] publishAttachBook', err);
    }
    return { ok: false, errors: [msg] };
  } finally {
    // Always attempt to drop the temporary print-HTML upload (never om-pdfs/ / library/).
    await deletePublishHtmlBlob(input.htmlPathname);
  }
}
