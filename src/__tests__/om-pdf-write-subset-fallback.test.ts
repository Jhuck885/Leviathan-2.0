// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { SYMBOL_FONT_URL, writeOmPdfBytes } from '@/lib/om-pdf-write';

// A font that loads and embeds, but whose subset fails when the PDF is saved.
vi.mock('@pdf-lib/fontkit', async (importOriginal) => {
  const real = ((await importOriginal()) as { default: { create: (b: Uint8Array) => unknown } }).default;
  const fontkit = {
    ...real,
    create(bytes: Uint8Array) {
      const font = real.create(bytes) as { createSubset: () => { encodeStream: () => unknown } };
      return new Proxy(font, {
        get(target, prop, recv) {
          if (prop !== 'createSubset') return Reflect.get(target, prop, recv);
          return () => {
            const subset = target.createSubset();
            subset.encodeStream = () => {
              throw new Error('subset failed');
            };
            return subset;
          };
        },
      });
    },
  };
  return { default: fontkit };
});

const FONT = new Uint8Array(readFileSync('public' + SYMBOL_FONT_URL));
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

async function write(html: string) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-19T12:00:00Z'));
  try {
    return await writeOmPdfBytes(html, 'T', { loadSymbolFont: () => Promise.resolve(FONT) });
  } finally {
    vi.useRealTimers();
  }
}

afterEach(() => vi.restoreAllMocks());

describe('backup PDF writer: symbol font that fails to subset', () => {
  it('falls back to spaces instead of failing the export', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const html = '<p>Flow \u2190 \u2193 \u2191 \u2192 \u2197 \u2198 \u2713 end</p><p><a href="https://example.com/a">link \u2197</a></p>';
    const bytes = await write(html);
    const blank = await write(html.replace(/[\u2190\u2191\u2192\u2193\u2197\u2198\u2713]/g, ' '));
    expect(sha(bytes)).toBe(sha(blank));
    expect(Buffer.from(bytes).toString('latin1')).not.toContain('OMSYMB');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('rebuilt without the symbol font'), expect.any(Error));
  });
});
