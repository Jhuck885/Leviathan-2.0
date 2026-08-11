import {
  type MediaMap,
  type SectionPdfAttachment,
  collectOrderedPdfAttachments,
  pdfHasPayload,
} from './om-media';
import { downloadMergedPdfPacks } from './om-pdf-merge';
import { brandTableBlue } from './brand-logos';

/**
 * Print CSS for browser Print / Save as PDF.
 *
 * Front matter page order (each its own page):
 *   1. Cover
 *   2. Revision History + Issue Legend
 *   3. Table of Contents
 *   4+ Body sections (print shell with repeating header)
 */
const OM_PRINT_FONT =
  "'Century Gothic', CenturyGothic, AppleGothic, 'Avant Garde', sans-serif";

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
    const m = src.match(/MCI\s*[–—-]\s*([A-Z]{2,3})\b/i);
    if (m) return m[1].toUpperCase();
  }
  return explicit || 'PS';
}

function buildPrintCss(brandBlue: string): string {
  const blue = brandBlue || '#00468B';
  return `
  @page {
    size: letter;
    margin: 0.55in 0.5in 0.55in 0.5in;
  }
  @page :first {
    margin: 0.5in 0.5in 0.5in 0.5in;
  }
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: #fff;
    color: #111;
    font-family: ${OM_PRINT_FONT};
    font-size: 11px;
    line-height: 1.45;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
    color-adjust: exact !important;
  }
  #om-root {
    width: 100%;
    max-width: 8.5in;
    margin: 0 auto;
    color: #111;
    background: #fff;
    font-family: ${OM_PRINT_FONT};
  }
  #om-root p,
  #om-root h1,
  #om-root h2,
  #om-root h3,
  #om-root h4,
  #om-root td,
  #om-root th,
  #om-root span,
  #om-root li,
  #om-root div {
    font-family: ${OM_PRINT_FONT} !important;
  }

  /* ── Front matter: each block is its own printed page ───────── */
  .om-cover {
    page-break-after: always !important;
    break-after: page !important;
  }
  .om-revision {
    page-break-before: always !important;
    break-before: page !important;
    page-break-after: always !important;
    break-after: page !important;
  }
  .om-toc {
    page-break-before: always !important;
    break-before: page !important;
    page-break-after: always !important;
    break-after: page !important;
  }

  /* Body sections start on a new page after TOC */
  .om-major-section,
  .om-major-section-break {
    page-break-before: always !important;
    break-before: page !important;
  }

  table.om-print-shell {
    width: 100% !important;
    max-width: 100% !important;
    border-collapse: collapse !important;
    border: none !important;
    margin: 0 !important;
    padding: 0 !important;
    table-layout: fixed !important;
    page-break-inside: auto !important;
    break-inside: auto !important;
  }
  table.om-print-shell > thead { display: table-header-group !important; }
  table.om-print-shell > tbody { display: table-row-group !important; }
  table.om-print-shell > thead > tr,
  table.om-print-shell > tbody > tr {
    border: none !important;
    background: transparent !important;
  }
  table.om-print-shell > thead > tr > td,
  table.om-print-shell > tbody > tr > td {
    border: none !important;
    outline: none !important;
    padding: 0 !important;
    margin: 0 !important;
    background: transparent !important;
    vertical-align: top !important;
  }
  table.om-print-shell > tbody > tr.om-shell-keep {
    page-break-inside: avoid !important;
    break-inside: avoid !important;
  }

  .om-print-thead-header {
    padding: 0 0 10px 0 !important;
    margin: 0 0 6px 0 !important;
    border: none !important;
    border-bottom: 1px solid #ccc !important;
    overflow: hidden !important;
    background: #fff !important;
    font-family: ${OM_PRINT_FONT} !important;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
  .om-print-thead-header img {
    height: 26px !important;
    width: auto !important;
    max-width: 42% !important;
    float: left !important;
    display: block !important;
  }
  .om-print-thead-header span {
    float: right !important;
    font-size: 10px !important;
    color: #333 !important;
    line-height: 26px !important;
    max-width: 55% !important;
    text-align: right !important;
    font-weight: 600 !important;
    font-family: ${OM_PRINT_FONT} !important;
  }
  .om-print-thead-header::after {
    content: '';
    display: block;
    clear: both;
  }

  /* Body uses thead running header — hide in-flow headers there.
   * Revision + TOC sit OUTSIDE the shell and keep their own headers. */
  .om-page-header { display: none !important; }
  .om-revision .om-page-header,
  .om-toc .om-page-header {
    display: block !important;
    margin-bottom: 14px !important;
    padding-bottom: 8px !important;
    border-bottom: 1px solid #ccc !important;
    overflow: hidden !important;
  }

  table:not(.om-print-shell) {
    width: 100% !important;
    max-width: 100% !important;
    border-collapse: collapse !important;
    table-layout: fixed !important;
    margin: 8px 0 14px !important;
    border: 1px solid #999 !important;
    font-family: ${OM_PRINT_FONT} !important;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
    color-adjust: exact !important;
    page-break-inside: auto !important;
    break-inside: auto !important;
  }
  table:not(.om-print-shell) thead { display: table-header-group !important; }
  table:not(.om-print-shell) tfoot { display: table-footer-group !important; }
  table:not(.om-print-shell) tbody { display: table-row-group !important; }
  table:not(.om-print-shell) tr {
    page-break-inside: avoid !important;
    break-inside: avoid !important;
  }
  table:not(.om-print-shell) th {
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
    color: #ffffff !important;
    font-weight: 600 !important;
    padding: 6px 8px !important;
    text-align: center !important;
    border: 1px solid ${blue} !important;
    background-color: ${blue} !important;
    font-family: ${OM_PRINT_FONT} !important;
  }
  table:not(.om-print-shell) td {
    color: #111 !important;
    padding: 5px 8px !important;
    border: 1px solid #999 !important;
    text-align: left !important;
    word-wrap: break-word !important;
    background: #fff !important;
    font-family: ${OM_PRINT_FONT} !important;
  }

  .om-table-block {
    page-break-inside: avoid !important;
    break-inside: avoid !important;
  }
  .om-table-title {
    page-break-after: avoid !important;
    break-after: avoid !important;
    margin: 0 0 6px 0 !important;
  }

  .om-safety-alert,
  .om-safety-legend {
    page-break-inside: avoid !important;
    break-inside: avoid !important;
    -webkit-column-break-inside: avoid !important;
  }
  .om-safety-alert {
    display: grid !important;
    grid-template-columns: 48px 88px 1fr !important;
    width: 100% !important;
    border: 1px solid #222 !important;
    background: #fff !important;
    margin: 10px 0 12px 0 !important;
  }

  img { max-width: 100%; height: auto; display: block; }

  .hmi-plate { page-break-inside: avoid; break-inside: avoid; }
  .hmi-plate img { max-height: 3.8in; width: auto; margin: 0 auto; }
  .hmi-note-with-image,
  .hmi-note-with-image table {
    page-break-inside: avoid !important;
    break-inside: avoid !important;
  }
  .om-figure {
    page-break-inside: avoid !important;
    break-inside: avoid !important;
  }

  .toc-line,
  .om-attach-line {
    page-break-inside: avoid !important;
    break-inside: avoid !important;
    font-family: ${OM_PRINT_FONT} !important;
  }
  .toc-dots,
  .om-attach-dots {
    border: none !important;
    border-bottom: 1px dotted #555 !important;
    background: transparent !important;
  }
  .om-pdf-pack-note { display: none !important; }

  h2.om-major-heading,
  .om-major-heading {
    color: ${blue} !important;
    font-weight: 700 !important;
    font-family: ${OM_PRINT_FONT} !important;
    font-size: 15px !important;
    line-height: 1.25 !important;
    margin: 0 0 4px 0 !important;
    padding: 0 !important;
    page-break-after: avoid !important;
    break-after: avoid !important;
    page-break-inside: avoid !important;
    break-inside: avoid !important;
  }
  h3.om-sub-heading,
  .om-sub-heading {
    color: #111111 !important;
    font-weight: 700 !important;
    font-family: ${OM_PRINT_FONT} !important;
    font-size: 13px !important;
    line-height: 1.25 !important;
    margin: 14px 0 3px 0 !important;
    padding: 0 !important;
    page-break-after: avoid !important;
    break-after: avoid !important;
    page-break-inside: avoid !important;
    break-inside: avoid !important;
  }
  h4.om-sub-heading {
    font-size: 12px !important;
    margin: 10px 0 2px 0 !important;
  }
  h2 + p, h3 + p, h4 + p,
  h2 + div, h3 + div, h4 + div,
  h2 + table, h3 + table, h4 + table,
  .om-major-heading + p,
  .om-major-heading + div,
  .om-sub-heading + p,
  .om-sub-heading + div,
  .om-sub-heading + table,
  p + .om-safety-alert,
  p + .om-table-block {
    page-break-before: avoid !important;
    break-before: avoid !important;
  }
  p,
  p.om-body-p {
    orphans: 3;
    widows: 3;
    font-family: ${OM_PRINT_FONT} !important;
    margin: 0 0 8px 0 !important;
    padding: 0 !important;
    font-size: 12px !important;
    line-height: 1.5 !important;
  }

  .om-print-running-header { display: none !important; }
  a { color: ${blue}; text-decoration: underline; }

  @media print {
    html, body {
      background: #fff !important;
      font-family: ${OM_PRINT_FONT} !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }

    .om-cover {
      page-break-after: always !important;
      break-after: page !important;
    }
    .om-revision {
      page-break-before: always !important;
      break-before: page !important;
      page-break-after: always !important;
      break-after: page !important;
    }
    .om-toc {
      page-break-before: always !important;
      break-before: page !important;
      page-break-after: always !important;
      break-after: page !important;
    }
    .om-major-section,
    .om-major-section-break {
      page-break-before: always !important;
      break-before: page !important;
    }

    table.om-print-shell { border: none !important; }
    table.om-print-shell > thead > tr > td,
    table.om-print-shell > tbody > tr > td {
      border: none !important;
      outline: none !important;
      box-shadow: none !important;
      background: transparent !important;
      padding: 0 !important;
    }
    table.om-print-shell > thead { display: table-header-group !important; }
    table.om-print-shell > tbody > tr.om-shell-keep {
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }

    .om-page-header { display: none !important; }
    .om-revision .om-page-header,
    .om-toc .om-page-header {
      display: block !important;
    }

    table:not(.om-print-shell) {
      border: 1px solid #999 !important;
      font-family: ${OM_PRINT_FONT} !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    table:not(.om-print-shell) tr {
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }
    table:not(.om-print-shell) th {
      background-color: ${blue} !important;
      color: #ffffff !important;
      border: 1px solid ${blue} !important;
    }
    table:not(.om-print-shell) td {
      border: 1px solid #999 !important;
      color: #111 !important;
      background: #fff !important;
    }
    table:not(.om-print-shell) thead { display: table-header-group !important; }
    .om-table-block {
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }
    .om-safety-alert,
    .om-safety-legend {
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }
    a { color: ${blue}; text-decoration: underline; }
    .om-pdf-pack-note { display: none !important; }
    .toc-dots,
    .om-attach-dots {
      border: none !important;
      border-bottom: 1px dotted #555 !important;
      background: transparent !important;
    }
    h2.om-major-heading,
    .om-major-heading {
      color: ${blue} !important;
      font-weight: 700 !important;
      font-family: ${OM_PRINT_FONT} !important;
      font-size: 15px !important;
      line-height: 1.25 !important;
      margin: 0 0 4px 0 !important;
      padding: 0 !important;
      page-break-after: avoid !important;
      break-after: avoid !important;
    }
    h3.om-sub-heading,
    .om-sub-heading {
      color: #111111 !important;
      font-weight: 700 !important;
      font-family: ${OM_PRINT_FONT} !important;
      font-size: 13px !important;
      line-height: 1.25 !important;
      margin: 14px 0 3px 0 !important;
      padding: 0 !important;
      page-break-after: avoid !important;
      break-after: avoid !important;
    }
    h4.om-sub-heading {
      font-size: 12px !important;
      margin: 10px 0 2px 0 !important;
    }
    p,
    p.om-body-p {
      margin: 0 0 8px 0 !important;
      padding: 0 !important;
      font-size: 12px !important;
      line-height: 1.5 !important;
      font-family: ${OM_PRINT_FONT} !important;
    }
    .hmi-note-with-image,
    .hmi-plate,
    .om-figure {
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }
    .toc-line,
    .om-attach-line {
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }
  }
`;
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
  return html.replace(
    /(src=["'])(\/(?:branding|om-presets)\/[^"']+)(["'])/g,
    `$1${origin}$2$3`
  );
}

