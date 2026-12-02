import {
  type MediaMap,
  type SectionPdfAttachment,
  pdfIsAvailable,
} from './om-media';
import { checkPdfBlobs } from './pdf-blob-client';
import {
  collectDeclaredPdfAttachments,
  listUnpublishableAttachments,
} from './om-pdf-publish';
import { buildPackRefs, requestAttachPublish } from './om-publish-attach-client';
import { brandHeadingColor, brandPageRule, brandTableBlue, HEADER_DOC_NUMBER_PT, HEADER_LOGO_HEIGHT, isWetProject, WET_DEEP_BLUE } from './brand-logos';
import { applyMeasuredTocPages, withoutHiddenSections } from './om-toc-paginate';
import { repeatMergedCellsAtPageBreaks } from './om-print-merge';
import { collapseSpillBeforeBreaks } from './om-print-break-spill';
import type { SectionOverrides } from './om-section-overrides';
import { isMntFilterExport, pruneMntResiduals, restorePsFromMntBleed } from './om-mnt-prune';
import { paintLevel1BrandBlue, paintOmTextColors } from './om-level1-color';
import { OM_PRINT_TABLE_BORDER_CSS } from './om-print-table-css';
import { sanitizePrintForAcrobat } from './om-print-acrobat';
import { fitPrintTableColumns } from './om-print-col-fit';
import { OM_RICH_PRINT_CSS } from './om-rich-text';
import { writeOmPdfBytes, downloadPdfBytes } from './om-pdf-write';
import { glueHeadingToFollowingContent } from './om-print-keep-head';
import { PRINT_PAGE, LANDSCAPE_PRINT_CSS, printPageBox, releaseOverPageKeeps, releaseOversizedRows, type PrintPageBox } from './om-print-pages';
export { LANDSCAPE_PRINT_CSS } from './om-print-pages';
import { countMissingXrefs, missingXrefNotice } from './om-xref';
import { COVER_SPACING } from './om-cover-spacing';
import { OM_BODY_TYPO, OM_BODY_CSS_VAR, resolveBodyPx, bodyPxFromHtml } from './om-body-typo';
import { pageBreakRow } from './om-page-break';


const OM_PRINT_FONT = "'Century Gothic', sans-serif";


function resolveProjectType(
  projectType: string | undefined,
  filename: string,
  htmlBody: string
): string {
  const explicit = (projectType || '').trim().toUpperCase();
  if (explicit === 'TRT' || explicit === 'PS' || explicit === 'FB' || explicit === 'CP') {
    return explicit;
  }
  const sources = [filename, htmlBody.slice(0, 8000)];
  for (const src of sources) {
    const m = src.match(/MCI[\u2013\u2014-]([A-Z]{2,3})/i);
    if (m) return m[1].toUpperCase();
  }
  return explicit || 'PS';
}

function acrobatTypeCss(): string {
  return `
  * {
    font-kerning: none !important;
    font-variant-ligatures: none !important;
    font-feature-settings: "kern" 0, "liga" 0 !important;
    text-rendering: auto !important;
    letter-spacing: 0 !important;
    word-spacing: 0 !important;
    hyphens: none !important;
  }
`;
}

/**
 * WET print extras: level 1 headings in WET teal (the TOC and links keep the table blue), and a footer
 * rule like the running header rule at the foot of every page but the cover, drawn in the page's bottom
 * margin so it takes no room from the text. Empty for every other brand.
 */
function wetPrintCss(projectType: string): string {
  if (!isWetProject(projectType)) return '';
  const teal = brandHeadingColor(projectType);
  return `
  h2.om-major-heading, .om-major-heading, h2.om-major-heading strong, .om-major-heading strong { color: ${teal} !important; }
  @page { @bottom-center { content: ''; width: 100%; vertical-align: top; border-top: ${brandPageRule(projectType)}; } }
  @page :first { @bottom-center { content: none; } }
`;
}

