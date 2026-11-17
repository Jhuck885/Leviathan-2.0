/**
 * One-file Publish: splice each section's attached PDFs into the body PDF after
 * that section's last body page (pdfs[] order). Shared by every template — no
 * per-division branches. Fail loud: any unreadable attachment aborts the whole
 * publish (never a PDF silently missing a pack).
 */
import { PDFDocument, PDFName, PDFNumber } from 'pdf-lib';
import {
  PDF_PACK_SECTION_IDS,
  getMedia,
  pdfHasPayload,
  pdfIsAvailable,
  type MediaMap,
  type SectionPdfAttachment,
} from './om-media';
import { packPageCount } from './om-toc-paginate';
import { compareSectionNums } from './om-section-numbering';

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const i = dataUrl.indexOf(',');
  const b64 = i >= 0 ? dataUrl.slice(i + 1) : dataUrl;
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let n = 0; n < bin.length; n++) out[n] = bin.charCodeAt(n);
  return out;
}

/** Section key → display section number used by data-sec / TOC (e.g. s8 → "8"). */
export function sectionKeyToNum(sectionKey: string): string {
  const m = String(sectionKey || '').match(/^s(\d+(?:_\d+)*)$/);
  if (m) return m[1].replace(/_/g, '.');
  return String(sectionKey || '').trim();
}


/** Every pdf listed on the book (including ones with no session bytes). Used to fail loud. */
export function collectDeclaredPdfAttachments(mediaMap: MediaMap): SectionPdfAttachment[] {
  const out: SectionPdfAttachment[] = [];
  const seen = new Set<string>();
  const add = (key: string) => {
    (getMedia(mediaMap, key).pdfs || []).forEach((p) => {
      if (seen.has(p.id)) return;
      seen.add(p.id);
      out.push(p);
    });
  };
  PDF_PACK_SECTION_IDS.forEach(add);
  Object.keys(mediaMap || {}).forEach((key) => {
    if ((PDF_PACK_SECTION_IDS as readonly string[]).includes(key)) return;
    add(key);
  });
  return out;
}

/**
 * Attachments grouped by section, in pack-section order then remaining keys.
 * Only pdfs with session bytes or a stored file; duplicates by id skipped (first wins).
 */
export function collectOrderedPdfAttachmentsBySection(
  mediaMap: MediaMap
): { sectionKey: string; sectionNum: string; pdfs: SectionPdfAttachment[] }[] {
  const out: { sectionKey: string; sectionNum: string; pdfs: SectionPdfAttachment[] }[] = [];
  const seen = new Set<string>();
  const add = (key: string) => {
    const pdfs: SectionPdfAttachment[] = [];
    (getMedia(mediaMap, key).pdfs || []).forEach((p) => {
      if (seen.has(p.id) || !pdfIsAvailable(p)) return;
      seen.add(p.id);
      pdfs.push(p);
    });
    if (pdfs.length) out.push({ sectionKey: key, sectionNum: sectionKeyToNum(key), pdfs });
  };
  PDF_PACK_SECTION_IDS.forEach(add);
  Object.keys(mediaMap || {}).forEach((key) => {
    if ((PDF_PACK_SECTION_IDS as readonly string[]).includes(key)) return;
    add(key);
  });
  return out;
}

export type PackInsert = {
  /** 0-based index in the BODY pdf: packs go after this page. */
  afterPageIndex: number;
  sectionKey: string;
  pdfs: SectionPdfAttachment[];
};

/**
 * Where each pack block splices into the body, and the 1-based published start
 * page of every attached PDF (after splice). `sectionStartPages` are BODY pages
 * from measure (data-sec → page), before packs are inserted.
 */
