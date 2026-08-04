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

function loadScript(src: string, timeoutMs = 20000): Promise<void> {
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
    const timer = setTimeout(() => done(false, new Error('timeout')), timeoutMs);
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
      for (let i = 0; i < 30; i++) {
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

function waitForImages(doc: Document, timeoutMs = 8000): Promise<void> {
  const imgs = Array.from(doc.images || []);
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

/** Minimal CSS for isolated iframe — no Tailwind, no app styles */
const IFRAME_CSS = `
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: #ffffff;
    color: #000000;
    font-family: Arial, Helvetica, sans-serif;
    font-size: 11px;
    line-height: 1.45;
  }
  #root {
    width: 8.5in;
    max-width: 8.5in;
    padding: 0.4in;
    margin: 0;
    background: #ffffff;
    color: #000000;
  }
  p, h1, h2, h3, h4, h5, td, th, span, li, div, a, strong, label {
    color: inherit;
  }
  table { width: 100%; max-width: 100%; table-layout: fixed; border-collapse: collapse; }
  img { max-width: 100%; height: auto; display: block; }
  .hmi-plate img { max-height: 320px; width: auto; margin: 0 auto; }
  .om-cover, .om-revision, .om-toc { page-break-after: always; }
  .om-major-section { page-break-before: always; }
`;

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

  // Remove any prior iframe
  document.getElementById('om-pdf-iframe')?.remove();

  const iframe = document.createElement('iframe');
  iframe.id = 'om-pdf-iframe';
  iframe.setAttribute(
    'style',
    [
      'position:fixed',
      'left:0',
      'top:0',
      'width:8.5in',
      'height:100vh',
      'border:0',
      'margin:0',
      'padding:0',
      'background:#fff',
      'z-index:2147483646',
      'opacity:1',
    ].join(';')
  );
  document.body.appendChild(iframe);

  const idoc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!idoc) {
    iframe.remove();
    throw new Error('Could not create PDF capture frame.');
  }

  idoc.open();
  idoc.write(
    '<!DOCTYPE html><html><head><meta charset="utf-8">' +
      '<style>' +
      IFRAME_CSS +
      '</style></head><body>' +
      '<div id="root">' +
      htmlBody +
      '</div></body></html>'
  );
  idoc.close();

  try {
    await waitForImages(idoc, 8000);
    await new Promise((r) => setTimeout(r, 400));

    const root = idoc.getElementById('root');
    if (!root || root.scrollHeight < 20) {
      throw new Error(
        'PDF content is empty in capture frame. Click Preview Document first to confirm content loads, then Generate PDF.'
      );
    }

    // Force black text in case inline styles were white
    root.style.color = '#000';
    root.style.background = '#fff';

    const safeName = filename.replace(/[–—]/g, '-').replace(/[^\w.\-]+/g, '_');
    const finalName = safeName.endsWith('.pdf') ? safeName : safeName + '.pdf';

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
          windowWidth: Math.ceil(8.5 * 96),
          imageTimeout: 8000,
        },
        jsPDF: { unit: 'in', format: 'letter', orientation: 'portrait' },
        pagebreak: { mode: ['css', 'legacy'], avoid: ['.hmi-plate', 'img', 'tr'] },
      })
      .from(root);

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
    if (mainBytes.byteLength < 15000) {
      throw new Error(
        'PDF still too small (' +
          mainBytes.byteLength +
          ' bytes). Preview may be empty — confirm Preview shows text, then retry.'
      );
    }
    const merged = await mergePdfs(mainBytes, attachments);
    downloadBlob(new Blob([uint8ToArrayBuffer(merged)], { type: 'application/pdf' }), finalName);
  } finally {
    setTimeout(() => {
      document.getElementById('om-pdf-iframe')?.remove();
    }, 500);
  }
}
