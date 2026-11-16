// Navigation pane, Pages tab: lays the book out as it prints, off screen, for the page thumbnails.
//
// The print DOM is built in a hidden, script-less iframe with the steps Generate PDF runs in its
// print window (om-pdf-export exportOmPdf), in the same order, then measured with the print
// pagination (measurePrintPages). The print path itself is only imported and called, never
// changed: the printed book and the PDF do not depend on anything here.
// Keep PRINT_STEPS in step with exportOmPdf: a test reads both and fails when they drift.

import { buildPrintCss, prepareOmPrintDocument } from './om-pdf-export';
import { bodyPxFromHtml } from './om-body-typo';
import { brandTableBlue, brandPageRule, isWetProject } from './brand-logos';
import { applyMeasuredTocPages } from './om-toc-paginate';
import { repeatMergedCellsAtPageBreaks } from './om-print-merge';
import { isMntFilterExport, pruneMntResiduals, restorePsFromMntBleed } from './om-mnt-prune';
import { paintLevel1BrandBlue, paintOmTextColors } from './om-level1-color';
import { brandHeadingColor } from './brand-logos';
import { sanitizePrintForAcrobat } from './om-print-acrobat';
import { measurePrintPages, releaseOversizedRows } from './om-print-pages';
import { collapseSpillBeforeBreaks } from './om-print-break-spill';
import { displayDocNumber, isPlaceholderDocNumber } from './om-unnumbered';
import { buildPageModel, clonePage, printedCssText, printSheets, type PageModel } from './om-page-thumbs';

/** exportOmPdf's print-window steps, in order (pinned against om-pdf-export.ts by a test). */
export const PRINT_STEPS = [
  'pruneMntResiduals|restorePsFromMntBleed',
  'prepareOmPrintDocument',
  'paintLevel1BrandBlue',
  'paintOmTextColors',
  'sanitizePrintForAcrobat',
  'releaseOversizedRows',
  'collapseSpillBeforeBreaks',
  'repeatMergedCellsAtPageBreaks',
  'applyMeasuredTocPages',
  'repeatMergedCellsAtPageBreaks',
] as const;

/** The file name Generate PDF passes to exportOmPdf (OmBuilder generatePdf); it can switch the MNT prune on. */
export function printFilename(documentNumber: string | null | undefined): string {
  const n = String(documentNumber || '');
  return `${(displayDocNumber(n) || (isPlaceholderDocNumber(n) ? 'OM-Unnumbered' : 'OM')).replace(/[^a-zA-Z0-9._\-\u2013\u2014 ]/g, '_')}.pdf`;
}

/** Same as om-pdf-export's resolveProjectType (not exported there). */
export function resolvePrintProjectType(projectType: string | undefined, filename: string, htmlBody: string): string {
  const explicit = (projectType || '').trim().toUpperCase();
  if (explicit === 'TRT' || explicit === 'PS' || explicit === 'FB' || explicit === 'CP') return explicit;
  for (const src of [filename, htmlBody.slice(0, 8000)]) {
    const m = src.match(/MCI[\u2013\u2014-]([A-Z]{2,3})/i);
    if (m) return m[1].toUpperCase();
  }
  return explicit || 'PS';
}

function absolutize(html: string): string {
  const origin = window.location.origin;
  return html.replace(/(src=["'])(\/(?:branding|om-presets)\/[^"']+)(["'])/g, `$1${origin}$2$3`);
}

/** `html` without any <base>: relative URLs in the layout (and the page pictures copied from it) resolve against this page. */
export function stripBase(html: string): string {
  let out = html;
  // Again until none is left (taking one out can join the text around it into another).
  for (let prev = ''; prev !== out; ) {
    prev = out;
    out = out.replace(/<base(?=[\s/>]|$)[^>]*>?/gi, '');
  }
  return out;
}

/**
 * The layout frame's content policy: it loads only this app's own pictures and styles (and picture
 * data), as the book prints; nothing else, and no other base, form target or frame.
 */
export const LAYOUT_FRAME_CSP =
  "default-src 'none'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; base-uri 'self'; form-action 'none'; frame-src 'none'; object-src 'none'";