export function planPackInserts(opts: {
  sectionStartPages: Record<string, number>;
  bodyPageCount: number;
  packsBySection: { sectionKey: string; sectionNum: string; pdfs: SectionPdfAttachment[] }[];
}): { inserts: PackInsert[]; startPageByPdfId: Record<string, number>; packPageTotal: number } {
  const bodyPageCount = Math.max(0, Math.floor(opts.bodyPageCount));
  const packs = opts.packsBySection.filter((s) => s.pdfs.length > 0);
  // Order pack sections by where their heading falls in the body (then by section num).
  const ranked = packs
    .map((s) => {
      const start =
        opts.sectionStartPages[s.sectionNum] ||
        opts.sectionStartPages[s.sectionKey] ||
        opts.sectionStartPages[sectionKeyToNum(s.sectionKey)] ||
        0;
      return { ...s, start };
    })
    .sort((a, b) => {
      if (a.start && b.start && a.start !== b.start) return a.start - b.start;
      if (a.start && !b.start) return -1;
      if (!a.start && b.start) return 1;
      return compareSectionNums(a.sectionNum, b.sectionNum);
    });

  const unresolved = ranked.filter((s) => !(s.start > 0));
  if (unresolved.length) {
    const labels = unresolved.map((s) => s.sectionNum || s.sectionKey).join(', ');
    throw new Error(
      `Publish stopped. Could not find section ${labels} in the branded body to place attachments. ` +
        `Never append packs at the end when the placement anchor is missing.`
    );
  }

  const inserts: PackInsert[] = [];
  const startPageByPdfId: Record<string, number> = {};
  let packsBefore = 0;
  let packPageTotal = 0;

  for (let i = 0; i < ranked.length; i++) {
    const cur = ranked[i];
    // Body page (1-based) where this section ends = page before the next section
    // heading of ANY kind (not only the next section that has attachments).
    // Using the next pack-bearing section alone deferred packs past intervening
    // headings (e.g. s6 pack printed after 7.0/8.0 when only s6+s9 had packs).
    let sectionEndBody = 0;
    {
      const later = Object.entries(opts.sectionStartPages)
        .filter(([, p]) => p > cur.start)
        .sort((a, b) => a[1] - b[1]);
      if (later.length) sectionEndBody = Math.max(1, later[0][1] - 1);
      else sectionEndBody = bodyPageCount;
    }
    if (!(sectionEndBody > 0) || sectionEndBody < cur.start) {
      throw new Error(
        `Publish stopped. Could not resolve the end page for section ${cur.sectionNum || cur.sectionKey} ` +
          `to place attachments (start=${cur.start}, end=${sectionEndBody}, bodyPages=${bodyPageCount}).`
      );
    }
    if (bodyPageCount < 1) {
      throw new Error('Publish stopped. Branded body has no pages.');
    }
    const afterPageIndex = Math.min(bodyPageCount - 1, Math.max(0, sectionEndBody - 1));

    inserts.push({ afterPageIndex, sectionKey: cur.sectionKey, pdfs: cur.pdfs });

    // Published start of first pack page = body pages through sectionEnd + packs already inserted + 1.
    let published = sectionEndBody + packsBefore + 1;
    for (const p of cur.pdfs) {
      const n = packPageCount(p) ?? 0;
      startPageByPdfId[p.id] = published;
      // pageCount may be unknown until load; assemblePublishedPdf refreshes from real pages.
      const step = n > 0 ? n : 1;
      published += step;
      packsBefore += step;
      packPageTotal += step;
    }
  }

  return { inserts, startPageByPdfId, packPageTotal };
}

export type PublishResult = {
  ok: boolean;
  bytes?: Uint8Array;
  pageCount: number;
  fileCount: number;
  errors: string[];
  /** 1-based published start page per pdf id (real counts after load). */
  startPageByPdfId: Record<string, number>;
  /** Real pack page counts per insert, same order/keys as planned inserts (after load). */
  insertPageCounts: { afterPageIndex: number; pageCount: number }[];
};

/**
 * Build the published PDF: body pages with each section's packs spliced after that
 * section's last body page. Preserves original pack page sizes (letter, landscape,
 * odd sizes). Any load/parse failure fails the whole publish.
 */
