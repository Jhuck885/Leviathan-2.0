import { OM_FONT_STACK } from './om-media';

/**
 * Export O&M HTML to PDF.
 * Builds an off-DOM letter-size container, waits for images, then runs html2pdf.
 * Avoids blank PDFs caused by capturing a React node before paint / with broken layout.
 */
export async function exportOmPdf(htmlBody: string, filename: string): Promise<void> {
  // Ensure html2pdf is loaded
  // @ts-expect-error dynamic CDN
  if (typeof window.html2pdf === 'undefined') {
    await new Promise<void>((resolve, reject) => {
      const existing = document.querySelector('script[data-html2pdf]');
      if (existing) {
        existing.addEventListener('load', () => resolve());
        existing.addEventListener('error', () => reject(new Error('html2pdf load failed')));
        return;
      }
      const s = document.createElement('script');
      s.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js';
      s.dataset.html2pdf = '1';
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('Failed to load html2pdf'));
      document.head.appendChild(s);
    });
  }

  const wrapper = document.createElement('div');
  wrapper.setAttribute('id', 'om-pdf-export-root');
  // Letter width ~ 8.5in; html2pdf margins handle the 0.5in narrow margins
  wrapper.style.cssText = [
    'position:fixed',
    'left:-10000px',
    'top:0',
    'width:7.5in', // 8.5 - 0.5 - 0.5
    `font-family:${OM_FONT_STACK}`,
    'font-size:12px',
    'color:#111',
    'background:#fff',
    'box-sizing:border-box',
  ].join(';');

  wrapper.innerHTML = htmlBody;
  document.body.appendChild(wrapper);

  try {
    // Wait for all images to load (or error)
    const imgs = Array.from(wrapper.querySelectorAll('img'));
    await Promise.all(
      imgs.map(
        (img) =>
          new Promise<void>((resolve) => {
            if (img.complete && img.naturalWidth > 0) {
              resolve();
              return;
            }
            const done = () => resolve();
            img.onload = done;
            img.onerror = done;
            // safety timeout
            setTimeout(done, 8000);
          })
      )
    );

    // Extra frame for layout
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

    // @ts-expect-error dynamic
    await window
      .html2pdf()
      .set({
        margin: [0.5, 0.5, 0.5, 0.5], // narrow margins on letter
        filename: filename.replace(/[–—]/g, '-'),
        image: { type: 'jpeg', quality: 0.95 },
        html2canvas: {
          scale: 2,
          useCORS: true,
          allowTaint: true,
          logging: false,
          backgroundColor: '#ffffff',
        },
        jsPDF: { unit: 'in', format: 'letter', orientation: 'portrait' },
        pagebreak: { mode: ['css', 'legacy'] },
      })
      .from(wrapper)
      .save();
  } finally {
    wrapper.remove();
  }
}
