// @vitest-environment jsdom
/**
 * The top-right running-header document number prints at exactly 10 pt on every page type
 * (revision, TOC, portrait body, landscape body) and in the builder's Preview Document,
 * whatever the number's length. Real Chrome: computed style in print and screen media,
 * and the font size written into the Chrome-printed PDF. Skipped where no Chrome is installed.
 * Synthetic book from the repo's print-case fixtures (WET/TRT plh-goby), 9999997 / long test numbers.
 */
import { existsSync } from 'node:fs';
import puppeteer, { type Browser } from 'puppeteer-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { prepareOmPrintDocument, scopePrintCssToPreview } from '@/lib/om-pdf-export';
import { PRINT_CASES, printBook } from './fixtures/builder-print-cases';

const CHROME = [process.env.CHROME_BIN, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium'].find(
  (p): p is string => !!p && existsSync(p),
);

const LONG = 'MCI-TRT-141898-PLH BARBUDA LTD.-OCEAN CLUB-OMM-REVA';
const SHORT = 'MCI-TRT-9999997-OMM-REV0';
const PT = 10;

type HeaderHit = { kind: string; where: string; pt: number };

async function bookHtml(num: string): Promise<string> {
  const c = PRINT_CASES['trt-plh-goby'];
  const book = await printBook({ ...c, ctx: { ...c.ctx, documentNumber: num } });
  return buildOmDocumentHtml(book as never);
}

/** Print prep as Generate PDF runs it, with one major section set to landscape pages. */
function prepared(html: string, preview: boolean): string {
  const dom = new JSDOM(`<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><div id="om-root">${html}</div></body></html>`);
  const d = dom.window.document;
  const majors = [...d.querySelectorAll('#om-root .om-major-section')];
  const m = majors[Math.min(2, majors.length - 1)];
  if (m) {
    const w = d.createElement('div');
    w.className = 'om-landscape';
    w.setAttribute('data-om-orient', 'landscape');
    m.replaceWith(w);
    w.appendChild(m);
  }
  prepareOmPrintDocument(d, 'TRT');
  if (preview) {
    const pc = d.getElementById('om-print-css');
    const land = d.getElementById('om-landscape-print-css')?.textContent || '';
    const root = d.getElementById('om-root')!;
    const host = d.createElement('div');
    host.className = 'om-preview';
    host.innerHTML = root.outerHTML;
    root.replaceWith(host);
    if (pc) pc.textContent = scopePrintCssToPreview(pc.textContent || '') + '\n' + land;
  }
  return '<!DOCTYPE html>' + d.documentElement.outerHTML;
}

let browser: Browser | undefined;
beforeAll(async () => {
  if (!CHROME) return;
  browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] });
}, 120000);
afterAll(async () => {
  await browser?.close();
});

async function computedHeaders(html: string, media: 'print' | 'screen'): Promise<HeaderHit[]> {
  const page = await browser!.newPage();
  try {
    await page.emulateMediaType(media);
    await page.setContent(html, { waitUntil: 'load' });
    return await page.evaluate(() =>
      [...document.querySelectorAll('.om-doc-number')]
        .filter((el) => {
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden';
        })
        .map((el) => {
          const cs = getComputedStyle(el);
          const front = el.closest('.om-revision') ? 'revision' : el.closest('.om-toc') ? 'toc' : null;
          const where = front ?? (el.closest('.om-print-landscape') ? 'landscape' : 'body');
          return {
            kind: el.closest('.om-print-thead-header') ? 'running thead' : 'page header',
            where,
            pt: Math.round((parseFloat(cs.fontSize) * 72) / 96 * 100) / 100,
          };
        }),
    );
  } finally {
    await page.close();
  }
}

/** Header doc-number text size on each PDF page, from the text transform pdfjs reports. */
async function pdfHeaderSizes(html: string, num: string): Promise<{ page: number; orient: string; sizes: number[] }[]> {
  const page = await browser!.newPage();
  let bytes: Uint8Array;
  try {
    await page.setContent(html, { waitUntil: 'load' });
    bytes = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  } finally {
    await page.close();
  }
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await getDocument({ data: new Uint8Array(bytes) }).promise;
  const key = num.replace(/\s+/g, '').slice(0, 12);
  const out: { page: number; orient: string; sizes: number[] }[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const pg = await doc.getPage(i);
    const [x0, y0, x1, y1] = pg.view;
    const W = x1 - x0;
    const H = y1 - y0;
    const tc = await pg.getTextContent();
    const sizes = new Set<number>();
    for (const it of tc.items as { str: string; transform: number[] }[]) {
      const text = it.str.replace(/\s+/g, '');
      if (!text || !(key.startsWith(text) || text.startsWith(key))) continue;
      const top = H - (it.transform[5] - y0);
      const x = it.transform[4] - x0;
      if (top < 60 && x > W * 0.3) sizes.add(Math.round(Math.hypot(it.transform[2], it.transform[3]) * 100) / 100);
    }
    out.push({ page: i, orient: W > H ? 'landscape' : 'portrait', sizes: [...sizes] });
  }
  return out;
}

describe.skipIf(!CHROME)('running-header document number renders at 10 pt', () => {
  for (const [label, num] of [
    ['long (OCEAN CLUB)', LONG],
    ['short', SHORT],
  ] as const) {
    it(`${label}: print, every page type, is 10 pt`, async () => {
      const html = prepared(await bookHtml(num), false);
      const hits = await computedHeaders(html, 'print');
      const places = new Set(hits.map((h) => `${h.kind}/${h.where}`));
      expect([...places].sort()).toEqual(
        expect.arrayContaining(['page header/revision', 'page header/toc', 'running thead/body', 'running thead/landscape']),
      );
      for (const h of hits) expect(h.pt, `${h.kind}/${h.where}`).toBe(PT);

      const pages = await pdfHeaderSizes(html, num);
      const withHeader = pages.filter((p) => p.sizes.length);
      expect(withHeader.length).toBeGreaterThan(3);
      expect(withHeader.some((p) => p.orient === 'landscape')).toBe(true);
      expect(withHeader.some((p) => p.orient === 'portrait')).toBe(true);
      for (const p of withHeader) expect(p.sizes, `page ${p.page} ${p.orient}`).toEqual([PT]);
    }, 180000);

    it(`${label}: Preview Document, screen and print, is 10 pt`, async () => {
      const html = prepared(await bookHtml(num), true);
      for (const media of ['screen', 'print'] as const) {
        const hits = await computedHeaders(html, media);
        expect(hits.length).toBeGreaterThan(2);
        for (const h of hits) expect(h.pt, `${media} ${h.kind}/${h.where}`).toBe(PT);
      }
    }, 180000);
  }
});