export function buildPrintCss(brandBlue: string, projectType = '', bodyFontSize?: number): string {
  const blue = brandBlue || '#00468B';
  const logoH = HEADER_LOGO_HEIGHT;
  const rule = brandPageRule(projectType);
  const dataTable = 'table:not(.om-print-shell):not(.om-cover-frame)';
  const cs = COVER_SPACING;
  const bodyPx = resolveBodyPx(bodyFontSize);
  return `
  @page { size: ${PRINT_PAGE.portrait.size}; margin: ${PRINT_PAGE.portrait.margin}; }
  @page :first { margin: 0.5in 0.5in 0.5in 0.5in; }
  * { box-sizing: border-box; }
  :root, #om-root { ${OM_BODY_CSS_VAR}: ${bodyPx}px; }
  html, body {
    margin: 0; padding: 0; background: #fff; color: #111;
    font-family: ${OM_PRINT_FONT}; font-size: ${bodyPx}px; line-height: ${OM_BODY_TYPO.lineHeight};
    -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important;
  }
  ${acrobatTypeCss()}
  .om-acrobat-hint {
    display: block; font-family: ${OM_PRINT_FONT};
    background: #fff3cd; border: 2px solid #C41230; color: #1C1C1C;
    max-width: 8.5in; margin: 12px auto; padding: 12px 16px;
  }
  #om-root { width: 100%; max-width: 8.5in; margin: 0 auto; color: #111; background: #fff; font-family: ${OM_PRINT_FONT}; }
  #om-root p, #om-root h1, #om-root h2, #om-root h3, #om-root h4, #om-root td, #om-root th,
  #om-root span, #om-root li, #om-root div, #om-root strong {
    font-family: ${OM_PRINT_FONT} !important;
    letter-spacing: 0 !important;
    word-spacing: 0 !important;
    font-kerning: none !important;
  }
  #om-root .om-doc-number {
    font-family: ${OM_PRINT_FONT} !important;
    font-size: ${HEADER_DOC_NUMBER_PT}pt !important;
    white-space: normal !important;
    word-break: keep-all !important;
    overflow-wrap: normal !important;
    hyphens: none !important;
    overflow: visible !important;
    text-overflow: clip !important;
  }
  .om-cover {
    /* Hard break on the page wrapper — never pair with overflow:hidden (Chromium). */
    page-break-after: always !important;
    break-after: page !important;
    page-break-inside: avoid !important;
    break-inside: avoid !important;
    box-sizing: border-box !important;
    padding: 0 !important;
    text-align: center !important;
    color: ${cs.ink} !important;
  }
  .om-cover-clamp {
    /* Spec rev1.1: Letter + 0.5in margins → 10in content box; top-anchored flex stack. */
    width: 100% !important;
    height: ${cs.contentHeightIn}in !important;
    max-height: ${cs.contentHeightIn}in !important;
    overflow: hidden !important;
    box-sizing: border-box !important;
    display: flex !important;
    flex-direction: column !important;
    align-items: center !important;
    text-align: center !important;
    color: ${cs.ink} !important;
    padding: 0 !important;
  }
  .om-cover-logo {
    flex: none !important;
    max-height: ${cs.logoMaxHeightPt}pt !important;
  }
  .om-cover-logo img {
    max-height: ${cs.logoMaxHeightPt}pt !important;
    height: auto !important;
  }
  .om-cover-gap {
    flex: none !important;
    margin: 0 !important;
    padding: 0 !important;
    line-height: 0 !important;
    font-size: 0 !important;
  }
  .om-cover-top { flex: none !important; width: 100% !important; }
  .om-cover-art {
    width: 100% !important;
    flex: 1 1 ${cs.artMaxHeightPt}pt !important;
    min-height: ${cs.artMinHeightPt}pt !important;
    max-height: ${cs.artMaxHeightPt}pt !important;
    display: flex !important;
    align-items: center !important;
    justify-content: center !important;
    overflow: hidden !important;
  }
  .om-cover-foot { flex: none !important; width: 100% !important; }
  table.om-cover-frame {
    width: 100% !important; height: 9.15in !important; margin: 0 !important;
    border: none !important; border-collapse: collapse !important; table-layout: fixed !important;
    page-break-inside: avoid !important;
  }
  table.om-cover-frame td { border: none !important; background: transparent !important; }
      .om-cover-art img { max-height: 100% !important; max-width: 100% !important; object-fit: contain !important; margin: 0 auto !important; display: block !important; }
    .om-cover-line, .om-cover-banner, .toc-page, .toc-title {
    -webkit-text-fill-color: unset !important;
    letter-spacing: 0 !important;
    word-spacing: 0 !important;
  }
  .om-revision { page-break-before: always !important; break-before: page !important; page-break-after: always !important; break-after: page !important; }
  .om-toc { page-break-before: always !important; break-before: page !important; page-break-after: always !important; break-after: page !important; }
  .om-major-section, tr.om-major-break { page-break-before: always !important; break-before: page !important; }
  .om-solo-page { page-break-before: always !important; break-before: page !important; }
  .om-solo-page-mid { page-break-after: always !important; break-after: page !important; }
  .om-pack-break { page-break-before: always !important; break-before: page !important; }
  table.om-print-shell { width: 100% !important; border-collapse: collapse !important; border: none !important; margin: 0 !important; table-layout: fixed !important; }
  table.om-print-shell > thead { display: table-header-group !important; }
  table.om-print-shell > tbody { display: table-row-group !important; }
  table.om-print-shell > thead > tr > td, table.om-print-shell > tbody > tr > td {
    border: none !important; padding: 0 !important; background: transparent !important; vertical-align: top !important;
    overflow: visible !important; height: auto !important;
  }
  table.om-print-shell > thead > tr > td {
    height: auto !important;
    min-height: ${logoH + 18}px !important;
    padding: 0 0 6px 0 !important;
    overflow: visible !important;
    background: #fff !important;
  }
  table.om-print-shell > tbody > tr.om-shell-keep { page-break-inside: avoid !important; break-inside: avoid !important; }
  table.om-print-shell > tbody > tr.om-shell-flow { page-break-inside: auto !important; break-inside: auto !important; }
  .om-print-thead-header {
    display: flex !important; justify-content: space-between !important; align-items: center !important;
    box-sizing: border-box !important;
    height: auto !important; min-height: ${logoH + 14}px !important;
    padding: 0 0 8px 0 !important; border-bottom: ${rule} !important; overflow: visible !important; background: #fff !important;
    -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important;
  }
  .om-print-thead-header > div { display: none !important; }
  .om-print-thead-header img { height: ${logoH}px !important; width: auto !important; max-width: 42% !important; float: none !important; display: block !important; flex: 0 0 auto !important; }
  .om-print-thead-header span,
  .om-print-thead-header .om-doc-number {
    float: none !important; display: block !important; flex: 1 1 auto !important;
    margin: 0 0 0 10px !important; max-width: none !important; width: auto !important; min-width: 0 !important;
    font-size: ${HEADER_DOC_NUMBER_PT}pt !important; color: #333 !important; line-height: 1.15 !important;
    text-align: right !important; font-weight: 600 !important;
    white-space: normal !important; word-break: keep-all !important; overflow-wrap: normal !important;
    hyphens: none !important; overflow: visible !important; text-overflow: clip !important;
    font-family: ${OM_PRINT_FONT} !important;
  }
  .om-print-thead-header::after { content: none !important; display: none !important; }
  .om-page-header { display: none !important; }
  .om-revision .om-page-header, .om-toc .om-page-header { display: block !important; margin-bottom: 14px !important; padding-bottom: 8px !important; border-bottom: ${rule} !important; overflow: visible !important; }
  .om-revision .om-page-header img, .om-toc .om-page-header img { height: ${logoH}px !important; width: auto !important; max-width: 48% !important; }
  ${dataTable} {
    border-collapse: collapse !important; border-spacing: 0 !important; table-layout: fixed !important;
    border: 1px solid #111 !important; outline: none !important; box-shadow: none !important;
    page-break-inside: auto !important; break-inside: auto !important;
    page-break-before: auto !important; break-before: auto !important;
  }
  ${dataTable} thead { display: table-header-group !important; }
  ${dataTable} th {
    color: #ffffff !important; font-weight: 700 !important; padding: 6px 8px !important; text-align: center !important;
    border: 1px solid #111 !important; background-color: ${blue} !important;
    -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important;
  }
  ${dataTable} td.om-tbl-title { font-weight: 700 !important; text-align: center !important; }
  ${dataTable} th *, ${dataTable} td.om-tbl-title * { font-weight: 700 !important; }
  ${dataTable} th, ${dataTable} td { page-break-inside: auto !important; break-inside: auto !important; }
  ${dataTable} td, ${dataTable} th {
    white-space: normal !important;
    overflow-wrap: break-word !important;
    word-wrap: break-word !important;
    word-break: break-word !important;
    height: auto !important;
    overflow: visible !important;
  }
  ${dataTable} .om-indent, ${dataTable} .om-hang {
    white-space: normal !important;
    overflow-wrap: break-word !important;
    max-width: 100% !important;
    margin: 0 !important;
  }
  ${dataTable} td { color: #111 !important; padding: 5px 8px !important; border: 1px solid #111 !important; background: #fff !important; }
  .om-table-block { page-break-inside: auto !important; break-inside: auto !important; page-break-before: auto !important; }
  tr.om-shell-flow .om-table-block { page-break-inside: auto !important; break-inside: auto !important; }
  .om-figure, .hmi-plate, .hmi-note-with-image, .om-safety-alert, .om-safety-legend { page-break-inside: avoid !important; break-inside: avoid !important; }
  img { max-width: 100%; height: auto; display: block; }
  .hmi-plate img { max-height: 3.8in; width: auto; margin: 0 auto; }
  .toc-line, .om-attach-line { page-break-inside: avoid !important; }
  .toc-dots, .om-attach-dots { border: none !important; border-bottom: 1px dotted #555 !important; }
  .om-pdf-pack-note { display: none !important; }
  h2.om-major-heading, .om-major-heading, h2.om-major-heading strong, .om-major-heading strong,
  .toc-line.l1, .toc-line.l1 span {
    color: ${blue} !important; font-weight: 700 !important;
  }
  h2.om-major-heading, .om-major-heading {
    font-size: 15px !important; line-height: 1.2 !important;
    margin: 8px 0 2px 0 !important; padding: 0 !important; page-break-after: avoid !important;
  }
  h3.om-sub-heading, .om-sub-heading {
    color: #111111 !important; font-weight: 700 !important; font-size: 13px !important; line-height: 1.2 !important;
    margin: 8px 0 2px 0 !important; padding: 0 !important; page-break-after: avoid !important;
  }
  h4.om-sub-heading { font-size: 12px !important; margin: 6px 0 2px 0 !important; }
  h4.om-sub-heading-4 { font-size: 11px !important; }
  .om-indent, .om-hang { margin-top: 0 !important; margin-bottom: 2px !important; line-height: 1.2 !important; }
  p.om-body-p { margin: 0 !important; padding: 0 !important; line-height: 1.2 !important; }
  p.om-cover-banner {
    font-size: ${cs.bannerPt}pt !important;
    line-height: ${cs.bannerLineHeight} !important;
    margin: 0 !important;
    font-weight: 700 !important;
    letter-spacing: 0 !important;
    text-transform: uppercase !important;
    white-space: normal !important;
    color: ${cs.ink} !important;
    text-align: center !important;
    flex: none !important;
  }
  .om-cover-title {
    font-size: ${cs.titlePt}pt !important;
    line-height: ${cs.titleLineHeight} !important;
    font-weight: 700 !important;
    margin: 0 !important;
    color: ${cs.ink} !important;
  }
  .om-cover-specs {
    font-size: ${cs.specsPt}pt !important;
    line-height: ${cs.specsLineHeight} !important;
    font-weight: 400 !important;
    margin: 0 !important;
    color: ${cs.ink} !important;
  }
  .om-cover-number {
    font-size: ${cs.numberPt}pt !important;
    line-height: ${cs.numberLineHeight} !important;
    font-weight: 700 !important;
    margin: 0 !important;
    color: ${cs.ink} !important;
    overflow-wrap: anywhere !important;
    word-break: break-word !important;
  }
  .om-cover-foot p, .om-cover p.om-cover-line {
    margin: 0 !important;
    text-align: center !important;
    white-space: normal !important;
    color: ${cs.ink} !important;
  }
  a, a.om-link { color: ${blue}; text-decoration: underline; font-weight: 700; }
  u.om-u, .om-u {
    text-decoration: none !important;
    border-bottom: 1px solid currentColor !important;
  }
  .om-color, span[data-color], a.om-link {
    -webkit-text-fill-color: unset !important;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
  @media print {
    .om-acrobat-hint { display: none !important; }
    .om-cover {
      page-break-after: always !important;
      break-after: page !important;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }
    .om-cover-clamp {
      height: ${cs.contentHeightIn}in !important;
      max-height: ${cs.contentHeightIn}in !important;
      overflow: hidden !important;
    }
    table.om-cover-frame { height: 9.15in !important; border: none !important; }
    table.om-cover-frame td { border: none !important; background: transparent !important; }
    .om-revision, .om-toc {
      page-break-before: always !important;
      break-before: page !important;
    }
    .om-revision {
      page-break-after: always !important;
      break-after: page !important;
    }
    .om-toc {
      page-break-after: always !important;
      break-after: page !important;
    }
    .om-page-header { display: none !important; }
    .om-revision .om-page-header, .om-toc .om-page-header { display: block !important; }
    ${dataTable} { border: 1px solid #111 !important; outline: none !important; }
    ${dataTable} th { background-color: ${blue} !important; color: #fff !important; border: 1px solid #111 !important; font-weight: 700 !important; text-align: center !important; }
    ${dataTable} td { border: 1px solid #111 !important; }
    .om-text-box { border: 1px solid #111 !important; box-sizing: border-box !important; }
    .om-text-box-plain { border: none !important; }
    .om-pdf-pack-note { display: none !important; }
    h2.om-major-heading, .om-major-heading, h2.om-major-heading strong, .om-major-heading strong,
    .toc-line.l1, .toc-line.l1 span { color: ${blue} !important; }
    h3.om-sub-heading, .om-sub-heading { color: #111111 !important; }
    .om-table-block { page-break-inside: auto !important; break-inside: auto !important; }
    tr.om-shell-flow .om-table-block { page-break-inside: auto !important; break-inside: auto !important; }
    p.om-cover-banner { font-size: ${cs.bannerPt}pt !important; line-height: ${cs.bannerLineHeight} !important; white-space: normal !important; margin: 0 !important; }
    .om-cover-foot p, .om-cover p.om-cover-line { margin: 0 !important; white-space: normal !important; }
    .om-cover { height: ${cs.contentHeightIn}in !important; max-height: ${cs.contentHeightIn}in !important; }
  }
` + OM_PRINT_TABLE_BORDER_CSS + `
  h2.om-major-heading, .om-major-heading,
  h3.om-sub-heading, .om-sub-heading,
  h4.om-sub-heading {
    page-break-after: auto !important;
    break-after: auto !important;
    page-break-inside: avoid !important;
    break-inside: avoid !important;
  }
  #om-root table.om-tbl-checklist td { border: none !important; padding: 1px 8px !important; line-height: 1.2 !important; }
  #om-root table.om-tbl-checklist th { padding: 2px 8px !important; }
  #om-root table.om-tbl-checklist tr.om-tbl-group td { border-top: 1px solid #111 !important; padding: 2px 8px !important; }
  #om-root .om-table-keep, #om-root .om-table-keep table, #om-root .om-table-keep tr {
    page-break-inside: avoid !important;
    break-inside: avoid !important;
  }
  ${OM_RICH_PRINT_CSS}
` + wetPrintCss(projectType);
}

