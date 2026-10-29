/**
 * Duplicate om-pdfs/ blobs referenced by a draft so a Save-copy Master owns its own
 * pathnames (uploads already use a random suffix; copies get a new one too).
 */
import { randomBytes } from 'node:crypto';
import { copy as vercelCopy, del as vercelDel } from '@vercel/blob';
import { PDF_BLOB_PREFIX, isValidPdfBlobPathname, pdfBlobConfigured } from './pdf-blob-config';
import { collectReferencedPathnames } from './pdf-blob-sweep';

export type BlobCopyDeps = {
  /** Copy one blob; return the pathname that was actually written (may include a random suffix). */
  copyBlob: (fromPathname: string, toPathname: string) => Promise<{ pathname: string }>;
  deleteBlob: (pathname: string) => Promise<void>;
  configured?: () => boolean;
};

/** Production deps over the private Vercel Blob store. */
export function defaultBlobCopyDeps(): BlobCopyDeps {
  return {
    configured: pdfBlobConfigured,
    copyBlob: async (fromPathname, toPathname) => {
      const res = await vercelCopy(fromPathname, toPathname, {
        access: 'private',
        addRandomSuffix: true,
        contentType: 'application/pdf',
      });
      return { pathname: res.pathname };
    },
    deleteBlob: async (pathname) => {
      await vercelDel(pathname);
    },
  };
}

/**
 * Destination base for a copy. The Blob SDK's addRandomSuffix (same as uploads) makes the
 * final pathname unique; the short hex here keeps bases distinct when the suffix is mocked off.
 */
export function pdfCopyDestBase(sourcePathname: string): string {
  const rest = sourcePathname.startsWith(PDF_BLOB_PREFIX)
    ? sourcePathname.slice(PDF_BLOB_PREFIX.length)
    : sourcePathname;
  const stem = rest.replace(/\.pdf$/i, '').replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 80) || 'pack';
  return `${PDF_BLOB_PREFIX}${stem}-dup-${randomBytes(4).toString('hex')}.pdf`;
}

/** Rewrite every string occurrence of each old pathname (longest first) inside a JSON value. */
export function rewritePdfPathnames<T>(value: T, map: Map<string, string>): T {
  if (map.size === 0) return value;
  const pairs = [...map.entries()].sort((a, b) => b[0].length - a[0].length);
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') {
      let s = v;
      for (const [from, to] of pairs) {
        if (s.includes(from)) s = s.split(from).join(to);
      }
      return s;
    }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, val] of Object.entries(v as Record<string, unknown>)) out[k] = walk(val);
      return out;
    }
    return v;
  };
  return walk(value) as T;
}

export class PdfBlobDuplicateError extends Error {
  constructor(message: string, readonly cause?: unknown) {
    super(message);
    this.name = 'PdfBlobDuplicateError';
  }
}

/**
 * Copy every om-pdfs/ blob referenced in `content` to a new pathname and rewrite the refs.
 * On failure: best-effort delete any blobs already copied, then throw PdfBlobDuplicateError.
 * No refs → no-op. Refs but store not configured → throw (cannot leave shared pathnames).
 */
export async function duplicateReferencedPdfBlobs<T>(
  content: T,
  deps: BlobCopyDeps = defaultBlobCopyDeps()
): Promise<{ content: T; created: string[]; map: Map<string, string> }> {
  const refs = [...collectReferencedPathnames([content])].filter(isValidPdfBlobPathname);
  if (refs.length === 0) return { content, created: [], map: new Map() };

  const configured = deps.configured ? deps.configured() : true;
  if (!configured) {
    throw new PdfBlobDuplicateError('PDF blob store is not configured; cannot duplicate attached PDFs.');
  }

  const map = new Map<string, string>();
  const created: string[] = [];
  try {
    for (const from of refs) {
      const destBase = pdfCopyDestBase(from);
      const res = await deps.copyBlob(from, destBase);
      const to = String(res.pathname || '').trim();
      if (!isValidPdfBlobPathname(to)) {
        throw new PdfBlobDuplicateError('Copy produced an invalid PDF pathname.');
      }
      if (to === from) {
        throw new PdfBlobDuplicateError('Copy did not produce a new PDF pathname.');
      }
      map.set(from, to);
      created.push(to);
    }
    return { content: rewritePdfPathnames(content, map), created, map };
  } catch (err) {
    for (const p of created) {
      try {
        await deps.deleteBlob(p);
      } catch {
        /* best-effort */
      }
    }
    if (err instanceof PdfBlobDuplicateError) throw err;
    throw new PdfBlobDuplicateError('Could not duplicate attached PDFs.', err);
  }
}

/** Best-effort delete of pathnames created during a failed Save-copy (Master row never committed). */
export async function bestEffortDeletePdfBlobs(
  pathnames: string[],
  deps: Pick<BlobCopyDeps, 'deleteBlob'> = defaultBlobCopyDeps()
): Promise<void> {
  for (const p of pathnames) {
    if (!isValidPdfBlobPathname(p)) continue;
    try {
      await deps.deleteBlob(p);
    } catch {
      /* best-effort */
    }
  }
}
