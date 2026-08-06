import {
  type MediaMap,
  type SectionPdfAttachment,
  collectOrderedPdfAttachments,
} from './om-media';

/**
 * Print CSS for browser Print / Save as PDF.
 *
 * CRITICAL: Chrome paints position:fixed headers on top of the page.
 * @page margin-top MUST be substantially taller than the header height
 * or the first block on every page (Revision History title, TOC title,
 * Section N major headings, first subsection after a page break) is
 * hidden under the opaque white header bar.
 *
 * Header ~0.40in · margin-top 1.25in → ~0.85in clear content start.
 */
const PRINT_CSS = `
  @page {
    size: letter;
    margin: 1.25in 0.45in 0.55in 0.45in;
  }
  /* Cover: tighter top; cover paints over the fixed header */
  @page :first {
    margin: 0.5in 0.45in 0.55in 0.45in;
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
  table {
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
  .om-cover, .om-revision, .om-toc { page-break-after: always; break-after: page; }
  .om-major-section { page-break-before: always; break-before: page; }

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
    display: none;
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
    /* Body tables MUST break across pages — do not force avoid */
    .om-table-block,
    .om-table,
    table {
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
    a { color: #00468B; text-decoration: underline; }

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
    .hmi-note-with-image,
    .hmi-note-with-image table,
    .hmi-plate {
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }

    /*
     * Fixed running header — lives in the top margin box.
     * Height locked under 0.42in. @page margin-top is 1.25in so the
     * first heading on every page (Revision / TOC / Section N) is fully
     * visible below the header — Word-style flow.
     */
    .om-print-running-header {
      display: block !important;
      position: fixed !important;
      top: 0 !important;
      left: 0 !important;
      right: 0 !important;
      height: 0.40in !important;
      max-height: 0.40in !important;
      padding: 0.05in 0.45in 0.04in !important;
      margin: 0 !important;
      background: #fff !important;
      border-bottom: 1px solid #ccc !important;
      z-index: 9999 !important;
      overflow: hidden !important;
      box-sizing: border-box !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .om-print-running-header img {
      height: 0.26in !important;
      width: auto !important;
      max-width: 42% !important;
      float: left !important;
      display: block !important;
    }
    .om-print-running-header span {
      float: right !important;
      font-size: 10px !important;
      color: #333 !important;
      line-height: 0.26in !important;
      max-width: 55% !important;
      text-align: right !important;
      font-weight: 600 !important;
    }

    /* Cover paints over the fixed header on page 1 */
    .om-cover {
      position: relative !important;
      z-index: 10000 !important;
      background: #fff !important;
      min-height: 9.5in !important;
    }

    /* Collapse inline section headers — running header is the only print header */
    .om-page-header {
      visibility: hidden !important;
      height: 0 !important;
      max-height: 0 !important;
      margin: 0 !important;
      padding: 0 !important;
      border: none !important;
      overflow: hidden !important;
      line-height: 0 !important;
      font-size: 0 !important;
    }
    .om-page-header img,
    .om-page-header span {
      display: none !important;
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

/** Clone the first inline page header into a fixed running header for print. */
function installRunningHeader(doc: Document): void {
  const first = doc.querySelector('.om-page-header');
  if (!first) return;
  const clone = first.cloneNode(true) as HTMLElement;
  clone.className = 'om-print-running-header';
  clone.removeAttribute('style');
  const imgs = clone.querySelectorAll('img');
  imgs.forEach((img) => {
    const src = img.getAttribute('src');
    if (src) img.setAttribute('src', src);
  });
  doc.body.insertBefore(clone, doc.body.firstChild);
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

  installRunningHeader(w.document);

  if (attachments.length) {
    w.alert(
      `${attachments.length} attached section PDF pack(s) will NOT be included in Print/Save as PDF.\n\n` +
        'Save the printed PDF, then append packs in Acrobat (sections 6–11 / appendix).'
    );
  }

  w.focus();
  w.print();
}
