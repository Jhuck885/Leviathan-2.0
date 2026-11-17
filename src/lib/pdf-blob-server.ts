/** Server-only helpers for section PDFs in the private Blob store. */
import { BlobNotFoundError, get, head } from '@vercel/blob';
import { hasPdfMagic } from './pdf-blob-config';

async function readHead(stream: ReadableStream<Uint8Array>, max = 1029): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < max) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      total += value.length;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const out = new Uint8Array(Math.min(total, max));
  let off = 0;
  for (const c of chunks) {
    const take = Math.min(c.length, out.length - off);
    out.set(c.subarray(0, take), off);
    off += take;
    if (off >= out.length) break;
  }
  return out;
}

async function blobExists(pathname: string): Promise<boolean> {
  try {
    await head(pathname);
    return true;
  } catch (err) {
    if (err instanceof BlobNotFoundError) return false;
    throw err;
  }
}

export type StoredPdfStatus = 'pdf' | 'missing' | 'not-pdf';

/** Range-reads the first bytes and checks the %PDF header. A just-deleted blob counts as missing. */
export async function checkStoredPdf(pathname: string): Promise<StoredPdfStatus> {
  const got = await get(pathname, { access: 'private', headers: { Range: 'bytes=0-1028' } });
  if (!got || !got.stream) return 'missing';
  if (hasPdfMagic(await readHead(got.stream))) return 'pdf';
  return (await blobExists(pathname)) ? 'not-pdf' : 'missing';
}

/** Read an entire private Blob into memory (caller must free / not keep duplicates). */
export async function readBlobBytes(pathname: string): Promise<Uint8Array | null> {
  const got = await get(pathname, { access: 'private' });
  if (!got || !got.stream) return null;
  const reader = got.stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      chunks.push(value);
      total += value.length;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}

/**
 * Page count of a stored PDF, read on the server with the same pdf-lib load the attach screen
 * used in the browser (encrypted files still counted). Null when it cannot be read or counted.
 */
export async function countStoredPdfPages(pathname: string): Promise<number | null> {
  try {
    const bytes = await readBlobBytes(pathname);
    if (!bytes) return null;
    const { PDFDocument } = await import('pdf-lib');
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const n = doc.getPageCount();
    return n > 0 ? n : null;
  } catch {
    return null;
  }
}
