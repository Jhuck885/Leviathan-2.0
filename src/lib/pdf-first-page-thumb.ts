/**
 * Session-only first-page PDF thumbnail via pdfjs-dist.
 * Never written into drafts or uploaded — callers keep the URL in component state.
 *
 * Worker is served same-origin from /public/pdfjs (pinned to installed pdfjs-dist;
 * see public/pdfjs/PDFJS_VERSION). No CDN / external network at runtime.
 */

let workerReady = false;

/** Same-origin worker path; must match public/pdfjs/PDFJS_VERSION ↔ package pdfjs-dist. */
export const PDFJS_WORKER_SRC = '/pdfjs/pdf.worker.min.mjs';

async function loadPdfjs() {
  const pdfjs = await import('pdfjs-dist');
  if (!workerReady) {
    if (typeof window === 'undefined') {
      // Vitest / Node: serve the same vendored worker from disk (no CDN).
      const { pathToFileURL } = await import('node:url');
      const { join } = await import('node:path');
      pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(
        join(process.cwd(), 'public/pdfjs/pdf.worker.min.mjs')
      ).href;
    } else {
      pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_SRC;
    }
    workerReady = true;
  }
  return pdfjs;
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const i = dataUrl.indexOf(',');
  const b64 = i >= 0 ? dataUrl.slice(i + 1) : dataUrl;
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let n = 0; n < bin.length; n++) out[n] = bin.charCodeAt(n);
  return out;
}

export type RenderPdfThumbOptions = {
  maxWidth?: number;
  /** Test hook: provide a canvas (e.g. @napi-rs/canvas) instead of document.createElement. */
  createCanvas?: (width: number, height: number) => {
    width: number;
    height: number;
    getContext: (id: '2d') => unknown;
    toDataURL?: (type?: string, quality?: number) => string;
    toBlob?: (cb: (b: Blob | null) => void, type?: string, quality?: number) => void;
  };
  /** When true, return a blob: object URL (caller must revoke). Default true in browser. */
  asObjectUrl?: boolean;
};

/** Render page 1 to a small JPEG (blob: URL by default). Returns null on any failure. */
export async function renderPdfFirstPageThumb(
  dataUrl: string,
  opts: RenderPdfThumbOptions = {}
): Promise<string | null> {
  if (!dataUrl || dataUrl.length < 32) return null;
  return renderFirstPage(async () => {
    const pdfjs = await loadPdfjs();
    const bytes = dataUrlToUint8Array(dataUrl);
    // Fresh Uint8Array so pdfjs gets a plain ArrayBuffer-backed TypedArray (not SAB).
    const data = Uint8Array.from(bytes);
    return { pdfjs, task: pdfjs.getDocument({ data, useSystemFonts: true, isEvalSupported: false }) };
  }, opts);
}

/** Bytes pdf.js asks for at a time; only the parts page 1 needs are read from the file. */
export const PDF_THUMB_RANGE_CHUNK = 64 * 1024;

/** Minimal file source for the range reader (a browser File/Blob, or a test stand-in). */
export type PdfThumbFileSource = {
  size: number;
  slice: (start: number, end: number) => { arrayBuffer: () => Promise<ArrayBuffer> };
};

/**
 * Same page-1 thumbnail, read from a local File by byte ranges: pdf.js fetches only the
 * cross-reference data and the objects page 1 uses, never the whole file into page memory.
 */
export async function renderPdfFileFirstPageThumb(
  file: PdfThumbFileSource,
  opts: RenderPdfThumbOptions & { onRangeRead?: (begin: number, end: number) => void } = {}
): Promise<string | null> {
  if (!file || !(file.size > 32)) return null;
  return renderFirstPage(async () => {
    const pdfjs = await loadPdfjs();
    const length = file.size;
    const firstEnd = Math.min(length, PDF_THUMB_RANGE_CHUNK);
    const initial = new Uint8Array(await file.slice(0, firstEnd).arrayBuffer());
    opts.onRangeRead?.(0, firstEnd);
    const transport = new pdfjs.PDFDataRangeTransport(length, initial);
    transport.requestDataRange = (begin: number, end: number) => {
      const stop = Math.min(end, length);
      opts.onRangeRead?.(begin, stop);
      void file
        .slice(begin, stop)
        .arrayBuffer()
        .then((buf) => transport.onDataRange(begin, new Uint8Array(buf)))
        .catch(() => transport.abort());
    };
    const task = pdfjs.getDocument({
      range: transport,
      length,
      rangeChunkSize: PDF_THUMB_RANGE_CHUNK,
      disableAutoFetch: true,
      disableStream: true,
      useSystemFonts: true,
      isEvalSupported: false,
    });
    return { pdfjs, task };
  }, opts);
}

type PdfjsModule = Awaited<ReturnType<typeof loadPdfjs>>;

async function renderFirstPage(
  open: () => Promise<{ pdfjs: PdfjsModule; task: ReturnType<PdfjsModule['getDocument']> }>,
  opts: RenderPdfThumbOptions
): Promise<string | null> {
  const maxWidth = opts.maxWidth ?? 72;
  const asObjectUrl = opts.asObjectUrl !== false;
  try {
    const { task } = await open();
    const doc = await task.promise;
    try {
      const page = await doc.getPage(1);
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(1, maxWidth / Math.max(base.width, 1));
      const viewport = page.getViewport({ scale: Math.max(scale, 0.15) });
      const w = Math.max(1, Math.floor(viewport.width));
      const h = Math.max(1, Math.floor(viewport.height));
      const canvas = opts.createCanvas
        ? opts.createCanvas(w, h)
        : document.createElement('canvas');
      if (!opts.createCanvas) {
        canvas.width = w;
        canvas.height = h;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      await page.render({
        canvasContext: ctx as CanvasRenderingContext2D,
        viewport,
      } as Parameters<typeof page.render>[0]).promise;

      if (!asObjectUrl && typeof canvas.toDataURL === 'function') {
        return canvas.toDataURL('image/jpeg', 0.72);
      }

      const blob: Blob | null = await new Promise((resolve) => {
        if (typeof canvas.toBlob === 'function') {
          canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.72);
          return;
        }
        if (typeof canvas.toDataURL === 'function') {
          const du = canvas.toDataURL('image/jpeg', 0.72);
          const i = du.indexOf(',');
          const b64 = i >= 0 ? du.slice(i + 1) : du;
          const bin = atob(b64);
          const out = new Uint8Array(bin.length);
          for (let n = 0; n < bin.length; n++) out[n] = bin.charCodeAt(n);
          resolve(new Blob([out], { type: 'image/jpeg' }));
          return;
        }
        resolve(null);
      });
      if (!blob) return null;
      if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
        return URL.createObjectURL(blob);
      }
      // Node test without URL.createObjectURL — fall back to data URL.
      if (typeof canvas.toDataURL === 'function') return canvas.toDataURL('image/jpeg', 0.72);
      return null;
    } finally {
      await doc.destroy().catch(() => {});
    }
  } catch {
    return null;
  }
}