export async function assemblePublishedPdf(
  bodyBytes: Uint8Array,
  inserts: PackInsert[],
  /** Preloaded pack bytes by attachment id — load each pack once; skips dataUrl decode. */
  bytesByPdfId?: Record<string, Uint8Array>
): Promise<PublishResult> {
  const errors: string[] = [];
  const startPageByPdfId: Record<string, number> = {};

  if (!bodyBytes?.byteLength) {
    return {
      ok: false,
      pageCount: 0,
      fileCount: 0,
      errors: ['Book body PDF is empty.'],
      startPageByPdfId,
      insertPageCounts: [],
    };
  }

  let body: PDFDocument;
  try {
    body = await PDFDocument.load(bodyBytes, { ignoreEncryption: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      pageCount: 0,
      fileCount: 0,
      errors: [`Book body PDF could not be read: ${msg}`],
      startPageByPdfId,
      insertPageCounts: [],
    };
  }

  const bodyCount = body.getPageCount();
  if (bodyCount < 1) {
    return {
      ok: false,
      pageCount: 0,
      fileCount: 0,
      errors: ['Book body PDF has no pages.'],
      startPageByPdfId,
      insertPageCounts: [],
    };
  }

  // Validate every pack up front (fail loud — no partial publish).
  type Ready = { insert: PackInsert; loaded: { att: SectionPdfAttachment; src: PDFDocument; indices: number[] }[] };
  const ready: Ready[] = [];
  let fileCount = 0;
  for (const ins of inserts) {
    const loaded: Ready['loaded'] = [];
    for (const att of ins.pdfs) {
      fileCount += 1;
      try {
        const pre = bytesByPdfId?.[att.id];
        let bytes: Uint8Array;
        if (pre && pre.byteLength) {
          bytes = pre;
        } else {
          if (!pdfHasPayload(att)) throw new Error('No file data in this session. Re-attach it.');
          bytes = dataUrlToUint8Array(att.dataUrl!);
        }
        const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
        if (src.isEncrypted) {
          throw new Error(
            'PDF is encrypted or password-protected. Save an unprotected copy and re-attach it.'
          );
        }
        const indices = src.getPageIndices();
        const declared = src.catalog.Pages().lookupMaybe(PDFName.of('Count'), PDFNumber)?.asNumber();
        if (declared !== undefined && declared !== indices.length) {
          throw new Error(
            `PDF looks truncated or damaged: ${indices.length} of ${declared} pages could be read. Re-export the file and re-attach it.`
          );
        }
        if (!indices.length) throw new Error('PDF has no pages.');
        loaded.push({ att, src, indices });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(`${att.fileName}: ${msg}`);
      }
    }
    ready.push({ insert: ins, loaded });
  }

  if (errors.length) {
    return { ok: false, pageCount: 0, fileCount, errors, startPageByPdfId, insertPageCounts: [] };
  }

  const out = await PDFDocument.create();
  const bodyPages = await out.copyPages(body, body.getPageIndices());
  const sorted = [...ready].sort((a, b) => a.insert.afterPageIndex - b.insert.afterPageIndex);

  let bodyIdx = 0;
  let publishedPage = 1;
  const insertPageCounts: { afterPageIndex: number; pageCount: number }[] = [];
  for (const block of sorted) {
    const after = Math.min(bodyCount - 1, Math.max(-1, block.insert.afterPageIndex));
    while (bodyIdx <= after) {
      out.addPage(bodyPages[bodyIdx++]);
      publishedPage += 1;
    }
    let packPages = 0;
    for (const { att, src, indices } of block.loaded) {
      startPageByPdfId[att.id] = publishedPage;
      const copied = await out.copyPages(src, indices);
      copied.forEach((p) => out.addPage(p));
      publishedPage += indices.length;
      packPages += indices.length;
    }
    insertPageCounts.push({ afterPageIndex: block.insert.afterPageIndex, pageCount: packPages });
  }
  while (bodyIdx < bodyPages.length) {
    out.addPage(bodyPages[bodyIdx++]);
    publishedPage += 1;
  }

  const saved = await out.save();
  return {
    ok: true,
    bytes: saved,
    pageCount: publishedPage - 1,
    fileCount,
    errors,
    startPageByPdfId,
    insertPageCounts,
  };
}


/**
 * Map a 1-based BODY page to its 1-based page in the published file after packs
 * are spliced (packs whose afterPageIndex is strictly before this body page).
 */
export function publishedPageForBodyPage(
  bodyPage: number,
  inserts: { afterPageIndex: number; pageCount: number }[]
): number {
  const p = Math.max(1, Math.floor(bodyPage));
  let extra = 0;
  for (const ins of inserts) {
    if (ins.afterPageIndex < p - 1) extra += Math.max(0, ins.pageCount);
  }
  return p + extra;
}

/**
 * Stamp TOC page cells from text-body section starts + the same pack inserts the
 * published file uses. Does not use data-pdf-before (that over-counts when a later
 * section heading shares the body page where an earlier pack section ends).
 * Hand overrides (data-toc-override digits) stay.
 */
export function stampTocPublishedPages(
  root: HTMLElement,
  sectionStartPages: Record<string, number>,
  inserts: { afterPageIndex: number; pageCount: number }[]
): void {
  const lines = Array.from(root.querySelectorAll('.om-toc .toc-line'));
  const starts = Object.values(sectionStartPages).filter((n) => n > 0);
  let prev = starts.length ? Math.min(...starts) : 1;
  lines.forEach((line) => {
    const key = line.getAttribute('data-toc-sec') || '';
    const override = (line.getAttribute('data-toc-override') || '').trim();
    const body =
      sectionStartPages[key] ||
      sectionStartPages[key.replace(/\./g, '_')] ||
      0;
    let n = prev;
    if (/^\d+$/.test(override)) n = parseInt(override, 10);
    else if (body > 0) n = publishedPageForBodyPage(body, inserts);
    const pageEl = line.querySelector('.toc-page');
    if (pageEl) pageEl.textContent = String(n);
    prev = n;
  });
}

/**
 * Stamp Attachment Index page cells from published start pages.
 * Hand overrides (anything other than X/?) stay; missing rows keep '?'.
 */
export function stampAttachIndexPages(
  root: HTMLElement,
  startPageByPdfId: Record<string, number>
): void {
  root.querySelectorAll('.om-attach-line[data-pdf-id]').forEach((line) => {
    const id = line.getAttribute('data-pdf-id') || '';
    if (!id) return;
    const pageEl = line.querySelector('.om-attach-page');
    if (!pageEl) return;
    if (line.getAttribute('data-attach-missing') === '1') {
      // Designer: missing keeps '?' unless the user typed a hand page.
      const cur = (pageEl.textContent || '').trim();
      if (!cur || cur === 'X') pageEl.textContent = '?';
      return;
    }
    const cur = (pageEl.textContent || '').trim();
    if (cur && cur !== 'X' && cur !== '?') return; // hand override
    const n = startPageByPdfId[id];
    if (n && n > 0) pageEl.textContent = String(n);
  });
}

/**
 * List every attachment that cannot be published: no session bytes and no stored file
 * (e.g. an imported book listing a PDF), or a stored file the server check rejected.
 */
export function listUnpublishableAttachments(
  attachments: SectionPdfAttachment[],
  checkErrors: string[] = [],
  failedIds: ReadonlySet<string> = new Set()
): string[] {
  const errors = [...checkErrors];
  attachments.forEach((p) => {
    // A stored file the check rejected is already listed with the server's reason.
    const reported = failedIds.has(p.id) && checkErrors.some((e) => e.startsWith(`${p.fileName}: `));
    if ((!pdfIsAvailable(p) || failedIds.has(p.id)) && !reported) {
      errors.push(`${p.fileName}: no file data in this session. Re-attach it.`);
    }
  });
  return errors;
}

