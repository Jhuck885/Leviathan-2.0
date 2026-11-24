import '../../test-support/promise-with-resolvers';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas, Path2D, type Canvas } from '@napi-rs/canvas';
import { PDFDocument, PDFName, rgb } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import {
  renderPdfFileFirstPageThumb,
  renderPdfFirstPageThumb,
  type PdfThumbFileSource,
} from '@/lib/pdf-first-page-thumb';

const here = dirname(fileURLToPath(import.meta.url));
(globalThis as unknown as { Path2D: typeof Path2D }).Path2D = Path2D;

const canvasOpts = {
  maxWidth: 72,
  asObjectUrl: false as const,
  createCanvas: (w: number, h: number) => {
    const c = createCanvas(w, h) as Canvas & { toDataURL: (type?: string) => string };
    c.toDataURL = (type = 'image/png') => {
      const mime = type.includes('jpeg') ? 'image/jpeg' : 'image/png';
      const buf = mime === 'image/jpeg' ? c.toBuffer('image/jpeg') : c.toBuffer('image/png');
      return `data:${mime};base64,${buf.toString('base64')}`;
    };
    return c;
  },
};

function fileSource(bytes: Uint8Array): PdfThumbFileSource {
  return {
    size: bytes.length,
    slice: (start, end) => ({
      arrayBuffer: async () => bytes.slice(start, end).buffer as ArrayBuffer,
    }),
  };
}

describe('renderPdfFileFirstPageThumb (range reads from the local file)', () => {
  it('returns null for an empty file', async () => {
    expect(await renderPdfFileFirstPageThumb(fileSource(new Uint8Array(0)))).toBeNull();
  });

  it('draws the same thumbnail as the whole-file render', async () => {
    const bytes = new Uint8Array(readFileSync(join(here, 'fixtures', 'tiny-cutsheet.pdf')));
    const whole = await renderPdfFirstPageThumb(
      'data:application/pdf;base64,' + Buffer.from(bytes).toString('base64'),
      canvasOpts
    );
    const ranged = await renderPdfFileFirstPageThumb(fileSource(bytes), canvasOpts);
    expect(whole).toBeTruthy();
    expect(ranged).toBe(whole);
  });

  it('reads only a small part of a large PDF', async () => {
    const doc = await PDFDocument.create();
    doc.addPage().drawRectangle({ x: 50, y: 50, width: 200, height: 100, color: rgb(0.1, 0.4, 0.7) });
    // Later pages carry ~12 MB of (incompressible) stream data page 1 never needs.
    for (let i = 0; i < 6; i++) {
      const page = doc.addPage();
      const noise = new Uint8Array(2 * 1024 * 1024);
      for (let j = 0; j < noise.length; j++) noise[j] = (j * 2654435761 + i) >>> 24;
      const ref = doc.context.register(doc.context.stream(noise, { Length: noise.length }));
      page.node.set(PDFName.of('PieceInfo'), ref);
    }
    const bytes = await doc.save({ useObjectStreams: false });
    expect(bytes.length).toBeGreaterThan(12 * 1024 * 1024);

    let read = 0;
    const ranged = await renderPdfFileFirstPageThumb(fileSource(bytes), {
      ...canvasOpts,
      onRangeRead: (begin, end) => (read += end - begin),
    });
    expect(ranged).toBeTruthy();
    expect(read).toBeLessThan(bytes.length / 10);
  });
});
