import {
  type MediaMap,
  type SectionPdfAttachment,
  collectOrderedPdfAttachments,
} from './om-media';

type Html2PdfWorker = {
  set: (opts: Record<string, unknown>) => Html2PdfWorker;
  from: (el: HTMLElement) => Html2PdfWorker;
  save: () => Promise<void>;
  outputPdf: (type: string) => Promise<Blob | string | ArrayBuffer>;
};

type Html2PdfFn = () => Html2PdfWorker;

declare global {
  interface Window {
    html2pdf?: Html2PdfFn;
  }
}

const CDN_SOURCES = [
  'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js',
  'https://unpkg.com/html2pdf.js@0.10.1/dist/html2pdf.bundle.min.js',
  'https://cdn.jsdelivr.net/npm/html2pdf.js@0.10.1/dist/html2pdf.bundle.min.js',
];

function loadScript(src: string, timeoutMs = 15000): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof window.html2pdf === 'function') {
      resolve();
      return;
    }
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.dataset.html2pdf = '1';
    let settled = false;
    const done = (ok: boolean, err?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (ok) resolve();
      else reject(err || new Error('script error'));
    };
    const timer = setTimeout(() => done(false, new Error('html2pdf timeout')), timeoutMs);
    s.onload = () => done(true);
    s.onerror = () => {
      s.remove();
      done(false, new Error('script error'));
    };
    document.head.appendChild(s);
  });
}

async function ensureHtml2Pdf(): Promise<Html2PdfFn> {
  if (typeof window.html2pdf === 'function') return window.html2pdf;
  let lastErr: unknown;
  for (const src of CDN_SOURCES) {
    try {
      await loadScript(src);
      for (let i = 0; i < 40; i++) {
        if (typeof window.html2pdf === 'function') return window.html2pdf;
        await new Promise((r) => setTimeout(r, 50));
      }
    } catch (e) {
      lastErr = e;
    }
  }
  if (typeof window.html2pdf === 'function') return window.html2pdf;
  throw lastErr instanceof Error
    ? lastErr
    : new Error('Could not load html2pdf. Disable ad-blocker and retry.');
}

function waitForImages(root: HTMLElement, timeoutMs = 6000): Promise<void> {
  const imgs = Array.from(root.querySelectorAll('img'));
  if (!imgs.length) return Promise.resolve();
  return new Promise((resolve) => {
    let left = imgs.length;
    const stop = setTimeout(resolve, timeoutMs);
    const tick = () => {
      left -= 1;
      if (left <= 0) {
        clearTimeout(stop);
        resolve();
      }
    };
    imgs.forEach((img) => {
      if (img.complete) tick();
      else {
        img.addEventListener('load', tick, { once: true });
        img.addEventListener('error', tick, { once: true });
      }
    });
  });
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const i = dataUrl.indexOf(',');
  const b64 = i >= 0 ? dataUrl.slice(i + 1) : dataUrl;
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let n = 0; n < bin.length; n++) out[n] = bin.charCodeAt(n);
  return out;
}

function uint8ToArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

async function mergePdfs(
  mainBytes: Uint8Array,
  attachments: SectionPdfAttachment[]
): Promise<Uint8Array> {
  const { PDFDocument } = await import('pdf-lib');
  const out = await PDFDocument.create();
  const mainDoc = await PDFDocument.load(mainBytes, { ignoreEncryption: true });
  (await out.copyPages(mainDoc, mainDoc.getPageIndices())).forEach((p) => out.addPage(p));
  for (const att of attachments) {
    try {
      const bytes = dataUrlToUint8Array(att.dataUrl);
      const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
      (await out.copyPages(src, src.getPageIndices())).forEach((p) => out.addPage(p));
    } catch (err) {
      console.error('merge failed', att.fileName, err);
      throw new Error(`Could not merge PDF "${att.fileName}".`);
    }
  }
  return out.save();
}

/**
 * Prepare HTML for html2canvas:
 * - System fonts (Century Gothic often fails to paint in canvas)
 * - REMOVE page-break CSS (css page-break-before:always is the #1 cause of
 *   multi-page blank PDFs with html2pdf — content never lands on the page)
 * - Force black text / white background
 */
