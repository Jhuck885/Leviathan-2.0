import { OM_FONT_STACK } from './om-media';

type Html2PdfWorker = {
  set: (opts: Record<string, unknown>) => Html2PdfWorker;
  from: (el: HTMLElement) => Html2PdfWorker;
  save: () => Promise<void>;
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
];

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.dataset.html2pdf = '1';
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('script error: ' + src));
    document.head.appendChild(s);
  });
}

async function ensureHtml2Pdf(): Promise<Html2PdfFn> {
  if (typeof window.html2pdf === 'function') return window.html2pdf;

  // Wait if a previous script tag is still loading
  const existing = document.querySelector('script[data-html2pdf]') as HTMLScriptElement | null;
  if (existing) {
    await new Promise<void>((resolve, reject) => {
      if (typeof window.html2pdf === 'function') {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error('html2pdf load failed')));
      setTimeout(() => {
        if (typeof window.html2pdf === 'function') resolve();
        else reject(new Error('html2pdf load timeout'));
      }, 12000);
    });
    if (typeof window.html2pdf === 'function') return window.html2pdf;
  }

  let lastErr: unknown;
  for (const src of CDN_SOURCES) {
    try {
      await loadScript(src);
      if (typeof window.html2pdf === 'function') return window.html2pdf;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr instanceof Error
    ? lastErr
    : new Error('Could not load html2pdf library. Check network / ad-block.');
}

function waitForImages(root: HTMLElement, timeoutMs = 10000): Promise<void> {
  const imgs = Array.from(root.querySelectorAll('img'));
  if (!imgs.length) return Promise.resolve();
  return Promise.all(
    imgs.map(
      (img) =>
        new Promise<void>((resolve) => {
          if (img.complete && img.naturalWidth > 0) {
            resolve();
            return;
          }
          const done = () => resolve();
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
          setTimeout(done, timeoutMs);
        })
    )
  ).then(() => undefined);
}

/**
 * Export O&M HTML to a letter-size PDF.
 * Renders into a real on-page container (not off-screen) so html2canvas paints correctly.
 */
export async function exportOmPdf(htmlBody: string, filename: string): Promise<void> {
  if (!htmlBody || htmlBody.length < 10) {
    throw new Error('Nothing to export.');
  }

  const html2pdf = await ensureHtml2Pdf();

  // Clean any prior export root
  document.getElementById('om-pdf-export-root')?.remove();

  const wrapper = document.createElement('div');
  wrapper.id = 'om-pdf-export-root';
  // Must be in the layout tree with real dimensions — off-screen (-9999px) often yields blank PDFs
  wrapper.style.cssText = [
    'position:fixed',
    'left:0',
    'top:0',
    'width:8.5in',
    'max-width:8.5in',
    'padding:0',
    'margin:0',
    `font-family:${OM_FONT_STACK}`,
    'font-size:12px',
    'line-height:1.5',
    'color:#111',
    'background:#ffffff',
    'box-sizing:border-box',
    'z-index:2147483000',
    'opacity:0.01', // nearly invisible but still painted by canvas engines
    'pointer-events:none',
    'overflow:visible',
  ].join(';');

  const inner = document.createElement('div');
  inner.style.cssText = 'width:7.5in;margin:0 auto;box-sizing:border-box;';
  inner.innerHTML = htmlBody;
  wrapper.appendChild(inner);
  document.body.appendChild(wrapper);

  try {
    await waitForImages(wrapper);
    // Two frames so layout/paint settle
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    await new Promise((r) => setTimeout(r, 150));

    const safeName = filename.replace(/[–—]/g, '-').replace(/[^\w.\-]+/g, '_');

    await html2pdf()
      .set({
        margin: [0.5, 0.5, 0.5, 0.5],
        filename: safeName.endsWith('.pdf') ? safeName : safeName + '.pdf',
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: {
          scale: 2,
          useCORS: true,
          allowTaint: true,
          logging: false,
          backgroundColor: '#ffffff',
          scrollX: 0,
          scrollY: 0,
          windowWidth: Math.ceil(8.5 * 96),
        },
        jsPDF: { unit: 'in', format: 'letter', orientation: 'portrait' },
        pagebreak: { mode: ['css', 'legacy'], avoid: ['img', 'table', 'tr'] },
      })
      .from(inner)
      .save();
  } finally {
    // Delay removal slightly so save() can finish reading the node in some browsers
    setTimeout(() => {
      document.getElementById('om-pdf-export-root')?.remove();
    }, 500);
  }
}
