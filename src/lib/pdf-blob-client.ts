import type { MediaMap, SectionPdfAttachment, SectionPdfBlobRef } from './om-media';
import { PDF_BLOB_PREFIX, PDF_NOT_A_PDF, hasPdfMagic } from './pdf-blob-config';

/** Pathnames uploaded in this browser session that no saved draft can reference yet. */
const uploadedThisSession = new Set<string>();

/** Progress event from @vercel/blob/client upload (loaded / total / percentage). */
export type PdfUploadProgress = { loaded: number; total: number; percentage: number };

export type UploadPdfToBlobOptions = {
  onUploadProgress?: (event: PdfUploadProgress) => void;
  /** Forwarded to @vercel/blob/client upload — abort cancels the in-flight PUT. */
  abortSignal?: AbortSignal;
  /** Page count the server read from the stored file (null when the check could not count). */
  onPageCount?: (pageCount: number | null) => void;
};

/** Upload a PDF to the private store via the auth-gated token route. Throws with a readable message. */
export async function uploadPdfToBlob(
  file: File,
  opts: UploadPdfToBlobOptions = {}
): Promise<SectionPdfBlobRef> {
  const { upload } = await import('@vercel/blob/client');
  const safe = file.name.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/\.pdf$/i, '').slice(0, 80) || 'pack';
  const res = await upload(`${PDF_BLOB_PREFIX}${safe}.pdf`, file, {
    access: 'private',
    handleUploadUrl: '/api/pdf-blobs/upload',
    contentType: 'application/pdf',
    onUploadProgress: opts.onUploadProgress,
    abortSignal: opts.abortSignal,
  });
  uploadedThisSession.add(res.pathname);
  try {
    const pageCount = await verifyUploadedPdf(res.pathname);
    opts.onPageCount?.(pageCount);
  } catch (err) {
    if (err instanceof PdfInvalidError) uploadedThisSession.delete(res.pathname);
    throw err;
  }
  return { pathname: res.pathname, size: file.size };
}

export const PDF_INVALID_MESSAGE = "That file isn't a valid PDF. It was not attached.";

/** The uploaded file failed the %PDF check; the server already deleted it. */
export class PdfInvalidError extends Error {
  constructor() {
    super(PDF_INVALID_MESSAGE);
    this.name = 'PdfInvalidError';
  }
}

/**
 * Ask the server to check the %PDF header of a just-uploaded blob (deleted there if invalid)
 * and count its pages, so the browser never reads the file. Resolves to the page count, or
 * null when the server could not give one.
 * Only a 415 rejects the attach. A 404 is retried (the blob may not be readable yet); a
 * persistent 404, any other status or a network error lets the attach proceed, since the
 * file route still checks %PDF when the PDF is read.
 */
export async function verifyUploadedPdf(
  pathname: string,
  doFetch: typeof fetch = fetch,
  wait: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms))
): Promise<number | null> {
  const delays = [500, 1000];
  for (let attempt = 0; ; attempt++) {
    let status: number;
    let res: Response;
    try {
      res = await doFetch('/api/pdf-blobs/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pathname }),
      });
      status = res.status;
    } catch {
      console.warn('PDF verify unavailable (network error); attaching anyway.');
      return null;
    }
    if (status >= 200 && status < 300) {
      const data = (await res.json().catch(() => ({}))) as { pageCount?: unknown };
      const n = data?.pageCount;
      return typeof n === 'number' && Number.isInteger(n) && n > 0 ? n : null;
    }
    if (status === 415) throw new PdfInvalidError();
    if (status === 404 && attempt < delays.length) {
      await wait(delays[attempt]);
      continue;
    }
    console.warn('PDF verify returned ' + status + '; attaching anyway.');
    return null;
  }
}

/** Event OmBuilder listens for to run Save Draft (postDraft(false)). */
export const DRAFT_SAVE_EVENT = 'mci-om-save-draft';

