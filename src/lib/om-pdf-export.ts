import {
  type MediaMap,
  type SectionPdfAttachment,
  collectOrderedPdfAttachments,
} from './om-media';

/**
 * Print CSS for browser Print / Save as PDF.
 *
 * Chrome cannot reliably keep position:fixed headers out of the content
 * box. Fixed headers repeatedly covered TOC lines (7/8 missing), body
 * continuations, Revision History title, TOC title, and major Section N
 * headings.
 *
 * Solution: NO fixed header. Inline .om-page-header elements stay in
 * normal document flow at the start of revision / TOC / each major
 * section. They take real vertical space so content always starts below.
 * Continuation pages inside a section will not repeat the header — that
 * is the trade-off for correct, complete content.
 */
const PRINT_CSS = `
  @page {
    size: letter;
    margin: 0.6in 0.5in 0.6in 0.5in;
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

  /* Inline page header — stays in flow, never covers content */
  .om-page-header {
    display: block;
    overflow: hidden;
    margin: 0 0 14px 0;
    padding: 0 0 8px 0;
    border-bottom: 1px solid #ccc;
    page-break-after: avoid;
    break-after: avoid;
    page-break-inside: avoid;
    break-inside: avoid;
  }
  .om-page-header img {
    height: 28px;
    width: auto;
    max-width: 42%;
    float: left;
    display: block;
  }
  .om-page-header span {
    float: right;
    font-size: 10px;
    color: #333;
    line-height: 28px;
    max-width: 55%;
    text-align: right;
    font-weight: 600;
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

  /* TOC lines must stay intact — never split a single entry across pages */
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

  /* Fixed-header remnant class — never show */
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
    a { color: #00468B; text-decoration: underline; }

    .om-page-header {
      display: block !important;
      visibility: visible !important;
      height: auto !important;
      max-height: none !important;
      overflow: hidden !important;
      margin: 0 0 14px 0 !important;
      padding: 0 0 8px 0 !important;
      border-bottom: 1px solid #ccc !important;
      page-break-after: avoid !important;
      break-after: avoid !important;
    }
    .om-page-header img {
      display: block !important;
      height: 28px !important;
      width: auto !important;
      max-width: 42% !important;
      float: left !important;
    }
    .om-page-header span {
      display: block !important;
      float: right !important;
      font-size: 10px !important;
      color: #333 !important;
      line-height: 28px !important;
      max-width: 55% !important;
      text-align: right !important;
      font-weight: 600 !important;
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

    .om-print-running-header {
      display: none !important;
    }

    .om-cover {
      background: #fff !important;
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

  if (attachments.length) {
    w.alert(
      `${attachments.length} attached section PDF pack(s) will NOT be included in Print/Save as PDF.\n\n` +
        'Save the printed PDF, then append packs in Acrobat (sections 6–11 / appendix).'
    );
  }

  w.focus();
  w.print();
}