const KEEP_TOGETHER_SELECTOR =
  '.om-safety-alert, .om-safety-legend, .om-table-block, .om-figure, .hmi-plate, .hmi-note-with-image';

function isKeepTogether(el: Element): boolean {
  if (el.matches && el.matches(KEEP_TOGETHER_SELECTOR)) return true;
  const tag = el.tagName;
  if (tag === 'H2' || tag === 'H3' || tag === 'H4') return true;
  return false;
}

/**
 * Body content only → shell rows.
 * Cover, Revision (+ Issue Legend), and TOC stay OUTSIDE the shell so
 * page-break-after works (Chrome ignores breaks on nodes stuffed into one cell).
 */
function collectBodyPrintBlocks(root: Element): Node[] {
  const blocks: Node[] = [];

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

      if (
        el.classList &&
        (el.classList.contains('om-major-section') || el.classList.contains('om-body'))
      ) {
        if (el.classList.contains('om-major-section')) {
          const marker = el.ownerDocument!.createElement('div');
          marker.className = 'om-major-section-break';
          marker.setAttribute(
            'style',
            'page-break-before:always;break-before:page;height:0;margin:0;padding:0;'
          );
          blocks.push(marker);
        }
        pushChildren(el);
        return;
      }

      blocks.push(el);
    });
  };

  pushChildren(root);
  return blocks;
}