function prepareHtmlForCapture(html: string): string {
  let out = html;
  // Fonts
  out = out.replace(/font-family:\s*'Century Gothic'[^;"']*/gi, 'font-family:Arial,Helvetica,sans-serif');
  out = out.replace(/font-family:\s*"Century Gothic"[^;"']*/gi, 'font-family:Arial,Helvetica,sans-serif');
  // Strip page-break rules that create empty pages in html2pdf
  out = out.replace(/page-break-before\s*:\s*always\s*;?/gi, '');
  out = out.replace(/page-break-after\s*:\s*always\s*;?/gi, '');
  out = out.replace(/break-before\s*:\s*page\s*;?/gi, '');
  out = out.replace(/break-after\s*:\s*page\s*;?/gi, '');
  out = out.replace(/page-break-inside\s*:\s*avoid\s*;?/gi, '');
  return out;
}

function forceVisibleInClone(root: HTMLElement): void {
  root.style.cssText +=
    ';color:#000!important;background:#fff!important;opacity:1!important;visibility:visible!important;font-family:Arial,Helvetica,sans-serif!important;';
  root.querySelectorAll('*').forEach((n) => {
    if (!(n instanceof HTMLElement)) return;
    const s = (n.getAttribute('style') || '').toLowerCase();
    const onBlue =
      s.includes('#00468b') ||
      s.includes('00468b') ||
      s.includes('color:#fff') ||
      s.includes('color: #fff') ||
      s.includes('color:#ffffff');
    if (!onBlue) {
      n.style.setProperty('color', '#000000', 'important');
    }
    n.style.setProperty('opacity', '1', 'important');
    n.style.setProperty('visibility', 'visible', 'important');
  });
}

export async function exportOmPdf(
  htmlBody: string,
  filename: string,
  mediaMap?: MediaMap
): Promise<void> {
  if (!htmlBody || htmlBody.length < 10) {
    throw new Error('Nothing to export — document is empty.');
  }

  const html2pdf = await ensureHtml2Pdf();
  const attachments = mediaMap ? collectOrderedPdfAttachments(mediaMap) : [];

  document.getElementById('om-pdf-export-root')?.remove();

  const prevX = window.scrollX;
  const prevY = window.scrollY;
  window.scrollTo(0, 0);

  const wrapper = document.createElement('div');
  wrapper.id = 'om-pdf-export-root';
  // LOCKED: margin 0 (html2pdf) + 0.4in padding here
  wrapper.setAttribute(
    'style',
    [
      'display:block',
      'position:relative',
      'width:8.5in',
      'max-width:8.5in',
      'margin:0 auto',
      'padding:0.4in',
      'box-sizing:border-box',
      'background:#ffffff',
      'color:#000000',
      'font-family:Arial,Helvetica,sans-serif',
      'font-size:12px',
      'line-height:1.5',
      'opacity:1',
      'visibility:visible',
    ].join(';')
  );
  wrapper.innerHTML = prepareHtmlForCapture(htmlBody);
  document.body.appendChild(wrapper);

  void wrapper.offsetHeight;

  try {
    if (document.fonts?.ready) {
      try {
        await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1000))]);
      } catch {
        /* ignore */
      }
    }

    await waitForImages(wrapper, 5000);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    await new Promise((r) => setTimeout(r, 250));

    const h = wrapper.scrollHeight;
    if (h < 40) {
      throw new Error('Export root empty. Click Preview Document first, then Generate PDF.');
    }

    const safeName = filename.replace(/[–—]/g, '-').replace(/[^\w.\-]+/g, '_');
    const finalName = safeName.endsWith('.pdf') ? safeName : safeName + '.pdf';

    // NO css pagebreak mode — that was producing 55 blank pages
    const worker = html2pdf()
      .set({
        margin: 0,
        filename: finalName,
        image: { type: 'jpeg', quality: 0.95 },
        html2canvas: {
          scale: 1.5,
          useCORS: true,
          allowTaint: true,
          logging: false,
          backgroundColor: '#ffffff',
          scrollX: 0,
          scrollY: 0,
          windowWidth: Math.max(wrapper.scrollWidth, 816),
          windowHeight: h,
          imageTimeout: 5000,
          onclone: (doc: Document) => {
            const root = doc.getElementById('om-pdf-export-root');
            if (root) forceVisibleInClone(root);
          },
        },
        jsPDF: { unit: 'in', format: 'letter', orientation: 'portrait' },
        pagebreak: { mode: 'legacy' },
      })
      .from(wrapper);

    if (!attachments.length) {
      await worker.save();
      return;
    }

    const mainOut = await worker.outputPdf('blob');
    const mainBlob =
      mainOut instanceof Blob
        ? mainOut
        : new Blob([mainOut as ArrayBuffer], { type: 'application/pdf' });
    const mainBytes = new Uint8Array(await mainBlob.arrayBuffer());
    if (mainBytes.byteLength < 10000) {
      throw new Error(
        'PDF nearly empty (' + mainBytes.byteLength + ' bytes). Preview first, then retry.'
      );
    }
    const merged = await mergePdfs(mainBytes, attachments);
    downloadBlob(new Blob([uint8ToArrayBuffer(merged)], { type: 'application/pdf' }), finalName);
  } finally {
    window.scrollTo(prevX, prevY);
    document.getElementById('om-pdf-export-root')?.remove();
  }
}
