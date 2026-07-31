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
 * Letter = 8.5in wide. With 0.5in left+right margins the printable width is 7.5in.
 * Capture element MUST be ≤ 7.5in and must not overflow horizontally.
 */
const CONTENT_WIDTH_IN = 7.5;

export async function exportOmPdf(htmlBody: string, filename: string): Promise<void> {
  if (!htmlBody || htmlBody.length < 10) {
    throw new Error('Nothing to export.');
  }

  const html2pdf = await ensureHtml2Pdf();

  document.getElementById('om-pdf-export-root')?.remove();

  // Scroll to top so html2canvas coordinate space is clean
  const prevScrollX = window.scrollX;
  const prevScrollY = window.scrollY;
  window.scrollTo(0, 0);

  const wrapper = document.createElement('div');
  wrapper.id = 'om-pdf-export-root';
  wrapper.style.cssText = [
    'position:absolute',
    'left:0',
    'top:0',
    `width:${CONTENT_WIDTH_IN}in`,
    'max-width:' + CONTENT_WIDTH_IN + 'in',
    'padding:0',
    'margin:0',
    `font-family:${OM_FONT_STACK}`,
    'font-size:11px',
    'line-height:1.45',
    'color:#111',
    'background:#ffffff',
    'box-sizing:border-box',
    'overflow:hidden', // clip any accidental overflow
    'z-index:2147483000',
    'opacity:0.015',
    'pointer-events:none',
  ].join(';');

  // Contain every child so tables/images cannot push past 7.5in
  const style = document.createElement('style');
  style.textContent = `
    #om-pdf-export-root, #om-pdf-export-root * {
      box-sizing: border-box !important;
      max-width: 100% !important;
    }
    #om-pdf-export-root table {
      width: 100% !important;
      table-layout: fixed !important;
      word-wrap: break-word !important;
      overflow-wrap: break-word !important;
    }
    #om-pdf-export-root td,
    #om-pdf-export-root th {
      word-wrap: break-word !important;
      overflow-wrap: anywhere !important;
      white-space: normal !important;
    }
    #om-pdf-export-root img {
      max-width: 100% !important;
      height: auto !important;
    }
    #om-pdf-export-root .om-page {
      width: 100% !important;
      max-width: 100% !important;
      overflow: hidden !important;
      position: relative !important;
    }
    #om-pdf-export-root .om-cover,
    #om-pdf-export-root .om-revision,
    #om-pdf-export-root .om-toc,
    #om-pdf-export-root .om-major-section {
      page-break-before: auto;
    }
    #om-pdf-export-root .om-cover {
      page-break-after: always;
      break-after: page;
      min-height: auto !important;
      height: auto !important;
    }
    #om-pdf-export-root .om-revision {
      page-break-after: always;
      break-after: page;
      min-height: auto !important;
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
  `;
  wrapper.appendChild(style);

  const inner = document.createElement('div');
  inner.style.cssText = `width:${CONTENT_WIDTH_IN}in;max-width:${CONTENT_WIDTH_IN}in;margin:0;padding:0;overflow:hidden;`;
  inner.innerHTML = htmlBody;
  wrapper.appendChild(inner);
  document.body.appendChild(wrapper);

  try {
    await waitForImages(wrapper);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    await new Promise((r) => setTimeout(r, 200));

    const safeName = filename.replace(/[–—]/g, '-').replace(/[^\w.\-]+/g, '_');

    await html2pdf()
      .set({
        // 0.5in narrow margins on letter → content area 7.5 × 10 in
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
          // Match content width in CSS pixels (96dpi assumption)
          windowWidth: Math.ceil(CONTENT_WIDTH_IN * 96),
          width: Math.ceil(CONTENT_WIDTH_IN * 96),
        },
        jsPDF: { unit: 'in', format: 'letter', orientation: 'portrait' },
        pagebreak: { mode: ['css', 'legacy'], avoid: ['img', 'tr'] },
      })
      .from(inner)
      .save();
  } finally {
    window.scrollTo(prevScrollX, prevScrollY);
    setTimeout(() => {
      document.getElementById('om-pdf-export-root')?.remove();
    }, 400);
  }
}