function installTheadRunningHeader(doc: Document): void {
  const root = doc.getElementById('om-root');
  if (!root) return;

  const src = root.querySelector('.om-page-header');
  if (!src) return;

  const headerCell = doc.createElement('div');
  headerCell.className = 'om-print-thead-header';
  Array.from(src.childNodes).forEach((node) => {
    headerCell.appendChild(node.cloneNode(true));
  });

  // Preserve front-matter pages in document order
  const frontMatter: Element[] = [];
  Array.from(root.children).forEach((el) => {
    if (
      el.classList.contains('om-cover') ||
      el.classList.contains('om-revision') ||
      el.classList.contains('om-toc')
    ) {
      frontMatter.push(el);
    }
  });

  const bodyBlocks = collectBodyPrintBlocks(root);

  // Rebuild root: cover → revision → TOC → body shell
  while (root.firstChild) root.removeChild(root.firstChild);
  frontMatter.forEach((el) => root.appendChild(el));

  if (!bodyBlocks.length) return;

  const table = doc.createElement('table');
  table.className = 'om-print-shell';
  table.setAttribute('border', '0');
  table.setAttribute('cellpadding', '0');
  table.setAttribute('cellspacing', '0');
  table.style.cssText =
    'width:100%;border:none;border-collapse:collapse;margin:0;padding:0;';

  const thead = doc.createElement('thead');
  const headRow = doc.createElement('tr');
  const headTd = doc.createElement('td');
  headTd.style.cssText =
    'border:none;outline:none;padding:0;margin:0;background:transparent;';
  headTd.appendChild(headerCell);
  headRow.appendChild(headTd);
  thead.appendChild(headRow);

  const tbody = doc.createElement('tbody');

  bodyBlocks.forEach((node) => {
    const row = doc.createElement('tr');
    const td = doc.createElement('td');
    td.style.cssText =
      'border:none;outline:none;padding:0;margin:0;background:transparent;vertical-align:top;';

    if (node.nodeType === 1) {
      const el = node as Element;
      if (
        isKeepTogether(el) ||
        (el.classList &&
          (el.classList.contains('om-safety-alert') ||
            el.classList.contains('om-safety-legend') ||
            el.classList.contains('om-table-block') ||
            el.classList.contains('om-figure') ||
            el.classList.contains('hmi-plate')))
      ) {
        row.className = 'om-shell-keep';
      }
    }

    td.appendChild(node);
    row.appendChild(td);
    tbody.appendChild(row);
  });

  table.appendChild(thead);
  table.appendChild(tbody);
  root.appendChild(table);
}

