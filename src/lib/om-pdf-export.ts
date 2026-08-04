import {
  type MediaMap,
  type SectionPdfAttachment,
  collectOrderedPdfAttachments,
} from './om-media';

/**
 * O&M PDF export — native browser print path.
 *
 * html2canvas/html2pdf was producing blank pages after content volume grew
 * (HMI pack + full section structure). Browser Print → "Save as PDF" renders
 * the real HTML and is the reliable path for this POC.
 *
 * Flow:
 *  1. Open a new window with the full O&M HTML + print CSS
 *  2. Wait for images
 *  3. Trigger window.print()
 *  4. User chooses "Save as PDF" / printer in the system dialog
 *
 * Attached section PDF packs (6–11) cannot be merged in this path; those stay
 * for Acrobat/server-side merge later. A note is shown if packs are attached.
 */

const PRINT_CSS = `
  @page { size: letter; margin: 0.4in; }
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: #fff;
    color: #111;
    font-family: Arial, Helvetica, sans-serif;
    font-size: 11px;
    line-height: 1.45;
  }
  #om-root {
    width: 100%;
    max-width: 8.5in;
    margin: 0 auto;
    color: #111;
    background: #fff;
  }
  table { width: 100%; max-width: 100%; table-layout: fixed; border-collapse: collapse; }
  img { max-width: 100%; height: auto; display: block; }
  .hmi-plate { page-break-inside: avoid; }
  .hmi-plate img { max-height: 3.8in; width: auto; margin: 0 auto; }
  .om-cover, .om-revision, .om-toc { page-break-after: always; break-after: page; }
  .om-major-section { page-break-before: always; break-before: page; }
  @media print {
    html, body { background: #fff; color: #111; }
    a { color: #00468B; text-decoration: underline; }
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
    // Print path cannot auto-merge binary PDF packs — warn once
    w.alert(
      `${attachments.length} attached section PDF pack(s) will NOT be included in Print/Save as PDF.\n\n` +
        'Save the printed PDF, then append packs in Acrobat (sections 6–11 / appendix) — same workflow as discussed for large books.'
    );
  }

  // Give the window focus and open the system print dialog
  w.focus();
  w.print();

  // Do not auto-close — user may need the preview; they close when done
}
