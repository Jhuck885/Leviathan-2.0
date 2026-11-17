// @vitest-environment jsdom
import * as React from 'react';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { SectionPdfAttach } from '@/components/SectionPdfAttach';
import type { SectionMedia, SectionPdfAttachment } from '@/lib/om-media';

const g = globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean; React: typeof React };
g.IS_REACT_ACT_ENVIRONMENT = true;
g.React = React;

const { upload, fileThumb, dataThumb } = vi.hoisted(() => ({
  upload: vi.fn(),
  fileThumb: vi.fn(async () => null),
  dataThumb: vi.fn(async () => null),
}));

vi.mock('@/lib/pdf-blob-client', () => ({
  PdfInvalidError: class PdfInvalidError extends Error {},
  deleteUnsavedPdfBlob: vi.fn(async () => false),
  uploadPdfAndScheduleSave: upload,
}));
vi.mock('@/lib/pdf-first-page-thumb', () => ({
  renderPdfFirstPageThumb: dataThumb,
  renderPdfFileFirstPageThumb: fileThumb,
}));

let root: Root | null = null;
let readAsDataURL: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  upload.mockReset();
  fileThumb.mockClear();
  dataThumb.mockClear();
  readAsDataURL = vi.spyOn(FileReader.prototype, 'readAsDataURL');
  vi.spyOn(window, 'alert').mockImplementation(() => {});
  vi.spyOn(window, 'confirm').mockImplementation(() => true);
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

async function pdfFile(name: string, pages: number): Promise<File> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage();
  return new File([(await doc.save()) as BlobPart], name, { type: 'application/pdf' });
}

/** A File whose size reads as `size` without allocating it (limit checks only look at size). */
function sizedFile(name: string, size: number): File {
  const f = new File(['%PDF-1.7'], name, { type: 'application/pdf' });
  Object.defineProperty(f, 'size', { value: size });
  return f;
}

async function attach(files: File[], opts: { pdfs?: SectionPdfAttachment[]; bookPdfBytes?: number } = {}) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const changes: SectionMedia[] = [];
  const media: SectionMedia = { images: [], tables: [], alerts: [], pdfs: opts.pdfs || [] };
  await act(async () => {
    root = createRoot(host);
    root.render(
      createElement(SectionPdfAttach, {
        sectionId: 's7',
        media,
        onChange: (next: SectionMedia) => changes.push(next),
        bookPdfBytes: opts.bookPdfBytes,
      })
    );
  });
  const input = host.querySelector('input[type="file"]:not([data-pdf-replace-input])') as HTMLInputElement;
  Object.defineProperty(input, 'files', { value: files, configurable: true });
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 50));
  });
  return changes;
}

describe('attach uploads directly (no browser read of the file)', () => {
  it('stores the PDF with the server page count, no dataUrl, and a range-read thumbnail', async () => {
    upload.mockImplementation(async (file: File, deps: { onPageCount?: (n: number | null) => void }) => {
      deps.onPageCount?.(4);
      return { pathname: 'om-pdfs/a-x.pdf', size: file.size };
    });
    const file = await pdfFile('Cutsheet.pdf', 4);
    const changes = await attach([file]);
    expect(upload).toHaveBeenCalledTimes(1);
    expect(readAsDataURL).not.toHaveBeenCalled();
    const pdf = changes.at(-1)!.pdfs![0];
    expect(pdf).toMatchObject({
      fileName: 'Cutsheet.pdf',
      dataUrl: '',
      byteSize: file.size,
      pageCount: 4,
      blob: { pathname: 'om-pdfs/a-x.pdf', size: file.size },
    });
    expect(fileThumb).toHaveBeenCalledWith(file);
    expect(dataThumb).not.toHaveBeenCalled();
  });

  it('counts pages in the browser only when the server could not (same count as before)', async () => {
    upload.mockImplementation(async (file: File, deps: { onPageCount?: (n: number | null) => void }) => {
      deps.onPageCount?.(null);
      return { pathname: 'om-pdfs/b-x.pdf', size: file.size };
    });
    const changes = await attach([await pdfFile('B.pdf', 3)]);
    const pdf = changes.at(-1)!.pdfs![0];
    expect(readAsDataURL).toHaveBeenCalledTimes(1);
    expect(pdf.pageCount).toBe(3);
    expect(pdf.dataUrl).toBe('');
    expect(fileThumb).toHaveBeenCalled();
  });

  it('a failed upload keeps the PDF for this session with its bytes, as before', async () => {
    upload.mockRejectedValue(new Error('store down'));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const changes = await attach([await pdfFile('C.pdf', 2)]);
    const pdf = changes.at(-1)!.pdfs![0];
    expect(pdf.blob).toBeUndefined();
    expect(pdf.dataUrl.startsWith('data:application/pdf')).toBe(true);
    expect(pdf.pageCount).toBe(2);
    expect(dataThumb).toHaveBeenCalledWith(pdf.dataUrl);
  });
});

describe('attach-screen limits match the server', () => {
  it('rejects a PDF over 80 MB before uploading', async () => {
    const changes = await attach([sizedFile('Huge.pdf', 80_000_001)]);
    expect(upload).not.toHaveBeenCalled();
    expect(changes).toHaveLength(0);
    expect(window.alert).toHaveBeenCalledWith(
      'PDF is too large (80.0 MB). Max for one attached PDF is 80 MB.\n\nGenerate PDF takes attached PDFs up to 80 MB each and 100 MB in total. Split the PDF, then attach the parts.'
    );
  });

  it('takes a PDF of exactly 80 MB', async () => {
    upload.mockImplementation(async (file: File, deps: { onPageCount?: (n: number | null) => void }) => {
      deps.onPageCount?.(1);
      return { pathname: 'om-pdfs/e.pdf', size: file.size };
    });
    await attach([sizedFile('Edge.pdf', 80_000_000)]);
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it('rejects a PDF that would take the book over 100 MB in total', async () => {
    const changes = await attach([sizedFile('More.pdf', 20_000_000)], { bookPdfBytes: 90_000_000 });
    expect(upload).not.toHaveBeenCalled();
    expect(changes).toHaveLength(0);
    expect(window.alert).toHaveBeenCalledWith(
      'PDF is too large for this book (20.0 MB). Attached PDFs would total 110.0 MB; max is 100 MB in total.\n\nRemove or split attached PDFs, then attach again.'
    );
  });

  it('counts earlier files of the same pick toward the total', async () => {
    upload.mockImplementation(async (file: File, deps: { onPageCount?: (n: number | null) => void }) => {
      deps.onPageCount?.(1);
      return { pathname: `om-pdfs/${file.name}`, size: file.size };
    });
    await attach([sizedFile('One.pdf', 60_000_000), sizedFile('Two.pdf', 50_000_000)]);
    expect(upload).toHaveBeenCalledTimes(1);
    expect(window.alert).toHaveBeenCalledWith(expect.stringContaining('would total 110.0 MB'));
  });
});
