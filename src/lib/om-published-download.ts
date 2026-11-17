/**
 * Download of the finished attach-publish PDF. The browser's download manager streams it
 * to disk from a same-origin route, so the page never holds the PDF bytes. A Blob signed
 * URL cannot carry a Content-Disposition file name, so the route sets it: the saved file
 * keeps the book's name, as before.
 */

export const PUBLISHED_PDF_ROUTE = '/api/om/published-pdf';

export function publishedPdfFileName(title: string): string {
  return title.endsWith('.pdf') ? title : `${title}.pdf`;
}

export function publishedPdfDownloadHref(pathname: string, title: string): string {
  return (
    `${PUBLISHED_PDF_ROUTE}?pathname=${encodeURIComponent(pathname)}` +
    `&name=${encodeURIComponent(publishedPdfFileName(title))}`
  );
}

/** RFC 6266 attachment header: ASCII fallback plus the exact UTF-8 name. */
export function publishedPdfContentDisposition(name: string): string {
  const fileName = publishedPdfFileName(name.replace(/[\r\n"\\/]+/g, '_'));
  const ascii = fileName.replace(/[^\x20-\x7e]/g, '_');
  const utf8 = encodeURIComponent(fileName).replace(/['()*]/g, (c) =>
    '%' + c.charCodeAt(0).toString(16).toUpperCase()
  );
  return `attachment; filename="${ascii}"; filename*=UTF-8''${utf8}`;
}

/** Start a native browser download of a same-origin URL (no fetch, no in-page bytes). */
export function startNativeDownload(href: string, fileName: string): void {
  const a = document.createElement('a');
  a.href = href;
  a.download = fileName;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}
