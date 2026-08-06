import {
  type MediaMap,
  type SectionPdfAttachment,
  collectOrderedPdfAttachments,
} from './om-media';

/**
 * Print CSS for browser Print / Save as PDF.
 *
 * Every-page header strategy (Chrome-reliable):
 *   Wrap post-cover body in <table><thead>header</thead><tbody>content</tbody>.
 *   Chrome repeats <thead> at the top of every printed page and content
 *   always starts below it — same behavior as a Word header.
 *   No position:fixed (that paints over content and ate TOC 7/8).
 */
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
    font-family: Arial, Helvetica, sans-serif;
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
  }

  /* Shell table — thead repeats on every printed page */
  table.om-print-shell {
    width: 100% !important;
    max-width: 100% !important;
    border-collapse: collapse !important;
    border: none !important;
    margin: 0 !important;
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
  table.om-print-shell > thead > tr > td,
  table.om-print-shell > tbody > tr > td {
    border: none !important;
    padding: 0 !important;
    background: transparent !important;
    vertical-align: top !important;
  }

  /* Repeated page header cell */
  .om-print-thead-header {
    padding: 0 0 8px 0 !important;
    margin: 0 !important;
    border-bottom: 1px solid #ccc !important;
    overflow: hidden !important;
    background: #fff !important;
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

  /* Body data tables */
  table:not(.om-print-shell) {
    width: 100% !important;
    max-width: 100% !important;
    border-collapse: collapse !important;
    table-layout: fixed !important;
    margin: 8px 0 16px !important;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
    color-adjust: exact !important;
  }
  thead {
    display: table-header-group !important;
  }
  tfoot {
    display: table-footer-group !important;
  }
  th {
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
    color-adjust: exact !important;
    color: #ffffff !important;
    font-weight: 600 !important;
    padding: 6px 8px !important;
    text-align: center !important;
    border: 1px solid #00468B !important;
  }
  td {
    color: #111 !important;
    padding: 5px 8px !important;
    border: 1px solid #999 !important;
    text-align: left !important;
    word-wrap: break-word !important;
    background: #fff !important;
  }
  /* Reset shell cell borders (override general td rule) */
  table.om-print-shell > thead > tr > td,
  table.om-print-shell > tbody > tr > td {
    border: none !important;
    padding: 0 !important;
    background: transparent !important;
  }
  tbody tr {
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
  }

  h2, h3, h4,
  .om-major-heading {
    color: #00468B !important;
    font-weight: 700 !important;
    page-break-after: avoid !important;
    break-after: avoid !important;
    page-break-inside: avoid !important;
    break-inside: avoid !important;
  }
  h2 + p, h3 + p, h4 + p,
  h2 + div, h3 + div, h4 + div,
  h2 + table, h3 + table, h4 + table,
  .om-major-heading + p,
  .om-major-heading + div {
    page-break-before: avoid !important;
    break-before: avoid !important;
  }
  p {
    orphans: 3;
    widows: 3;
  }

  .om-print-running-header {
    display: none !important;
  }

  @media print {
    html, body {
      background: #fff !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    table, th, td, thead, tbody, tr, .om-table-block {
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
      color-adjust: exact !important;
    }
    thead {
      display: table-header-group !important;
    }
    table.om-print-shell > thead {
      display: table-header-group !important;
    }
    .om-table-block,
    .om-table {
      page-break-inside: auto !important;
      break-inside: auto !important;
    }
    th {
      background-color: #00468B !important;
      color: #ffffff !important;
      border: 1px solid #00468B !important;
    }
    td, tbody tr {
      border: 1px solid #999 !important;
      color: #111 !important;
      background: #fff !important;
    }
    table.om-print-shell > thead > tr > td,
    table.om-print-shell > tbody > tr > td {
      border: none !important;
      padding: 0 !important;
      background: transparent !important;
    }
    a { color: #00468B; text-decoration: underline; }

    .om-page-header {
      display: none !important;
    }
    .om-print-running-header {
      display: none !important;
    }

    h2, h3, h4,
    .om-major-heading {
      color: #00468B !important;
      font-weight: 700 !important;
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

/** Rewrite relative /branding/ and other root-relative image srcs to absolute origin. */
function absolutizeAssetUrls(html: string): string {
  if (typeof window === 'undefined') return html;
  const origin = window.location.origin;
  return html.replace(
    /(src=["'])(\/(?:branding|om-presets)\/[^"']+)(["'])/g,
    `$1${origin}$2$3`
  );
}

/**
 * Wrap everything after the cover in a shell table whose <thead> is the
 * page header. Chrome repeats thead on every printed page; content in
 * tbody always starts below it. Cover stays outside so page 1 has no header.
 */
function installTheadRunningHeader(doc: Document): void {
  const root = doc.getElementById('om-root');
  if (!root) return;

  // Source header content from the first inline page header
  const src = root.querySelector('.om-page-header');
  if (!src) return;

  const headerCell = doc.createElement('div');
  headerCell.className = 'om-print-thead-header';
  // Clone children (img + span) so we keep logo src and title text
  Array.from(src.childNodes).forEach((node) => {
    headerCell.appendChild(node.cloneNode(true));
  });

  // Collect nodes to move: everything except the cover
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

  const thead = doc.createElement('thead');
  const headRow = doc.createElement('tr');
  const headTd = doc.createElement('td');
  headTd.appendChild(headerCell);
  headRow.appendChild(headTd);
  thead.appendChild(headRow);

  const tbody = doc.createElement('tbody');
  const bodyRow = doc.createElement('tr');
  const bodyTd = doc.createElement('td');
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
): Promise<void> {
  if (!htmlBody || htmlBody.length < 10) {
    throw new Error('Nothing to export — document is empty.');
  }

  const attachments: SectionPdfAttachment[] = mediaMap
    ? collectOrderedPdfAttachments(mediaMap)
    : [];

  const w = window.open('', '_blank');
  if (!w) {
    throw new Error(
      'Pop-up blocked. Allow pop-ups for this site, then click Generate PDF again.'
    );
  }

  const title = (filename || 'O&M').replace(/\.pdf$/i, '');
  const body = absolutizeAssetUrls(htmlBody);

  w.document.open();
  w.document.write(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${title.replace(/</g, '')}</title>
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

  // Chrome-reliable every-page header via repeating <thead>
  installTheadRunningHeader(w.document);

  if (attachments.length) {
    w.alert(
      `${attachments.length} attached section PDF pack(s) will NOT be included in Print/Save as PDF.\n\n` +
        'Save the printed PDF, then append packs in Acrobat (sections 6–11 / appendix).'
    );
  }

  w.focus();
  w.print();
}
