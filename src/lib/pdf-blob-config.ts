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

/** Signed download URLs are short-lived and scoped to one pathname, read-only. */
export const PDF_BLOB_URL_TTL_MS = 5 * 60 * 1000;

export const PDF_NOT_A_PDF = 'Stored file is not a PDF (missing %PDF header). Re-attach the original PDF.';

/** True when the bytes start with the PDF magic "%PDF-" (allowing up to 1 KB of leading junk, per spec practice). */
export function hasPdfMagic(bytes: Uint8Array): boolean {
  const limit = Math.min(bytes.length - 5, 1024);
  for (let i = 0; i <= limit; i++) {
    if (bytes[i] === 0x25 && bytes[i + 1] === 0x50 && bytes[i + 2] === 0x44 && bytes[i + 3] === 0x46 && bytes[i + 4] === 0x2d) {
      return true;
    }
  }
  return false;
}

/** DELETE refuses blobs uploaded longer ago than this (they may be referenced by saved drafts). */
export const PDF_BLOB_DELETE_MAX_AGE_MS = 60 * 60 * 1000;

/**
 * The orphan sweep only deletes unreferenced blobs older than this. Long enough to
 * cover drafts kept in one browser for days before Save Draft.
 */
export const PDF_BLOB_ORPHAN_GRACE_MS = 7 * 24 * 60 * 60 * 1000;

/** Finished attach-publish PDFs (signed-URL download). */
export const OM_PUBLISH_PDF_PREFIX = 'om-published/';
/** Temporary print-HTML for attach-publish when too large to inline. */
export const OM_PUBLISH_HTML_PREFIX = 'om-publish-html/';

export function isValidPublishPdfPathname(pathname: string | null | undefined): boolean {
  if (!pathname || typeof pathname !== 'string') return false;
  if (!pathname.startsWith(OM_PUBLISH_PDF_PREFIX) || pathname.length > 300) return false;
  return /^om-published\/[A-Za-z0-9._/-]+\.pdf$/.test(pathname);
}

export function isValidPublishHtmlPathname(pathname: string | null | undefined): boolean {
  if (!pathname || typeof pathname !== 'string') return false;
  if (!pathname.startsWith(OM_PUBLISH_HTML_PREFIX) || pathname.length > 300) return false;
  return /^om-publish-html\/[A-Za-z0-9._/-]+\.html$/.test(pathname);
}

/** Owner delete refused because a saved book already points at the PDF. */
export const PDF_IN_USE_MESSAGE = 'This PDF is used by a saved book, so it was kept.';
