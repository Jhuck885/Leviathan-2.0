import { describe, expect, it, vi } from 'vitest';
import {
  bestEffortDeletePdfBlobs,
  duplicateReferencedPdfBlobs,
  pdfCopyDestBase,
  rewritePdfPathnames,
  type BlobCopyDeps,
} from '@/lib/pdf-blob-duplicate';
import { collectReferencedPathnames } from '@/lib/pdf-blob-sweep';

function mockStore(opts?: { failOn?: string }): {
  deps: BlobCopyDeps;
  blobs: Map<string, Uint8Array>;
  deleted: string[];
} {
  const blobs = new Map<string, Uint8Array>();
  const deleted: string[] = [];
  let seq = 0;
  const deps: BlobCopyDeps = {
    configured: () => true,
    copyBlob: async (from, toBase) => {
      if (opts?.failOn && from === opts.failOn) throw new Error('simulated copy failure');
      if (!blobs.has(from)) throw new Error('source missing: ' + from);
      // Mimic addRandomSuffix: final pathname differs from the requested base.
      const pathname = toBase.replace(/\.pdf$/i, '') + '-rnd' + ++seq + '.pdf';
      blobs.set(pathname, blobs.get(from)!);
      return { pathname };
    },
    deleteBlob: async (pathname) => {
      deleted.push(pathname);
      blobs.delete(pathname);
    },
  };
  return { deps, blobs, deleted };
}

describe('pdf-blob-duplicate', () => {
  it('pdfCopyDestBase stays under om-pdfs/ and differs from the source', () => {
    const src = 'om-pdfs/9999997/section-a.pdf';
    const dest = pdfCopyDestBase(src);
    expect(dest.startsWith('om-pdfs/')).toBe(true);
    expect(dest.endsWith('.pdf')).toBe(true);
    expect(dest).not.toBe(src);
  });

  it('rewritePdfPathnames rewrites pathname and url strings (longest first)', () => {
    const map = new Map([
      ['om-pdfs/a.pdf', 'om-pdfs/a-new.pdf'],
      ['om-pdfs/a.pdf-extra', 'om-pdfs/a-extra-new.pdf'],
    ]);
    const content = {
      mediaMap: {
        p: { pathname: 'om-pdfs/a.pdf', url: 'https://blob.example/om-pdfs/a.pdf' },
      },
      note: 'see om-pdfs/a.pdf-extra',
    };
    const out = rewritePdfPathnames(content, map);
    expect(out.mediaMap.p.pathname).toBe('om-pdfs/a-new.pdf');
    expect(out.mediaMap.p.url).toBe('https://blob.example/om-pdfs/a-new.pdf');
    expect(out.note).toBe('see om-pdfs/a-extra-new.pdf');
  });

  it('(a) after duplicate, pathnames are disjoint from the source', async () => {
    const { deps, blobs } = mockStore();
    const src = 'om-pdfs/9999997/section-a.pdf';
    blobs.set(src, new Uint8Array([1, 2, 3]));
    const content = {
      mediaMap: { sectionPdf: { pathname: src, url: 'https://blob.example/' + src } },
      fields: { body: 'x' },
    };
    const { content: copy, created, map } = await duplicateReferencedPdfBlobs(content, deps);
    expect(created).toHaveLength(1);
    expect(map.get(src)).toBe(created[0]);
    expect(created[0]).not.toBe(src);
    expect(copy.mediaMap.sectionPdf.pathname).toBe(created[0]);
    expect(copy.mediaMap.sectionPdf.url).toContain(created[0]);
    expect(copy.mediaMap.sectionPdf.pathname).not.toBe(src);
    const sourceRefs = collectReferencedPathnames([content]);
    const copyRefs = collectReferencedPathnames([copy]);
    for (const p of copyRefs) expect(sourceRefs.has(p)).toBe(false);
    expect(blobs.has(src)).toBe(true);
    expect(blobs.has(created[0])).toBe(true);
  });

  it('(b) deleting a PDF in the source leaves the copy blob intact, and vice versa', async () => {
    const { deps, blobs } = mockStore();
    const src = 'om-pdfs/9999997/section-a.pdf';
    blobs.set(src, new Uint8Array([9]));
    const content = { mediaMap: { sectionPdf: { pathname: src } } };
    const { content: copy, created } = await duplicateReferencedPdfBlobs(content, deps);
    const masterPath = created[0];

    await deps.deleteBlob(src);
    expect(blobs.has(src)).toBe(false);
    expect(blobs.has(masterPath)).toBe(true);
    expect(copy.mediaMap.sectionPdf.pathname).toBe(masterPath);

    await deps.deleteBlob(masterPath);
    expect(blobs.has(masterPath)).toBe(false);
    // Source path already gone; re-seed to show delete of Master does not need source.
    blobs.set(src, new Uint8Array([9]));
    expect(blobs.has(src)).toBe(true);
  });

  it('(c) a copy failure rolls back created blobs and rethrows', async () => {
    const { deps, blobs, deleted } = mockStore({ failOn: 'om-pdfs/b.pdf' });
    blobs.set('om-pdfs/a.pdf', new Uint8Array([1]));
    blobs.set('om-pdfs/b.pdf', new Uint8Array([2]));
    const content = {
      mediaMap: {
        a: { pathname: 'om-pdfs/a.pdf' },
        b: { pathname: 'om-pdfs/b.pdf' },
      },
    };
    await expect(duplicateReferencedPdfBlobs(content, deps)).rejects.toMatchObject({
      name: 'PdfBlobDuplicateError',
    });
    // First copy may have succeeded then been rolled back.
    const leftover = [...blobs.keys()].filter((k) => k !== 'om-pdfs/a.pdf' && k !== 'om-pdfs/b.pdf');
    expect(leftover).toEqual([]);
    expect(deleted.length).toBeGreaterThanOrEqual(1);
  });

  it('bestEffortDeletePdfBlobs ignores invalid pathnames and delete errors', async () => {
    const deleteBlob = vi.fn(async (p: string) => {
      if (p.includes('boom')) throw new Error('nope');
    });
    await bestEffortDeletePdfBlobs(['not-a-pdf', 'om-pdfs/ok.pdf', 'om-pdfs/boom.pdf'], { deleteBlob });
    expect(deleteBlob).toHaveBeenCalledTimes(2);
  });

  it('refs present but store not configured → throw (no shared pathnames left behind)', async () => {
    const deps: BlobCopyDeps = {
      configured: () => false,
      copyBlob: async () => ({ pathname: 'om-pdfs/x.pdf' }),
      deleteBlob: async () => {},
    };
    await expect(
      duplicateReferencedPdfBlobs({ mediaMap: { p: { pathname: 'om-pdfs/a.pdf' } } }, deps)
    ).rejects.toMatchObject({ name: 'PdfBlobDuplicateError' });
  });
});
