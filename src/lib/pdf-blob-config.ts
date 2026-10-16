/** Server/shared config for section PDF storage in a private Vercel Blob store. */

export const PDF_BLOB_PREFIX = 'om-pdfs/';

export const PDF_BLOB_NOT_CONFIGURED =
  'PDF storage is not configured (BLOB_READ_WRITE_TOKEN is missing). Attached PDFs stay in this browser session only.';

export function pdfBlobConfigured(): boolean {
  return !!(process.env.BLOB_READ_WRITE_TOKEN || '').trim();
}

/** Only our own prefix, a .pdf name, and no path tricks. */
export function isValidPdfBlobPathname(pathname: unknown): pathname is string {
  if (typeof pathname !== 'string') return false;
  if (!pathname.startsWith(PDF_BLOB_PREFIX) || pathname.length > 300) return false;
  if (pathname.includes('..') || pathname.includes('\\') || pathname.includes('//')) return false;
  return /\.pdf$/i.test(pathname);
}
