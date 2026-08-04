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

function loadScript(src: string, timeoutMs = 20000): Promise<void> {
  return new Promise((resolve, reject) => {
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
    const timer = setTimeout(() => done(false, new Error('html2pdf script timeout: ' + src)), timeoutMs);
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

  document.querySelectorAll('script[data-html2pdf]').forEach((el) => el.remove());

  let lastErr: unknown;
  for (const src of CDN_SOURCES) {
    try {
      await loadScript(src, 20000);
      for (let i = 0; i < 20; i++) {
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
    : new Error('Could not load html2pdf library. Check network / ad-blocker.');
}

/** Wait for images with a hard overall timeout (many HMI plates). */
function waitForImages(root: HTMLElement, timeoutMs = 8000): Promise<void> {
  const imgs = Array.from(root.querySelectorAll('img'));
  if (!imgs.length) return Promise.resolve();

  return new Promise((resolve) => {
    let remaining = imgs.length;
    const finish = () => {
      remaining -= 1;
      if (remaining <= 0) resolve();
    };
    const hardStop = setTimeout(() => resolve(), timeoutMs);

    imgs.forEach((img) => {
      if (img.complete && img.naturalWidth > 0) {
        finish();
        return;
      }
      const done = () => {
        img.removeEventListener('load', done);
        img.removeEventListener('error', done);
        finish();
      };
      img.addEventListener('load', done);
      img.addEventListener('error', done);
    });

    // If all already finished synchronously
    if (remaining <= 0) {
      clearTimeout(hardStop);
      resolve();
    }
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
  const mainPages = await out.copyPages(mainDoc, mainDoc.getPageIndices());
  mainPages.forEach((p) => out.addPage(p));

  for (const att of attachments) {
    try {
      const bytes = dataUrlToUint8Array(att.dataUrl);
      const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
      const pages = await out.copyPages(src, src.getPageIndices());
      pages.forEach((p) => out.addPage(p));
    } catch (err) {
      console.error('Failed to merge PDF attachment:', att.fileName, err);
      throw new Error(
        `Could not merge attached PDF "${att.fileName}". File may be encrypted or corrupt.`
      );
    }
  }

  return out.save();
}

const PAGE_WIDTH_IN = 8.5;

export async function exportOmPdf(
  htmlBody: string,
  filename: string,
  mediaMap?: MediaMap
): Promise<void> {
  if (!htmlBody || htmlBody.length < 10) {
    throw new Error('Nothing to export.');
  }

  const html2pdf = await ensureHtml2Pdf();
  const attachments = mediaMap ? collectOrderedPdfAttachments(mediaMap) : [];

  document.getElementById('om-pdf-export-root')?.remove();

  const prevScrollX = window.scrollX;
  const prevScrollY = window.scrollY;
  window.scrollTo(0, 0);

  const wrapper = document.createElement('div');
  wrapper.id = 'om-pdf-export-root';
  // Visible in-flow block so html2canvas can measure height (do NOT use visibility:hidden / off-screen zero-size)
  wrapper.setAttribute(
    'style',
    [
      'display:block',
      'position:absolute',
      'left:0',
      'top:0',
      'width:' + PAGE_WIDTH_IN + 'in',
      'max-width:' + PAGE_WIDTH_IN + 'in',
      'margin:0',
      'padding:0.4in',
      'box-sizing:border-box',
      'font-family:' + OM_FONT_STACK,
      'font-size:11px',
      'line-height:1.45',
      'color:#111111',
      'background:#ffffff',
      'z-index:-1',
      'opacity:1',
      'pointer-events:none',
    ].join(';')
  );

  const style = document.createElement('style');
  style.textContent = `
    #om-pdf-export-root {
      color: #111 !important;
      background: #fff !important;
    }
    #om-pdf-export-root, #om-pdf-export-root * {
      box-sizing: border-box !important;
    }
    #om-pdf-export-root p,
    #om-pdf-export-root h1,
    #om-pdf-export-root h2,
    #om-pdf-export-root h3,
    #om-pdf-export-root h4,
    #om-pdf-export-root td,
    #om-pdf-export-root th,
    #om-pdf-export-root span,
    #om-pdf-export-root li {
      color: inherit;
    }
    #om-pdf-export-root table {
      width: 100% !important;
      max-width: 100% !important;
      table-layout: fixed !important;
      word-wrap: break-word !important;
      overflow-wrap: break-word !important;
    }
    #om-pdf-export-root img {
      max-width: 100% !important;
      height: auto !important;
      display: block !important;
    }
    #om-pdf-export-root .om-page {
      width: 100% !important;
      max-width: 100% !important;
      position: relative !important;
      float: none !important;
      display: block !important;
      min-height: 0 !important;
      height: auto !important;
    }
    #om-pdf-export-root .om-cover {
      page-break-after: always;
      break-after: page;
      display: block !important;
      min-height: 0 !important;
      height: auto !important;
    }
    #om-pdf-export-root .om-revision {
      page-break-after: always;
      break-after: page;
      min-height: 0 !important;
      height: auto !important;
    }
    #om-pdf-export-root .om-toc {
      page-break-after: always;
      break-after: page;
    }
    #om-pdf-export-root .om-major-section {
      page-break-before: always;
      break-before: page;
    }
    #om-pdf-export-root .hmi-plate {
      page-break-inside: avoid;
    }
  `;
  wrapper.appendChild(style);

  const inner = document.createElement('div');
  inner.setAttribute('style', 'width:100%;margin:0;padding:0;color:#111;background:#fff;');
  inner.innerHTML = htmlBody;
  wrapper.appendChild(inner);
  document.body.appendChild(wrapper);

  // Force layout
  void wrapper.offsetHeight;

  try {
    await waitForImages(wrapper, 8000);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    await new Promise((r) => setTimeout(r, 400));

    const safeName = filename.replace(/[–—]/g, '-').replace(/[^\w.\-]+/g, '_');
    const finalName = safeName.endsWith('.pdf') ? safeName : safeName + '.pdf';

    const worker = html2pdf()
      .set({
        margin: 0,
        filename: finalName,
        image: { type: 'jpeg', quality: 0.92 },
        html2canvas: {
          scale: 1.25,
          useCORS: true,
          allowTaint: true,
          logging: false,
          backgroundColor: '#ffffff',
          scrollX: 0,
          scrollY: 0,
          windowWidth: Math.ceil(PAGE_WIDTH_IN * 96),
          imageTimeout: 8000,
          removeContainer: true,
        },
        jsPDF: { unit: 'in', format: 'letter', orientation: 'portrait' },
        pagebreak: { mode: ['css', 'legacy'], avoid: ['.hmi-plate'] },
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
    const merged = await mergePdfs(mainBytes, attachments);
    downloadBlob(
      new Blob([uint8ToArrayBuffer(merged)], { type: 'application/pdf' }),
      finalName
    );
  } finally {
    window.scrollTo(prevScrollX, prevScrollY);
    setTimeout(() => {
      document.getElementById('om-pdf-export-root')?.remove();
    }, 500);
  }
}
