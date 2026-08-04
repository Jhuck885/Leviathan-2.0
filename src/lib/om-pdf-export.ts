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

/** Force text paint in the html2canvas clone (fixes all-white pages). */
function forceVisibleText(clonedRoot: HTMLElement): void {
  clonedRoot.style.setProperty('color', '#000000', 'important');
  clonedRoot.style.setProperty('background', '#ffffff', 'important');
  clonedRoot.style.setProperty('opacity', '1', 'important');
  clonedRoot.style.setProperty('visibility', 'visible', 'important');
  clonedRoot.style.setProperty(
    'font-family',
    'Arial, Helvetica, sans-serif',
    'important'
  );

  const nodes = clonedRoot.querySelectorAll('*');
  nodes.forEach((node) => {
    if (!(node instanceof HTMLElement)) return;
    const tag = node.tagName.toLowerCase();
    // Keep intentional white text on blue bars
    const bg = (node.style.background || node.getAttribute('style') || '').toLowerCase();
    const isBlueBar =
      bg.includes('#00468b') ||
      bg.includes('00468b') ||
      bg.includes('rgb(0, 70, 139)') ||
      (node.style.backgroundColor || '').includes('rgb(0, 70, 139)');

    if (isBlueBar || tag === 'th') {
      // leave header bar colors alone if already set inline
      if (!node.style.color) node.style.setProperty('color', '#ffffff', 'important');
      return;
    }

    if (
      tag === 'p' ||
      tag === 'h1' ||
      tag === 'h2' ||
      tag === 'h3' ||
      tag === 'h4' ||
      tag === 'h5' ||
      tag === 'span' ||
      tag === 'td' ||
      tag === 'li' ||
      tag === 'div' ||
      tag === 'strong' ||
      tag === 'a' ||
      tag === 'label'
    ) {
      const inline = (node.getAttribute('style') || '').toLowerCase();
      if (inline.includes('color:#fff') || inline.includes('color: #fff') || inline.includes('color:#ffffff')) {
        // intentional white on blue — keep
        return;
      }
      node.style.setProperty('color', '#000000', 'important');
    }

    node.style.setProperty('opacity', '1', 'important');
    node.style.setProperty('visibility', 'visible', 'important');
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

  // Always use a dedicated capture root (do not reuse .om-preview — Tailwind/layout can blank it)
  const wrapper = document.createElement('div');
  wrapper.id = 'om-pdf-export-root';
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
      'font-size:11px',
      'line-height:1.45',
      'opacity:1',
      'visibility:visible',
    ].join(';')
  );
  // Prefer system fonts in the HTML so html2canvas can paint glyphs
  const bodyForCapture = htmlBody.replace(
    /font-family:\s*'Century Gothic'[^;"']*/gi,
    "font-family:Arial,Helvetica,sans-serif"
  );
  wrapper.innerHTML = bodyForCapture;
  document.body.appendChild(wrapper);

  void wrapper.offsetHeight;

  try {
    if (document.fonts && document.fonts.ready) {
      try {
        await Promise.race([
          document.fonts.ready,
          new Promise((r) => setTimeout(r, 1500)),
        ]);
      } catch {
        /* ignore */
      }
    }

    await waitForImages(wrapper, 6000);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    await new Promise((r) => setTimeout(r, 300));

    if (wrapper.scrollHeight < 40) {
      throw new Error(
        'Export root has no height. Click Preview Document first so content loads, then Generate PDF.'
      );
    }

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
          windowWidth: Math.max(wrapper.scrollWidth, Math.ceil(8.5 * 96)),
          imageTimeout: 6000,
          onclone: (clonedDoc: Document) => {
            const root = clonedDoc.getElementById('om-pdf-export-root');
            if (root) forceVisibleText(root);
          },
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
    if (mainBytes.byteLength < 10000) {
      throw new Error(
        'PDF still nearly empty (' +
          mainBytes.byteLength +
          ' bytes). Open browser console (F12) for details and retry after Preview.'
      );
    }
    const merged = await mergePdfs(mainBytes, attachments);
    downloadBlob(new Blob([uint8ToArrayBuffer(merged)], { type: 'application/pdf' }), finalName);
  } finally {
    window.scrollTo(prevX, prevY);
    document.getElementById('om-pdf-export-root')?.remove();
  }
}