type UploadAndSaveDeps = {
  upload?: (file: File) => Promise<SectionPdfBlobRef>;
  schedule?: (fn: () => void) => void;
  requestSave?: () => void;
  onUploadProgress?: (event: PdfUploadProgress) => void;
  abortSignal?: AbortSignal;
  onPageCount?: (pageCount: number | null) => void;
};

/**
 * Upload, then ask the builder to save the draft so the blob reference reaches
 * the server (even with AutoSave off). The save is scheduled for the next tick,
 * after the caller has put the attachment into the media map. No save on failure.
 */
export async function uploadPdfAndScheduleSave(file: File, deps: UploadAndSaveDeps = {}): Promise<SectionPdfBlobRef> {
  const ref = await (deps.upload
    ? deps.upload(file)
    : uploadPdfToBlob(file, {
        onUploadProgress: deps.onUploadProgress,
        abortSignal: deps.abortSignal,
        onPageCount: deps.onPageCount,
      }));
  const requestSave = deps.requestSave || (() => window.dispatchEvent(new Event(DRAFT_SAVE_EVENT)));
  (deps.schedule || ((fn) => window.setTimeout(fn, 0)))(requestSave);
  return ref;
}

/** Call after a successful Save Draft: those blobs may now be referenced and must not be auto-deleted. */
export function markPdfBlobsSaved(): void {
  uploadedThisSession.clear();
}

/**
 * Best-effort delete when a pack is removed. Only blobs uploaded in this session
 * (never saved into a draft, so no draft or draft copy points at them) are deleted;
 * anything else is left for a later sweep. Never throws.
 */
export async function deleteUnsavedPdfBlob(
  pathname: string | undefined,
  doFetch: typeof fetch = fetch
): Promise<boolean> {
  if (!pathname || !uploadedThisSession.has(pathname)) return false;
  try {
    const res = await doFetch('/api/pdf-blobs/file?pathname=' + encodeURIComponent(pathname), { method: 'DELETE' });
    if (res.ok) uploadedThisSession.delete(pathname);
    return res.ok;
  } catch {
    return false;
  }
}

/** Test hook. */
export function _trackUploadedForTest(pathname: string): void {
  uploadedThisSession.add(pathname);
}

async function fetchPdfDataUrl(pathname: string, doFetch: typeof fetch = fetch): Promise<string> {
  const res = await doFetch('/api/pdf-blobs/file?pathname=' + encodeURIComponent(pathname), {
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || typeof data.url !== 'string') {
    throw new Error(data.error || `PDF download failed (${res.status})`);
  }
  // Direct download from Blob via the short-lived signed URL (no function size cap).
  const file = await doFetch(data.url, { cache: 'no-store' });
  if (!file.ok) throw new Error(`PDF download failed (${file.status})`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!hasPdfMagic(bytes)) throw new Error(PDF_NOT_A_PDF);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return 'data:application/pdf;base64,' + btoa(bin);
}

export { fetchPdfDataUrl as _fetchPdfDataUrlForTest };

/**
 * Fill in bytes for PDFs that only have a blob reference (e.g. after draft load).
 * Local bytes are never replaced. Returns per-file errors instead of throwing.
 */
export async function hydratePdfBlobs(
  mediaMap: MediaMap,
  fetchDataUrl: (pathname: string) => Promise<string> = fetchPdfDataUrl
): Promise<{ mediaMap: MediaMap; errors: string[] }> {
  const errors: string[] = [];
  const out: MediaMap = { ...mediaMap };
  for (const [key, media] of Object.entries(mediaMap || {})) {
    if (!media?.pdfs?.length) continue;
    const pdfs: SectionPdfAttachment[] = [];
    for (const p of media.pdfs) {
      if ((p.dataUrl && p.dataUrl.length > 32) || !p.blob) {
        pdfs.push(p);
        continue;
      }
      try {
        pdfs.push({ ...p, dataUrl: await fetchDataUrl(p.blob.pathname) });
      } catch (err) {
        errors.push(`${p.fileName}: ${err instanceof Error ? err.message : String(err)}`);
        pdfs.push(p);
      }
    }
    out[key] = { ...media, pdfs };
  }
  return { mediaMap: out, errors };
}