function waitForImages(doc: Document, timeoutMs = 12000): Promise<void> {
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

function absolutizeAssetUrls(html: string): string {
  if (typeof window === 'undefined') return html;
  const origin = window.location.origin;
  return html.replace(/(src=["'])(\/(?:branding|om-presets)\/[^"']+)(["'])/g, `$1${origin}$2$3`);
}

const KEEP_TOGETHER_SELECTOR =
  '.om-safety-alert:not(.om-safety-alert--bare), .om-safety-legend, .hmi-plate, .hmi-note-with-image';

function isKeepTogether(el: Element): boolean {
  if (el.classList && el.classList.contains('om-keep-head')) return false;
  if (el.matches && el.matches(KEEP_TOGETHER_SELECTOR)) return true;
  return el.tagName === 'H2' || el.tagName === 'H3' || el.tagName === 'H4';
}

function isFlowBlock(el: Element): boolean {
  return el.tagName === 'TABLE';
}

/** Body blocks in print order, split into runs: each landscape section is a run of its own. */
function collectBodyPrintRuns(root: Element): { landscape: boolean; blocks: Node[] }[] {
  const runs: { landscape: boolean; blocks: Node[] }[] = [{ landscape: false, blocks: [] }];
  let blocks = runs[0].blocks;
  const startRun = (landscape: boolean) => {
    const last = runs[runs.length - 1];
    if (!last.blocks.length) last.landscape = landscape;
    else runs.push({ landscape, blocks: [] });
    blocks = runs[runs.length - 1].blocks;
  };
  const pushChildren = (parent: Element) => {
    Array.from(parent.childNodes).forEach((node) => {
      if (node.nodeType === 3) {
        if ((node.textContent || '').trim()) blocks.push(node);
        return;
      }
      if (node.nodeType !== 1) return;
      const el = node as Element;
      if (el.classList?.contains('om-page-header')) return;
      if (el.classList?.contains('om-cover')) return;
      if (el.classList?.contains('om-revision')) return;
      if (el.classList?.contains('om-toc')) return;
      if (el.classList?.contains('om-landscape')) {
        startRun(true);
        pushChildren(el);
        startRun(false);
        return;
      }
      if (
        el.classList &&
        (el.classList.contains('om-major-section') ||
          el.classList.contains('om-body'))
      ) {
        pushChildren(el);
        return;
      }
      blocks.push(el);
    });
  };
  pushChildren(root);
  const filled = runs.filter((run) => run.blocks.length);
  return filled.length ? filled : runs.slice(0, 1);
}


export function installTheadRunningHeader(doc: Document): void {
  const root = doc.getElementById('om-root');
  if (!root) return;
  const src = root.querySelector('.om-page-header');
  if (!src) return;

  const headerCell = doc.createElement('div');
  headerCell.className = 'om-print-thead-header';
  Array.from(src.childNodes).forEach((node) => headerCell.appendChild(node.cloneNode(true)));

  const frontMatter: Element[] = [];
  Array.from(root.children).forEach((el) => {
    if (el.classList.contains('om-cover') || el.classList.contains('om-revision') || el.classList.contains('om-toc')) {
      frontMatter.push(el);
    }
  });

  const bodyRuns = collectBodyPrintRuns(root);
  let landscapeCss: HTMLStyleElement | null = null;
  if (bodyRuns.some((run) => run.blocks.length && run.landscape)) {
    // In place before the keep checks: a landscape run's page box is read from @page landscape.
    landscapeCss = doc.createElement('style');
    landscapeCss.id = 'om-landscape-print-css';
    landscapeCss.textContent = LANDSCAPE_PRINT_CSS;
    doc.head.appendChild(landscapeCss);
  }
  // Each run's keep-together tables are checked against the page that run prints on.
  bodyRuns.forEach((run) => releaseOverPageKeeps(root, run.blocks, headerCell, printRunPageBox(doc, run.landscape)));
  // Heading-with-content glue stays inside a run, so a heading never moves to a page of the other orientation.
  const runs = bodyRuns.map((run) => ({ ...run, blocks: glueHeadingToFollowingContent(doc, run.blocks) }));
  while (root.firstChild) root.removeChild(root.firstChild);
  frontMatter.forEach((el) => root.appendChild(el));
  if (!runs.some((run) => run.blocks.length)) return;
  // Kept last in the head, where the print window has always had it.
  if (landscapeCss) doc.head.appendChild(landscapeCss);

  let majorBreaks = 0;
  runs.forEach((run, i) => {
    const table = shellTable(doc, i ? (headerCell.cloneNode(true) as HTMLElement) : headerCell);
    if (run.landscape) table.classList.add('om-print-landscape');
    // Page size is per run: any check of this run's blocks against the page uses
    // printRunPageBox(doc, run.landscape) (as the keep check above does), or printPageBoxOf(block)
    // once the block is in the shell, never the default portrait printPageBox(doc).
    majorBreaks = fillShell(doc, table, run.blocks, majorBreaks);
    root.appendChild(table);
  });
}

/** True when this document already has the shared portrait print stylesheet. */
function hasOmPrintCss(doc: Document): boolean {
  if (doc.getElementById('om-print-css')) return true;
  return Array.from(doc.querySelectorAll('head style')).some((s) =>
    /@page\s*\{[^}]*\bsize\s*:/.test(s.textContent || '')
  );
}

/**
 * Installs buildPrintCss as #om-print-css when missing. Generate PDF and the page-thumb
 * layout write it first; Preview relies on this so both paths share one stylesheet.
 */
export function ensureOmPrintCss(doc: Document, projectType?: string): void {
  if (hasOmPrintCss(doc)) return;
  const root = doc.getElementById('om-root');
  const htmlBody = root?.innerHTML || '';
  const type = resolveProjectType(projectType, '', htmlBody);
  const style = doc.createElement('style');
  style.id = 'om-print-css';
  style.textContent = buildPrintCss(brandTableBlue(type), type, bodyPxFromHtml(htmlBody));
  doc.head.appendChild(style);
}

/**
 * Scope the shared print CSS so it styles .om-preview on the builder page without
 * rewriting the editor chrome (html/body and :root apply under .om-preview only).
 * @page rules stay global — they only affect printed pages.
 */
export function scopePrintCssToPreview(css: string): string {
  return css
    .replace(/(^|[,\n])(\s*)html\s*,\s*body\s*\{/g, '$1$2.om-preview, .om-preview #om-root {')
    .replace(/(^|[,\n])(\s*):root\s*,\s*#om-root\s*\{/g, '$1$2.om-preview, .om-preview #om-root {')
    .replace(/(^|[,\n])(\s*):root\s*\{/g, '$1$2.om-preview {')
    .replace(/(^|[,\n])(\s*)#om-root\s*\{/g, '$1$2.om-preview #om-root {');
}

/**
 * Shared print install used by Generate PDF, the page-thumb layout, and Preview Document.
 * Ensures buildPrintCss (#om-print-css), builds om-print-shell / om-print-landscape tables,
 * and injects LANDSCAPE_PRINT_CSS when needed. One path — no per-division branches.
 */
export function prepareOmPrintDocument(doc: Document, projectType?: string): void {
  ensureOmPrintCss(doc, projectType);
  installTheadRunningHeader(doc);
}

/**
 * Preview Document: install the same print CSS + shells as Generate PDF into `host`.
 * Opens a book never writes; this is render-only. Uses prepareOmPrintDocument +
 * sanitizePrintForAcrobat (dash/ASCII fold) — same print prep Generate PDF uses.
 */
export function mountOmPreviewPrint(host: HTMLElement, htmlBody: string, projectType?: string): void {
  const doc = document.implementation.createHTMLDocument('om-preview-print');
  const root = doc.createElement('div');
  root.id = 'om-root';
  root.innerHTML = htmlBody;
  doc.body.appendChild(root);
  prepareOmPrintDocument(doc, projectType);
  // Same Acrobat text fold Generate PDF runs (en/em dash → ASCII "-") so Preview matches print.
  sanitizePrintForAcrobat(doc);
  // Live print CSS (scoped) + landscape CSS — same sheets Generate PDF prints with.
  const printCss = doc.getElementById('om-print-css');
  let livePrint = document.getElementById('om-preview-print-css');
  if (printCss?.textContent) {
    if (!livePrint) {
      livePrint = document.createElement('style');
      livePrint.id = 'om-preview-print-css';
      document.head.appendChild(livePrint);
    }
    // Screen: scoped so builder chrome stays intact. Print: exact same unscoped
    // buildPrintCss as Generate PDF (@media print) so page breaks/orientation match.
    livePrint.textContent =
      scopePrintCssToPreview(printCss.textContent) +
      '\n@media print {\n' +
      printCss.textContent +
      '\n.om-preview{padding:0!important;margin:0!important;border:none!important;border-radius:0!important;max-width:none!important;}\n}\n';
  } else if (livePrint) {
    livePrint.remove();
  }
  const land = doc.getElementById('om-landscape-print-css');
  let live = document.getElementById('om-landscape-print-css');
  if (land) {
    if (!live) {
      live = document.createElement('style');
      live.id = 'om-landscape-print-css';
      document.head.appendChild(live);
    }
    live.textContent = land.textContent;
  } else if (live) {
    live.remove();
  }
  while (host.firstChild) host.removeChild(host.firstChild);
  host.appendChild(document.importNode(root, true));
}

/** Content box of the printed page a body run lands on: the landscape page for a landscape run. */
export function printRunPageBox(doc: Document, landscape: boolean): PrintPageBox {
  return printPageBox(doc, landscape ? 'landscape' : '');
}

/** One print shell: a table whose header row repeats the running page header on every printed page. */
function shellTable(doc: Document, headerCell: HTMLElement): HTMLTableElement {
  const table = doc.createElement('table');
  table.className = 'om-print-shell';
  table.setAttribute('border', '0');
  table.style.cssText = 'width:100%;border:none;border-collapse:collapse;margin:0;padding:0;';
  const thead = doc.createElement('thead');
  const headRow = doc.createElement('tr');
  const headTd = doc.createElement('td');
  headTd.style.cssText = 'border:none;padding:0;background:transparent;';
  headTd.appendChild(headerCell);
  headRow.appendChild(headTd);
  thead.appendChild(headRow);
  table.appendChild(thead);
  return table;
}

/** Adds the body blocks to the shell as rows; returns the count of major headings so far. */
function fillShell(doc: Document, table: HTMLTableElement, bodyBlocks: Node[], majorsBefore: number): number {
  const tbody = doc.createElement('tbody');
  let majorBreaks = majorsBefore;
  bodyBlocks.forEach((node, i) => {
    const row = doc.createElement('tr');
    const td = doc.createElement('td');
    td.style.cssText = 'border:none;padding:0;background:transparent;vertical-align:top;';
    if (node.nodeType === 1) {
      const el = node as HTMLElement;
      const holdsTable = !!(
        el.classList?.contains('om-table-block') ||
        el.querySelector?.('.om-table-block, table.om-grid, table.om-table')
      );
      const holdsFigure = !!(el.classList?.contains('om-figure') || el.querySelector?.('.om-figure'));
      if (el.matches?.('.om-table-keep') || el.querySelector?.('.om-table-keep')) {
        row.className = 'om-shell-keep';
      } else if (holdsTable || holdsFigure) {
        // Tables and figures may span pages: flow the shell row, keep the heading via break-after.
        row.className = 'om-shell-flow';
      } else if (el.classList?.contains('om-keep-head') || el.tagName === 'P') {
        row.className = 'om-shell-keep';
      } else if (isFlowBlock(el)) row.className = 'om-shell-flow';
      else if (isKeepTogether(el)) row.className = 'om-shell-keep';
      const isMajor =
        el.matches('h2.om-major-heading') || !!el.querySelector('h2.om-major-heading');
      // The first section follows the contents, which end their page, unless a page before the
      // sections stands between them: then it starts a page of its own after that page too.
      const prev = bodyBlocks[i - 1] as Element | undefined;
      const afterSoloPage = !!prev && prev.nodeType === 1 && !!prev.classList?.contains('om-solo-page');
      if (isMajor) {
        if (majorBreaks > 0 || afterSoloPage) row.classList.add('om-major-break');
        majorBreaks += 1;
      }
      // A page break on a section, figure or table: its row starts a new page as a major's does.
      else if (pageBreakRow(bodyBlocks, i)) row.classList.add('om-major-break');
    }
    td.appendChild(node);
    row.appendChild(td);
    tbody.appendChild(row);
  });
  table.appendChild(tbody);
  return majorBreaks;
}

export async function exportOmPdf(
  htmlBody: string,
  filename: string,
  mediaMap?: MediaMap,
  projectType?: string,
  sectionOverrides?: SectionOverrides | null,
  /** Brand (colours, rules) when it differs from the division: brandProjectType(ctx). */
  brandType?: string
): Promise<{ packsMerged: boolean; packPages: number; packErrors: string[] }> {
  if (!htmlBody || htmlBody.length < 10) {
    throw new Error('Nothing to export — document is empty.');
  }

  const type = resolveProjectType(projectType, filename, htmlBody);
  const brand = brandType ? resolveProjectType(brandType, filename, htmlBody) : type;
  const brandBlue = brandTableBlue(brand);
  const PRINT_CSS = buildPrintCss(brandBlue, brand, bodyPxFromHtml(htmlBody));

  // PDFs saved to Blob come back from drafts as references. The server checks each stored
  // file is there (no bytes come to the browser); publish reads them server-side by pathname.
  // Hidden sections are left out of the published attachment pages, as they are out of the TOC.
  const visibleMedia = mediaMap ? withoutHiddenSections(mediaMap, sectionOverrides) : undefined;
  const checked = visibleMedia
    ? await checkPdfBlobs(visibleMedia)
    : { errors: [] as string[], failedIds: new Set<string>() };
  const packMedia = visibleMedia ?? mediaMap;
  // Declared = every listed attachment (incl. missing files). Ready = session bytes or stored file.
  const declared: SectionPdfAttachment[] = packMedia
    ? collectDeclaredPdfAttachments(packMedia)
    : [];
  const ready = declared.filter((p) => pdfIsAvailable(p) && !checked.failedIds.has(p.id));
  const baseName = (filename || 'O&M').replace(/\.pdf$/i, '');
  let packsMerged = false;
  let packPages = 0;
  let packErrors: string[] = listUnpublishableAttachments(declared, checked.errors, checked.failedIds);

  // Fail loud before opening a print window: never produce a PDF missing an attachment.
  if (declared.length && packErrors.length) {
    const msg =
      'Publish stopped. Fix or re-attach these PDFs and try Generate PDF again:\n\n' +
      packErrors.join('\n');
    window.alert(msg);
    return { packsMerged: false, packPages: 0, packErrors };
  }

  // Attach path: prepare print DOM (same PREPARE steps), then server Chromium + splice.
  // No print() / print dialog; no Save as PDF / Microsoft Print to PDF hint on this path.
  const useAttachPublish = !!(ready.length && packMedia);

  const openPrepareWindow = (allowHiddenFrame: boolean): Window => {
    const opened = window.open('', '_blank');
    if (opened) return opened;
    if (!allowHiddenFrame) {
      throw new Error('Pop-up blocked');
    }
    const iframe = document.createElement('iframe');
    iframe.setAttribute('title', 'om-publish-prepare');
    iframe.style.cssText =
      'position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0;pointer-events:none;';
    document.body.appendChild(iframe);
    const iw = iframe.contentWindow;
    if (!iw) {
      try {
        iframe.remove();
      } catch {
        /* ignore */
      }
      throw new Error(
        'Pop-up blocked and prepare iframe failed. Allow pop-ups, then click Generate PDF again.'
      );
    }
    (iw as Window & { __omPrepareFrame?: HTMLIFrameElement }).__omPrepareFrame = iframe;
    return iw;
  };

  const closePrepareWindow = (win: Window) => {
    const frame = (win as Window & { __omPrepareFrame?: HTMLIFrameElement }).__omPrepareFrame;
    if (frame) {
      try {
        frame.remove();
      } catch {
        /* ignore */
      }
      return;
    }
    try {
      win.close();
    } catch {
      /* ignore */
    }
  };

  let w: Window | null = null;
  try {
    w = openPrepareWindow(useAttachPublish);
  } catch (err) {
    if (useAttachPublish) {
      packErrors = [err instanceof Error ? err.message : String(err)];
      window.alert(
        'Publish stopped. Fix or re-attach these PDFs and try Generate PDF again:\n\n' +
          packErrors.join('\n')
      );
      return { packsMerged: false, packPages: 0, packErrors };
    }
    // No-attach + pop-up blocked: plain text fallback (unchanged).
    let blanked = false;
    const bytes = await writeOmPdfBytes(htmlBody, baseName, {
      linkColor: isWetProject(brand) ? WET_DEEP_BLUE : undefined,
      headingColor: isWetProject(brand) ? brandHeadingColor(brand) : undefined,
      onSymbolsBlanked: () => (blanked = true),
      bodyFontSize: bodyPxFromHtml(htmlBody),
    });
    downloadPdfBytes(bytes, `${baseName}-TEXT.pdf`);
    throw new Error(
      'Pop-up blocked. Allow pop-ups, then click Generate PDF again.\n\n' +
        'A plain text PDF was downloaded as a fallback. That file is editable in Acrobat but does not keep the branded layout.' +
        (blanked ? '\n\nArrows and check marks could not be drawn in that file and print as spaces.' : '')
    );
  }

  // Non-blocking: references to hidden or deleted sections are counted, export goes on.
  const xrefNote = missingXrefNotice(countMissingXrefs(htmlBody));
  const xrefLead = xrefNote ? xrefNote + '\n\n' : '';
  // Drop Save as PDF / Microsoft Print to PDF lines on the attach path.
  const hint = useAttachPublish
    ? xrefNote
      ? `<div class="om-acrobat-hint"><strong class="om-xref-notice">Cross-references:</strong> ${xrefNote}</div>`
      : ''
    : '<div class="om-acrobat-hint"><strong>Save as PDF</strong><br/>' +
      'Print dialog → Destination = <strong>Save as PDF</strong> (Chrome or Edge). ' +
      'Microsoft Print to PDF drops clickable links.' +
      (xrefNote ? `<br/><strong class="om-xref-notice">Cross-references:</strong> ${xrefNote}` : '') +
      '</div>';
  const body = absolutizeAssetUrls(htmlBody);
  w.document.open();
  w.document.write(
    `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8" /><title>${baseName.replace(/</g, '')}</title><style>${PRINT_CSS}</style></head><body>${hint}<div id="om-root">${body}</div></body></html>`
  );
  w.document.close();

  await waitForImages(w.document, 12000);
  await new Promise((r) => setTimeout(r, 400));

  const root = w.document.getElementById('om-root');
  if (!root || (root.textContent || '').trim().length < 20) {
    closePrepareWindow(w);
    throw new Error('Document content is empty. Click Preview Document first, then Generate PDF.');
  }

  if (isMntFilterExport(filename, htmlBody)) {
    try {
      pruneMntResiduals(w.document);
    } catch (err) {
      console.warn('MNT residual prune failed', err);
    }
  } else if (type === 'PS') {
    try {
      restorePsFromMntBleed(w.document);
    } catch (err) {
      console.warn('PS MNT-bleed restore failed', err);
    }
  }

  prepareOmPrintDocument(w.document);

  try {
    paintLevel1BrandBlue(w.document, brandBlue, brandHeadingColor(brand));
  } catch (err) {
    console.warn('Level 1 color paint failed', err);
  }

  try {
    paintOmTextColors(w.document);
  } catch (err) {
    console.warn('Body text color paint failed', err);
  }

  try {
    sanitizePrintForAcrobat(w.document);
  } catch (err) {
    console.warn('Acrobat sanitize failed', err);
  }

  // A word wider than its table column breaks between two letters; such columns are widened to
  // their longest word, on the text as it prints, before row heights and pages are measured.
  try {
    const root = w.document.getElementById('om-root');
    if (root) fitPrintTableColumns(root);
  } catch (err) {
    console.warn('Table column fit failed', err);
  }

  // Table rows, and the rows of a merged cell, print whole; ones taller than a page cannot and split.
  try {
    const rootEl = w.document.getElementById('om-root');
    const split = rootEl ? releaseOversizedRows(rootEl) : [];
    if (split.length) {
      const rows = split.map((row) => `"${(row.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80)}"`);
      console.warn(`Table rows that do not fit on one page (a row or merged cell taller than a page) split across pages (${split.length}): ${rows.join('; ')}`);
    }
  } catch (err) {
    console.warn('Table row check failed', err);
  }

  // A row's bottom margin that would fill a page by itself before a forced page break is dropped.
  // Measured on the print DOM as it prints (after the sanitize), before the cuts and TOC pages below.
  try {
    const rootEl = w.document.getElementById('om-root');
    if (rootEl) collapseSpillBeforeBreaks(rootEl);
  } catch (err) {
    console.warn('Blank page check failed', err);
  }

  // Measured last, on the print DOM exactly as it prints: the Acrobat sanitize above rewrites
  // text (dashes, quotes, spaces) and can change where lines wrap.
  try {
    const rootEl = w.document.getElementById('om-root');
    if (rootEl) repeatMergedCellsAtPageBreaks(rootEl);
  } catch (err) {
    console.warn('Merged cell page split failed', err);
  }
  try {
    const rootEl = w.document.getElementById('om-root');
    if (rootEl) applyMeasuredTocPages(rootEl);
  } catch (err) {
    console.warn('TOC page measure failed', err);
  }
  // Stamping the TOC can move the pages after it: cut the merged cells again where they now break.
  try {
    const rootEl = w.document.getElementById('om-root');
    if (rootEl) repeatMergedCellsAtPageBreaks(rootEl);
  } catch (err) {
    console.warn('Merged cell page split failed', err);
  }

  if (useAttachPublish && packMedia) {
    try {
      const preparedHtml = (w.document.getElementById('om-root') as HTMLElement).innerHTML;
      const packs = await buildPackRefs(packMedia);
      const published = await requestAttachPublish({
        title: baseName,
        printCss: PRINT_CSS,
        htmlBody: preparedHtml,
        packs,
      });
      packsMerged = true;
      packPages = published.pageCount;
      const alertFn = typeof w.alert === 'function' ? w.alert.bind(w) : window.alert.bind(window);
      const attachNames = ready.map((p) => p.fileName).filter(Boolean);
      alertFn(
        xrefLead +
          `Published PDF is downloading: ${baseName}.pdf. Check your browser's downloads for the finished file.\n` +
          `Contents: branded body plus ${ready.length} attached file${ready.length === 1 ? '' : 's'} ` +
          `inlined after their sections (${packPages} pages total).\n` +
          `Attachment list: ${attachNames.length ? attachNames.join(', ') : '(none)'}.\n\n` +
          'Use the published file as the book.'
      );
      closePrepareWindow(w);
      return { packsMerged, packPages, packErrors };
    } catch (err) {
      packErrors = [err instanceof Error ? err.message : String(err)];
      const alertFn = typeof w.alert === 'function' ? w.alert.bind(w) : window.alert.bind(window);
      alertFn(
        xrefLead +
          'Publish stopped. Fix or re-attach these PDFs and try Generate PDF again:\n\n' +
          packErrors.join('\n')
      );
      closePrepareWindow(w);
      return { packsMerged: false, packPages: 0, packErrors };
    }
  }

  w.focus();
  w.print();
  return { packsMerged, packPages, packErrors };
}
