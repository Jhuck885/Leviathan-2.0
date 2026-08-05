import {
  type MediaMap,
  type SectionPdfAttachment,
  collectOrderedPdfAttachments,
} from './om-media';

/** Official FTX contact line — centered running footer on every printed page. */
const RUNNING_FOOTER_HTML = `
<div class="om-running-footer">
  <a href="tel:+18007351097" style="color:#555;text-decoration:none;">+1 (800) 735-1097</a>
  <span style="margin:0 6px;color:#999;">|</span>
  <span>Fax: 972-247-8991</span>
  <span style="margin:0 6px;color:#999;">|</span>
  <a href="https://mciflowtronex.com/" target="_blank" rel="noopener noreferrer" style="color:#00468B;text-decoration:underline;">https://mciflowtronex.com/</a>
</div>
`;

const PRINT_CSS = `
  /*
   * Bottom margin must be large enough that body content never reaches
   * the fixed footer zone (footer sits at bottom: 0.30in).
   */
  @page { size: letter; margin: 0.5in 0.4in 0.85in 0.4in; }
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
    /* Keep last lines of content above the fixed footer */
    padding-bottom: 0.35in;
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
  }
  /* Keep title + table together (Table 1-1 must not split mid-page) */
  .om-table-block,
  .om-table,
  table {
    page-break-inside: avoid !important;
    break-inside: avoid !important;
  }
  img { max-width: 100%; height: auto; display: block; }
  .hmi-plate { page-break-inside: avoid; break-inside: avoid; }
  .hmi-plate img { max-height: 3.8in; width: auto; margin: 0 auto; }
  .om-cover, .om-revision, .om-toc { page-break-after: always; break-after: page; }
  .om-major-section { page-break-before: always; break-before: page; }

  /* Hide in-flow footers in print — the running footer handles every page */
  .om-page-footer,
  .om-cover-footer {
    display: none !important;
  }

  /* Running footer — hidden on screen, shown centered on every printed page */
  .om-running-footer {
    display: none;
    font-family: 'Century Gothic', CenturyGothic, Arial, sans-serif;
    font-size: 9px;
    line-height: 1.4;
    color: #555;
    text-align: center;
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
    .om-table-block, .om-table, table {
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }
    th {
      background-color: #00468B !important;
      color: #ffffff !important;
      border: 1px solid #00468B !important;
    }
    td {
      border: 1px solid #999 !important;
      color: #111 !important;
    }
    a { color: #00468B; text-decoration: underline; }

    /*
     * TRUE running footer — centered at the bottom of EVERY printed page.
     * Sits inside the @page bottom margin so it never overlaps body text.
     */
    .om-running-footer {
      display: block !important;
      position: fixed !important;
      bottom: 0.30in !important;
      left: 0.4in !important;
      right: 0.4in !important;
      width: auto !important;
      margin: 0 !important;
      padding: 6px 0 0 0 !important;
      border-top: 1px solid #ccc !important;
      background: #fff !important;
      z-index: 9999 !important;
      font-size: 9px !important;
      line-height: 1.4 !important;
      color: #555 !important;
      text-align: center !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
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

  w.document.open();
  w.document.write(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${title.replace(/</g, '')}</title>
  <style>${PRINT_CSS}</style>
</head>
<body>
  <div id="om-root">${htmlBody}</div>
  ${RUNNING_FOOTER_HTML}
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
