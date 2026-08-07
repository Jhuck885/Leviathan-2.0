import {
  type MediaMap,
  type SectionPdfAttachment,
  collectOrderedPdfAttachments,
  pdfHasPayload,
} from './om-media';
import { downloadMergedPdfPacks } from './om-pdf-merge';

/**
 * Print CSS for browser Print / Save as PDF.
 *
 * Every-page header strategy (Chrome-reliable):
 *   Wrap post-cover body in <table><thead>header</thead><tbody>content</tbody>.
 *   Chrome repeats <thead> at the top of every printed page and content
 *   always starts below it — same behavior as a Word header.
 *   No position:fixed (that paints over content and ate TOC 7/8).
 *
 * Borders: ONLY on real data tables (revision, legend, HMI, etc.).
 * The shell table itself must never show a border.
 * TOC / attachment leader dots must keep their border-bottom.
 *
 * Font: Century Gothic throughout (MCI O&M standard).
 *
 * Section PDF packs (6–11): merged with pdf-lib and auto-downloaded on
 * Generate PDF. Body uses Chrome Print (Save as PDF). Combine in Acrobat
 * for one book, or use the Windows host later for full server-side merge.
 */
const OM_PRINT_FONT =
  "'Century Gothic', CenturyGothic, AppleGothic, 'Avant Garde', sans-serif";

