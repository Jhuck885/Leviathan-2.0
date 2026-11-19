import '../../test-support/promise-with-resolvers';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas, Path2D, type Canvas } from '@napi-rs/canvas';
import { describe, expect, it } from 'vitest';
import { PDFJS_WORKER_SRC, renderPdfFirstPageThumb } from '@/lib/pdf-first-page-thumb';

const here = dirname(fileURLToPath(import.meta.url));
const fixturePath = join(here, 'fixtures', 'tiny-cutsheet.pdf');

// pdfjs paint paths need Path2D in Node.
(globalThis as unknown as { Path2D: typeof Path2D }).Path2D = Path2D;

describe('renderPdfFirstPageThumb', () => {
  it('returns null for empty / tiny inputs without throwing', async () => {
    expect(await renderPdfFirstPageThumb('')).toBeNull();
    expect(await renderPdfFirstPageThumb('data:application/pdf;base64,QQ==')).toBeNull();
  });

  it('uses the same-origin worker path (no CDN)', () => {
    expect(PDFJS_WORKER_SRC).toBe('/pdfjs/pdf.worker.min.mjs');
    expect(PDFJS_WORKER_SRC.includes('unpkg.com')).toBe(false);
    expect(PDFJS_WORKER_SRC.startsWith('https://')).toBe(false);
  });

  it('renders a real fixture PDF first page with non-blank pixels', async () => {
    const bytes = readFileSync(fixturePath);
    expect(bytes.subarray(0, 5).toString('utf8')).toBe('%PDF-');
    const dataUrl = 'data:application/pdf;base64,' + bytes.toString('base64');

    const url = await renderPdfFirstPageThumb(dataUrl, {
      maxWidth: 72,
      asObjectUrl: false,
      createCanvas: (w, h) => {
        const c = createCanvas(w, h) as Canvas & {
          toDataURL: (type?: string) => string;
        };
        c.toDataURL = (type = 'image/png') => {
          const mime = type.includes('jpeg') ? 'image/jpeg' : 'image/png';
          const buf = mime === 'image/jpeg' ? c.toBuffer('image/jpeg') : c.toBuffer('image/png');
          return `data:${mime};base64,${buf.toString('base64')}`;
        };
        return c;
      },
    });

    expect(url).toBeTruthy();
    expect(url!.startsWith('data:image/jpeg')).toBe(true);
    const b64 = url!.slice(url!.indexOf(',') + 1);
    expect(Buffer.from(b64, 'base64').length).toBeGreaterThan(200);

    // Sample pixels from a fresh render of the same fixture.
    const pdfjs = await import('pdfjs-dist');
    const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), useSystemFonts: true }).promise;
    try {
      const page = await doc.getPage(1);
      const vp = page.getViewport({ scale: 0.4 });
      const canvas = createCanvas(Math.floor(vp.width), Math.floor(vp.height));
      const ctx = canvas.getContext('2d');
      await page.render({
        canvasContext: ctx as unknown as CanvasRenderingContext2D,
        viewport: vp,
      } as Parameters<typeof page.render>[0]).promise;
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      let darkish = 0;
      for (let i = 0; i < data.length; i += 16) {
        if (data[i] + data[i + 1] + data[i + 2] < 500) darkish += 1;
      }
      expect(darkish).toBeGreaterThan(20);
    } finally {
      await doc.destroy().catch(() => {});
    }
  }, 30000);
});
