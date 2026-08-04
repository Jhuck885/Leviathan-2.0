import {
  OM_FONT_STACK,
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
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing && typeof window.html2pdf === 'function') {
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
      else reject(err || new Error('script error: ' + src));
    };
    const timer = setTimeout(() => done(false, new Error('html2pdf script timeout')), timeoutMs);
    s.onload = () => done(true);
    s.onerror = () => {
      s.remove();
      done(false, new Error('script error: ' + src));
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
    : new Error('Could not load html2pdf. Disable ad-blocker for this site and retry.');
}

function waitForImages(root: HTMLElement, timeoutMs = 5000): Promise<void> {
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

const PAGE_W = '8.5in';

/**
 * Export O&M HTML to PDF.
 * Capture element is FULLY VISIBLE (opacity 1) in normal document flow —
 * previous opacity/z-index tricks produced blank 3KB PDFs.
 */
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

  // Inject page-break CSS into document head for the duration of export
  const headStyle = document.createElement('style');
  headStyle.id = 'om-pdf-export-style';
  headStyle.textContent = `
    #om-pdf-export-root {
      font-family: ${OM_FONT_STACK};
      font-size: 11px;
      line-height: 1.45;
      color: #111;
      background: #fff;
      width: ${PAGE_W};
      max-width: ${PAGE_W};
      padding: 0.4in;
      box-sizing: border-box;
    }
    #om-pdf-export-root * { box-sizing: border-box; }
    #om-pdf-export-root table { width: 100%; max-width: 100%; table-layout: fixed; }
    #om-pdf-export-root img { max-width: 100%; height: auto; display: block; }
    #om-pdf-export-root .hmi-plate img { max-height: 300px; width: auto; margin: 0 auto; }
    #om-pdf-export-root .om-cover,
    #om-pdf-export-root .om-revision,
    #om-pdf-export-root .om-toc { page-break-after: always; break-after: page; }
    #om-pdf-export-root .om-major-section { page-break-before: always; break-before: page; }
    #om-pdf-export-root .hmi-plate { page-break-inside: avoid; }
  `;
  document.head.appendChild(headStyle);

  const wrapper = document.createElement('div');
  wrapper.id = 'om-pdf-export-root';
  // CRITICAL: full opacity, in normal flow — html2canvas needs a painted element
  wrapper.setAttribute(
    'style',
    [
      'display:block',
      'position:relative',
      'width:' + PAGE_W,
      'max-width:' + PAGE_W,
      'margin:0 auto',
      'padding:0.4in',
      'box-sizing:border-box',
      'background:#ffffff',
      'color:#111111',
      'font-family:' + OM_FONT_STACK,
      'font-size:11px',
      'line-height:1.45',
      'opacity:1',
      'visibility:visible',
    ].join(';')
  );
  wrapper.innerHTML = htmlBody;
  document.body.appendChild(wrapper);

  // Force layout + paint
  void wrapper.offsetHeight;
  void wrapper.scrollHeight;

  try {
    await waitForImages(wrapper, 5000);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    await new Promise((r) => setTimeout(r, 300));

    // Sanity: element must have height
    if (wrapper.scrollHeight < 40) {
      throw new Error(
        'Export root has no content height (' +
          wrapper.scrollHeight +
          'px). Preview the document first, then try Generate PDF again.'
      );
    }

    const safeName = filename.replace(/[–—]/g, '-').replace(/[^\w.\-]+/g, '_');
    const finalName = safeName.endsWith('.pdf') ? safeName : safeName + '.pdf';

    const opt = {
      margin: 0 as number,
      filename: finalName,
      image: { type: 'jpeg' as const, quality: 0.9 },
      html2canvas: {
        scale: 1.5,
        useCORS: true,
        allowTaint: true,
        logging: false,
        backgroundColor: '#ffffff',
        scrollX: 0,
        scrollY: 0,
        windowWidth: wrapper.scrollWidth,
        windowHeight: wrapper.scrollHeight,
        imageTimeout: 4000,
      },
      jsPDF: { unit: 'in' as const, format: 'letter' as const, orientation: 'portrait' as const },
      pagebreak: { mode: ['css', 'legacy'] as string[], avoid: ['.hmi-plate'] },
    };

    const worker = html2pdf().set(opt).from(wrapper);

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
    if (mainBytes.byteLength < 5000) {
      throw new Error(
        'Generated PDF is nearly empty (' +
          mainBytes.byteLength +
          ' bytes). Content was not captured. Click Preview Document first, wait for images, then Generate PDF.'
      );
    }
    const merged = await mergePdfs(mainBytes, attachments);
    downloadBlob(new Blob([uint8ToArrayBuffer(merged)], { type: 'application/pdf' }), finalName);
  } finally {
    window.scrollTo(prevX, prevY);
    document.getElementById('om-pdf-export-root')?.remove();
    document.getElementById('om-pdf-export-style')?.remove();
  }
}