const attrText = (v: string) => v.replace(/[&"<>]/g, (c) => `&#${c.charCodeAt(0)};`);

function waitForImages(doc: Document, timeoutMs: number): Promise<void> {
  const imgs = Array.from(doc.images || []);
  if (!imgs.length) return Promise.resolve();
  return new Promise((resolve) => {
    let left = imgs.length;
    const stop = setTimeout(resolve, timeoutMs);
    const tick = () => {
      left -= 1;
      if (left <= 0) {
        clearTimeout(stop);
        resolve();
      }
    };
    imgs.forEach((img) => {
      if (img.complete) tick();
      else {
        img.addEventListener('load', tick, { once: true });
        img.addEventListener('error', tick, { once: true });
      }
    });
  });
}

const step = (name: string, fn: () => void) => {
  try {
    fn();
  } catch (err) {
    console.warn(`Page thumbnails: ${name} failed`, err);
  }
};

export type PageLayout = {
  model: PageModel;
  /** CSS for a page picture (print rules as they print), for a shadow root. */
  css: string;
  /** Page rule under the body pages (WET), '' for none. */
  footRule: string;
  /** Page k's content, cloned into `into`. */
  pageContent: (k: number, into: Document) => DocumentFragment;
  /** Removes the hidden layout frame. */
  dispose: () => void;
};


/**
 * Run Generate PDF's print-window steps through TOC stamp (PRINT_STEPS), in a hidden
 * iframe. Preview Document and the page-thumb layout both use this so TOC page numbers
 * come from the same applyMeasuredTocPages call Generate PDF uses — one shared source.
 */
export async function runPrintStepsThroughToc(
  htmlBody: string,
  opts: { filename: string; projectType?: string; brandType?: string; isCancelled?: () => boolean }
): Promise<{ root: HTMLElement; doc: Document; dispose: () => void; tocByNum: Record<string, number> } | null> {
  if (typeof document === 'undefined' || !htmlBody || htmlBody.length < 10) return null;
  const type = resolvePrintProjectType(opts.projectType, opts.filename, htmlBody);
  const brand = opts.brandType ? resolvePrintProjectType(opts.brandType, opts.filename, htmlBody) : type;
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-same-origin');
  frame.setAttribute('aria-hidden', 'true');
  frame.setAttribute('tabindex', '-1');
  frame.title = 'Page layout (hidden)';
  frame.style.cssText =
    'position:fixed;left:-30000px;top:0;width:1200px;height:900px;border:0;visibility:hidden;pointer-events:none;';
  document.body.appendChild(frame);
  const dispose = () => frame.remove();
  try {
    const doc = frame.contentDocument;
    if (!doc) {
      dispose();
      return null;
    }
    doc.open();
    doc.write(
      `<!DOCTYPE html><html lang="en"><head><meta http-equiv="Content-Security-Policy" content="${attrText(LAYOUT_FRAME_CSP)}" /><base href="${attrText(document.baseURI)}" /><meta charset="utf-8" /><style>${buildPrintCss(brandTableBlue(brand), brand, bodyPxFromHtml(htmlBody))}</style></head><body><div id="om-root">${absolutize(stripBase(htmlBody))}</div></body></html>`
    );
    doc.close();
    if (opts.isCancelled?.()) {
      dispose();
      return null;
    }
    await waitForImages(doc, 12000);
    await new Promise((r) => setTimeout(r, 400));
    if (opts.isCancelled?.()) {
      dispose();
      return null;
    }
    const root = doc.getElementById('om-root');
    if (!root || (root.textContent || '').trim().length < 20) {
      dispose();
      return null;
    }
    if (isMntFilterExport(opts.filename, htmlBody)) step('MNT prune', () => pruneMntResiduals(doc));
    else if (type === 'PS') step('PS restore', () => restorePsFromMntBleed(doc));
    step('running header', () => prepareOmPrintDocument(doc));
    step('level 1 colour', () => paintLevel1BrandBlue(doc, brandTableBlue(brand), brandHeadingColor(brand)));
    step('text colour', () => paintOmTextColors(doc));
    step('Acrobat sanitize', () => sanitizePrintForAcrobat(doc));
    step('row check', () => void releaseOversizedRows(root));
    step('blank page check', () => void collapseSpillBeforeBreaks(root));
    step('merged cells', () => void repeatMergedCellsAtPageBreaks(root));
    let tocByNum: Record<string, number> = {};
    step('TOC pages', () => {
      tocByNum = applyMeasuredTocPages(root);
    });
    step('merged cells', () => void repeatMergedCellsAtPageBreaks(root));
    return { root, doc, dispose, tocByNum };
  } catch (err) {
    dispose();
    throw err;
  }
}

/**
 * Preview Document: TOC page numbers from the same applyMeasuredTocPages step Generate PDF
 * runs after PRINT_STEPS (not a second measure on the builder host).
 */
export async function measureTocPagesAsPrint(
  htmlBody: string,
  opts: { filename: string; projectType?: string; brandType?: string; isCancelled?: () => boolean }
): Promise<Record<string, number>> {
  const laid = await runPrintStepsThroughToc(htmlBody, opts);
  if (!laid) return {};
  try {
    return laid.tocByNum;
  } finally {
    laid.dispose();
  }
}

/**
 * Lay out `htmlBody` (buildOmDocumentHtml, as Generate PDF gets it) as it prints. Resolves null
 * when it was cancelled (`isCancelled`) or there is nothing to lay out.
 */
export async function layoutPrintPages(
  htmlBody: string,
  opts: { filename: string; projectType?: string; brandType?: string; isCancelled?: () => boolean }
): Promise<PageLayout | null> {
  const type = resolvePrintProjectType(opts.projectType, opts.filename, htmlBody);
  const brand = opts.brandType ? resolvePrintProjectType(opts.brandType, opts.filename, htmlBody) : type;
  const laid = await runPrintStepsThroughToc(htmlBody, opts);
  if (!laid) return null;
  const { root, doc, dispose } = laid;
  try {
    const measured = measurePrintPages(root, '*');
    const split = new Set(measured.split);
    const css = printedCssText(printSheets(doc));
    return {
      model: buildPageModel(root, measured),
      css,
      footRule: isWetProject(brand) ? brandPageRule(brand) : '',
      pageContent: (k, into) => clonePage(root, k, measured.pages, split, into),
      dispose,
    };
  } catch (err) {
    dispose();
    throw err;
  }
}