export async function exportOmPdf(
  htmlBody: string,
  filename: string,
  mediaMap?: MediaMap,
  projectType?: string
): Promise<{ packsMerged: boolean; packPages: number; packErrors: string[] }> {
  if (!htmlBody || htmlBody.length < 10) {
    throw new Error('Nothing to export — document is empty.');
  }

  const type = resolveProjectType(projectType, filename, htmlBody);
  const brandBlue = brandTableBlue(type);
  const PRINT_CSS = buildPrintCss(brandBlue);

  const attachments: SectionPdfAttachment[] = mediaMap
    ? collectOrderedPdfAttachments(mediaMap)
    : [];
  const ready = attachments.filter(pdfHasPayload);

  const baseName = (filename || 'O&M').replace(/\.pdf$/i, '');
  let packsMerged = false;
  let packPages = 0;
  let packErrors: string[] = [];

  if (ready.length) {
    try {
      const result = await downloadMergedPdfPacks(
        ready,
        `${baseName}-SECTION-PACKS.pdf`
      );
      packsMerged = result.ok;
      packPages = result.pageCount;
      packErrors = result.errors;
      if (!result.ok) {
        console.warn('PDF pack merge failed:', result.errors);
      }
    } catch (err) {
      console.error(err);
      packErrors.push(err instanceof Error ? err.message : String(err));
    }
  } else if (attachments.length) {
    packErrors.push(
      'PDF packs are listed but have no file data in this session. Re-attach them (Save Draft strips the file body).'
    );
  }

  const w = window.open('', '_blank');
  if (!w) {
    throw new Error(
      'Pop-up blocked. Allow pop-ups for this site, then click Generate PDF again.' +
        (packsMerged
          ? ` Section packs (${packPages} pages) already downloaded as ${baseName}-SECTION-PACKS.pdf.`
          : '')
    );
  }

  const body = absolutizeAssetUrls(htmlBody);

  w.document.open();
  w.document.write(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${baseName.replace(/</g, '')}</title>
  <style>${PRINT_CSS}</style>
</head>
<body>
  <div id="om-root">${body}</div>
</body>
</html>`);
  w.document.close();

  await waitForImages(w.document, 12000);
  await new Promise((r) => setTimeout(r, 400));

  const root = w.document.getElementById('om-root');
  if (!root || (root.textContent || '').trim().length < 20) {
    w.close();
    throw new Error(
      'Document content is empty. Click Preview Document first and confirm text appears, then Generate PDF.'
    );
  }

  installTheadRunningHeader(w.document);

  if (packsMerged) {
    w.alert(
      `Section packs downloaded: ${baseName}-SECTION-PACKS.pdf (${packPages} pages).\n\n` +
        `Next: in this print dialog choose "Save as PDF" for the O&M body.\n\n` +
        `Then in Acrobat: open the body PDF → Organize Pages → Insert → From File → pick the SECTION-PACKS file (after Section 5 / at the end).\n\n` +
        `Full one-file server merge lands on the Windows host later.`
    );
  } else if (packErrors.length) {
    w.alert(
      'Section packs could not be merged:\n\n' +
        packErrors.join('\n') +
        '\n\nBody print will still open. Re-attach PDFs in the builder if needed.'
    );
  }

  w.focus();
  w.print();

  return { packsMerged, packPages, packErrors };
}