const PRINT_CSS = `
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

  /* ── Shell table (running header) — zero borders on shell cells only ── */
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
  table.om-print-shell > thead {
    display: table-header-group !important;
  }
  table.om-print-shell > tbody {
    display: table-row-group !important;
  }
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

  /* Repeated page header cell */
  .om-print-thead-header {
    padding: 0 0 8px 0 !important;
    margin: 0 !important;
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

  /* Inline section headers hidden — thead is the only running header */
  .om-page-header {
    display: none !important;
  }

  /* ── Data tables ONLY (not the shell) ── */
  table:not(.om-print-shell) {
    width: 100% !important;
    max-width: 100% !important;
    border-collapse: collapse !important;
    table-layout: fixed !important;
    margin: 8px 0 16px !important;
    border: 1px solid #999 !important;
    font-family: ${OM_PRINT_FONT} !important;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
    color-adjust: exact !important;
  }
  table:not(.om-print-shell) thead {
    display: table-header-group !important;
  }
  table:not(.om-print-shell) tfoot {
    display: table-footer-group !important;
  }
  table:not(.om-print-shell) th {
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
    color-adjust: exact !important;
    color: #ffffff !important;
    font-weight: 600 !important;
    padding: 6px 8px !important;
    text-align: center !important;
    border: 1px solid #00468B !important;
    background-color: #00468B !important;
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
  table:not(.om-print-shell) tbody tr {
    background: #fff !important;
  }

  img { max-width: 100%; height: auto; display: block; }

  .hmi-plate { page-break-inside: avoid; break-inside: avoid; }
  .hmi-plate img { max-height: 3.8in; width: auto; margin: 0 auto; }
  .hmi-note-with-image,
  .hmi-note-with-image table {
    page-break-inside: avoid !important;
    break-inside: avoid !important;
  }

  .om-cover { page-break-after: always; break-after: page; }
  .om-revision, .om-toc { page-break-after: always; break-after: page; }
  .om-major-section { page-break-before: always; break-before: page; }

  .toc-line,
  .om-attach-line {
    page-break-inside: avoid !important;
    break-inside: avoid !important;
    font-family: ${OM_PRINT_FONT} !important;
  }

  /* Leader dots — must survive print (do NOT kill with shell border:none) */
  .toc-dots,
  .om-attach-dots {
    border: none !important;
    border-bottom: 1px dotted #555 !important;
    background: transparent !important;
  }

  /* Hide the blue pack callout in print — packs download separately */
  .om-pdf-pack-note {
    display: none !important;
  }

  /* Major section = blue; subsections = black bold */
  h2.om-major-heading,
  .om-major-heading {
    color: #00468B !important;
    font-weight: 700 !important;
    font-family: ${OM_PRINT_FONT} !important;
    page-break-after: avoid !important;
    break-after: avoid !important;
    page-break-inside: avoid !important;
    break-inside: avoid !important;
  }
  h3.om-sub-heading,
  h4.om-sub-heading,
  .om-sub-heading {
    color: #111111 !important;
    font-weight: 700 !important;
    font-family: ${OM_PRINT_FONT} !important;
    page-break-after: avoid !important;
    break-after: avoid !important;
    page-break-inside: avoid !important;
    break-inside: avoid !important;
  }
  h2 + p, h3 + p, h4 + p,
  h2 + div, h3 + div, h4 + div,
  h2 + table, h3 + table, h4 + table,
  .om-major-heading + p,
  .om-major-heading + div,
  .om-sub-heading + p,
  .om-sub-heading + div {
    page-break-before: avoid !important;
    break-before: avoid !important;
  }
  p {
    orphans: 3;
    widows: 3;
    font-family: ${OM_PRINT_FONT} !important;
  }

  .om-print-running-header {
    display: none !important;
  }

  @media print {
    html, body {
      background: #fff !important;
      font-family: ${OM_PRINT_FONT} !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }

    table.om-print-shell {
      border: none !important;
    }
    table.om-print-shell > thead > tr > td,
    table.om-print-shell > tbody > tr > td {
      border: none !important;
      outline: none !important;
      box-shadow: none !important;
      background: transparent !important;
      padding: 0 !important;
    }
    table.om-print-shell > thead {
      display: table-header-group !important;
    }

    table:not(.om-print-shell) {
      border: 1px solid #999 !important;
      font-family: ${OM_PRINT_FONT} !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    table:not(.om-print-shell) th {
      background-color: #00468B !important;
      color: #ffffff !important;
      border: 1px solid #00468B !important;
      font-family: ${OM_PRINT_FONT} !important;
    }
    table:not(.om-print-shell) td {
      border: 1px solid #999 !important;
      color: #111 !important;
      background: #fff !important;
      font-family: ${OM_PRINT_FONT} !important;
    }
    table:not(.om-print-shell) thead {
      display: table-header-group !important;
    }

    .om-table-block,
    .om-table {
      page-break-inside: auto !important;
      break-inside: auto !important;
    }

    a { color: #00468B; text-decoration: underline; }

    .om-page-header {
      display: none !important;
    }
    .om-print-running-header {
      display: none !important;
    }
    .om-pdf-pack-note {
      display: none !important;
    }

    .toc-dots,
    .om-attach-dots {
      border: none !important;
      border-bottom: 1px dotted #555 !important;
      background: transparent !important;
    }

    h2.om-major-heading,
    .om-major-heading {
      color: #00468B !important;
      font-weight: 700 !important;
      font-family: ${OM_PRINT_FONT} !important;
      page-break-after: avoid !important;
      break-after: avoid !important;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }
    h3.om-sub-heading,
    h4.om-sub-heading,
    .om-sub-heading {
      color: #111111 !important;
      font-weight: 700 !important;
      font-family: ${OM_PRINT_FONT} !important;
      page-break-after: avoid !important;
      break-after: avoid !important;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }

    .hmi-note-with-image,
    .hmi-note-with-image table,
    .hmi-plate {
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }
    .toc-line,
    .om-attach-line {
      page-break-inside: avoid !important;
      break-inside: avoid !important;
      font-family: ${OM_PRINT_FONT} !important;
    }
  }
`;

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

  const toMove: Node[] = [];
  Array.from(root.childNodes).forEach((node) => {
    if (node.nodeType === 1) {
      const el = node as Element;
      if (el.classList && el.classList.contains('om-cover')) return;
    }
    toMove.push(node);
  });
  if (!toMove.length) return;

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
  const bodyRow = doc.createElement('tr');
  const bodyTd = doc.createElement('td');
  bodyTd.style.cssText =
    'border:none;outline:none;padding:0;margin:0;background:transparent;vertical-align:top;';
  toMove.forEach((node) => bodyTd.appendChild(node));
  bodyRow.appendChild(bodyTd);
  tbody.appendChild(bodyRow);

  table.appendChild(thead);
  table.appendChild(tbody);
  root.appendChild(table);
}

export async function exportOmPdf(
  htmlBody: string,
  filename: string,
  mediaMap?: MediaMap
): Promise<{ packsMerged: boolean; packPages: number; packErrors: string[] }> {
  if (!htmlBody || htmlBody.length < 10) {
    throw new Error('Nothing to export — document is empty.');
  }

  const attachments: SectionPdfAttachment[] = mediaMap
    ? collectOrderedPdfAttachments(mediaMap)
    : [];
  const ready = attachments.filter(pdfHasPayload);

  const baseName = (filename || 'O&M').replace(/\.pdf$/i, '');
  let packsMerged = false;
  let packPages = 0;
  let packErrors: string[] = [];

  // 1) Merge section packs (6→11 order) and auto-download the real PDF pages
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

  // 2) High-quality body via Chrome Print → Save as PDF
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
