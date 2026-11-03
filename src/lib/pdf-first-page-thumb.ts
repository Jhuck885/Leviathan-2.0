/**
 * Session-only first-page PDF thumbnail via pdfjs-dist.
 * Never written into drafts or uploaded — callers keep the data URL in component state.
 */
let workerReady = false;

async function loadPdfjs() {
  const pdfjs = await import('pdfjs-dist');
  if (!workerReady) {
    // CDN worker matches the installed package version; failure falls back to no thumb.
    pdfjs.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;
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

/** Render page 1 to a small JPEG data URL. Returns null on any failure. */
export async function renderPdfFirstPageThumb(
  dataUrl: string,
  opts: { maxWidth?: number } = {}
): Promise<string | null> {
  if (!dataUrl || dataUrl.length < 32) return null;
  const maxWidth = opts.maxWidth ?? 72;
  try {
    const pdfjs = await loadPdfjs();
    const bytes = dataUrlToUint8Array(dataUrl);
    // Fresh Uint8Array so pdfjs gets a plain ArrayBuffer-backed TypedArray (not SAB).
    const data = Uint8Array.from(bytes);
    const task = pdfjs.getDocument({ data, useSystemFonts: true });
    const doc = await task.promise;
    try {
      const page = await doc.getPage(1);
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(1, maxWidth / Math.max(base.width, 1));
      const viewport = page.getViewport({ scale: Math.max(scale, 0.15) });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      await page.render({ canvasContext: ctx, viewport }).promise;
      return canvas.toDataURL('image/jpeg', 0.72);
    } finally {
      await doc.destroy().catch(() => {});
    }
  } catch {
    return null;
  }
}
