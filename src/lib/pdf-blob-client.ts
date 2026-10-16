import type { MediaMap, SectionPdfAttachment, SectionPdfBlobRef } from './om-media';
import { PDF_BLOB_PREFIX } from './pdf-blob-config';

/** Upload a PDF to the private store via the auth-gated token route. Throws with a readable message. */
export async function uploadPdfToBlob(file: File): Promise<SectionPdfBlobRef> {
  const { upload } = await import('@vercel/blob/client');
  const safe = file.name.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/\.pdf$/i, '').slice(0, 80) || 'pack';
  const res = await upload(`${PDF_BLOB_PREFIX}${safe}.pdf`, file, {
    access: 'private',
    handleUploadUrl: '/api/pdf-blobs/upload',
    contentType: 'application/pdf',
  });
  return { pathname: res.pathname, size: file.size };
}

async function fetchPdfDataUrl(pathname: string): Promise<string> {
  const res = await fetch('/api/pdf-blobs/file?pathname=' + encodeURIComponent(pathname), {
    cache: 'no-store',
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || `PDF download failed (${res.status})`);
  }
  const blob = await res.blob();
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read downloaded PDF.'));
    reader.readAsDataURL(blob);
  });
}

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
