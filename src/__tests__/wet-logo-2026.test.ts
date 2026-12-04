// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PDFDocument, PDFName, PDFRawStream, PDFRef, decodePDFRawStream } from 'pdf-lib';
import { brandHeaderLogoDataUrl, brandLogoDataUrl, HEADER_LOGO_HEIGHT } from '@/lib/brand-logos';
import { inflateSync } from 'node:zlib';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { clampLogoWidth, defaultRevisionRows, emptyCover, pageHeaderHtml, renderCoverPageHtml } from '@/lib/om-front-matter';
import { writeOmPdfBytes } from '@/lib/om-pdf-write';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { initialOmFields, initialOmMedia } from '@/lib/om-defaults';
import { atRevisionDate } from './fixtures/revision-date';
import { asMainWetStyle } from './fixtures/wet-main-colors';

const PUBLIC = join(process.cwd(), 'public');
const OLD_WET = '/branding/WET_Primary_Logo.png';
const NEW_WET = '/branding/WET_Primary_Logo_2026.png';
const HEADER_WET = '/branding/WET_Primary_Logo_2026_header.png';

function pngInfo(path: string) {
  const b = readFileSync(join(PUBLIC, decodeURIComponent(path)));
  expect(b.subarray(1, 4).toString('latin1')).toBe('PNG');
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), colorType: b[25] };
}

/** Rows of an 8-bit RGBA PNG that hold any visible pixel. */
function inkRows(path: string): boolean[] {
  const b = readFileSync(join(PUBLIC, path));
  const { w, h, colorType } = pngInfo(path);
  expect([colorType, b[24], b[28]]).toEqual([6, 8, 0]); // RGBA, 8 bit, not interlaced
  const idat: Buffer[] = [];
  for (let o = 8; o < b.length; ) {
    const len = b.readUInt32BE(o);
    if (b.toString('latin1', o + 4, o + 8) === 'IDAT') idat.push(b.subarray(o + 8, o + 8 + len));
    o += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * 4;
  let prev = Buffer.alloc(stride);
  const rows: boolean[] = [];
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    const line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= 4 ? line[i - 4] : 0;
      const up = prev[i];
      const c = i >= 4 ? prev[i - 4] : 0;
      const p = a + up - c;
      const pr = Math.abs(p - a) <= Math.abs(p - up) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - up) <= Math.abs(p - c) ? up : c;
      line[i] = (line[i] + [0, a, up, (a + up) >> 1, pr][f]) & 255;
    }
    let ink = false;
    for (let x = 3; x < stride; x += 4) if (line[x] > 0) ink = true;
    rows.push(ink);
    prev = line;
  }
  return rows;
}

/** Tallest run of blank rows between the first and last visible rows. */
function innerGap(path: string): number {
  const rows = inkRows(path);
  let best = 0;
  let run = 0;
  for (let y = rows.indexOf(true); y <= rows.lastIndexOf(true); y++) {
    run = rows[y] ? 0 : run + 1;
    best = Math.max(best, run);
  }
  return best;
}

// Rendered logo box at each placement, by the rules in the code:
// running header: fixed height, auto width (om-front-matter.ts pageHeaderHtml, om-pdf-export.ts thead header);
// cover: width = logoWidthPercent of the cover column, auto height (renderCoverPageHtml);
// text PDF cover: scale = min(maxW / w, 280 / h, 1) with maxW = 612 - 2 * 54 (om-pdf-write.ts).
const COVER_COLUMN_PX = 680; // 8.5in - 2 x 0.5in page margin - 2 x 20px cover padding
function boxes(w: number, h: number) {
  const cover = (pct: number) => {
    const bw = (COVER_COLUMN_PX * clampLogoWidth(pct)) / 100;
    return { w: bw, h: (bw * h) / w };
  };
  const s = Math.min((612 - 108) / w, 280 / h, 1);
  return {
    header: { w: (HEADER_LOGO_HEIGHT * w) / h, h: HEADER_LOGO_HEIGHT },
    cover20: cover(20),
    cover48: cover(48),
    cover90: cover(90),
    textPdf: { w: w * s, h: h * s },
  };
}

const sha = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex');

/** Serve /branding and other public files to the text PDF writer, as the browser does. */
function servePublic() {
  vi.stubGlobal('fetch', async (src: string) => {
    const p = join(PUBLIC, decodeURIComponent(String(src).split('?')[0]));
    if (!String(src).startsWith('/') || !existsSync(p)) return new Response(null, { status: 404 });
    const ct = p.endsWith('.png') ? 'image/png' : p.endsWith('.jpg') ? 'image/jpeg' : 'application/octet-stream';
    return new Response(readFileSync(p), { status: 200, headers: { 'content-type': ct } });
  });
}

async function writeText(html: string) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-19T12:00:00Z'));
  try {
    return await writeOmPdfBytes(html, 'T', { loadSymbolFont: () => Promise.resolve(null) });
  } finally {
    vi.useRealTimers();
  }
}

/** Every image drawn on page 1: its pixel size and the drawn box in points. */
async function drawnImages(bytes: Uint8Array) {
  const pdf = await PDFDocument.load(bytes);
  const page = pdf.getPages()[0];
  const contents = page.node.get(PDFName.of('Contents'));
  const refs = contents instanceof PDFRef ? [contents] : (pdf.context.lookup(contents) as unknown as { asArray(): PDFRef[] }).asArray();
  const ops = refs.map((r) => Buffer.from(decodePDFRawStream(pdf.context.lookup(r) as PDFRawStream).decode()).toString('latin1')).join('\n');
  const xobjects = page.node.Resources()?.lookup(PDFName.of('XObject')) as unknown as { lookup(n: PDFName): PDFRawStream } | undefined;
  // pdf-lib draws an image as q, translate, rotate, scale, skew (all cm), then Do: the drawn size is
  // the product of the cm scale factors between q and Do.
  return [...ops.matchAll(/\bq\b((?:(?!\bQ\b)[\s\S])*?)\/(\S+) Do/g)].map((m) => {
    let w = 1;
    let h = 1;
    for (const c of m[1].matchAll(/(-?[\d.]+) 0 0 (-?[\d.]+) -?[\d.]+ -?[\d.]+ cm/g)) {
      w *= Number(c[1]);
      h *= Number(c[2]);
    }
    const x = xobjects!.lookup(PDFName.of(m[2]));
    const num = (k: string) => Number(String(x.dict.get(PDFName.of(k))));
    return { px: { w: num('Width'), h: num('Height') }, pt: { w, h } };
  });
}

type Ctx = Parameters<typeof buildOmDocumentHtml>[0]['ctx'];
const ctxs: Record<string, Ctx> = {
  ps: { documentNumber: 'MCI-PS-9999998-OMM-REV0', projectType: 'PS', docType: 'OMM', psTemplateId: 'ps-go-by' } as Ctx,
  cp: { documentNumber: 'MCI-CP-9999998-OMM-REV0', projectType: 'CP', docType: 'OMM' } as Ctx,
  fb: { documentNumber: 'MCI-FB-9999998-OMM-REV0', projectType: 'FB', docType: 'OMM' } as Ctx,
  trt: { documentNumber: 'MCI-TRT-9999998-OMM-REV0', projectType: 'TRT', docType: 'OMM', wetTemplateId: 'plh-goby' } as Ctx,
};

function stockHtml(ctx: Ctx): string {
  const tpl = getOmTemplate(ctx.projectType, { wetTemplateId: ctx.wetTemplateId, psTemplateId: ctx.psTemplateId, documentNumber: ctx.documentNumber });
  return atRevisionDate(() =>
    buildOmDocumentHtml({
      ctx,
      cover: emptyCover(),
      revisionRows: defaultRevisionRows(ctx),
      fields: initialOmFields(ctx as never),
      fixed: tpl.fixed,
      customSections: {},
      mediaMap: initialOmMedia(ctx.projectType, null, false, ctx.psTemplateId, ctx.wetTemplateId, ctx.docType, ctx.documentNumber),
      sectionOverrides: emptySectionOverrides(),
    })
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('WET logo 2026', () => {
  it('WET books use the 2026 logo; the old file stays in the repo', () => {
    expect(brandLogoDataUrl('TRT')).toBe(NEW_WET);
    expect(existsSync(join(PUBLIC, OLD_WET))).toBe(true);
  });

  it('the 2026 file is a transparent PNG with the old logo’s exact proportions', () => {
    const neu = pngInfo(brandLogoDataUrl('TRT'));
    const old = pngInfo(OLD_WET);
    expect(neu.colorType).toBe(6); // RGBA
    expect(neu.w * old.h).toBe(neu.h * old.w);
    // Not the old file under a new name.
    expect(sha(readFileSync(join(PUBLIC, NEW_WET)))).not.toBe(sha(readFileSync(join(PUBLIC, OLD_WET))));
  });

  it('takes the same box as the old logo at every placement and is never larger', () => {
    const o = pngInfo(OLD_WET);
    const n = pngInfo(brandLogoDataUrl('TRT'));
    const ob = boxes(o.w, o.h);
    const nb = boxes(n.w, n.h);
    (Object.keys(ob) as (keyof typeof ob)[]).forEach((k) => {
      expect(nb[k].w, k + ' width').toBeLessThanOrEqual(ob[k].w + 1e-9);
      expect(nb[k].h, k + ' height').toBeLessThanOrEqual(ob[k].h + 1e-9);
      expect(nb[k].w, k + ' width').toBeCloseTo(ob[k].w, 6);
      expect(nb[k].h, k + ' height').toBeCloseTo(ob[k].h, 6);
    });
    // The boxes the measures name.
    expect(nb.header.h).toBe(34);
    expect(nb.cover48.w).toBeCloseTo(326.4, 6);
    expect(nb.cover48.h).toBeLessThan(114);
    expect(nb.textPdf.w).toBeCloseTo(504, 6);
    expect(nb.textPdf.h).toBeLessThan(175.5);
  });

  it('cover keeps its sizing and the full 2026 lockup; the running header keeps 34px and uses the header file', () => {
    expect(renderCoverPageHtml({ documentNumber: 'X', projectType: 'TRT', projectNumber: '', client: '', description: '' }, emptyCover())).toContain(
      `src="${NEW_WET}" alt="Logo" crossorigin="anonymous" style="width:48%;max-width:100%;max-height:72pt;height:auto;display:inline-block;"`
    );
    expect(brandHeaderLogoDataUrl('TRT')).toBe(HEADER_WET);
    expect(pageHeaderHtml('TRT', 'MCI-TRT-9999998-OMM-REV0')).toContain(`src="${HEADER_WET}" alt="Logo" crossorigin="anonymous" style="height:34px;width:auto;`);
  });

  it('running header file: the 2026 mark without the MCI line, same proportions and box as the old logo', () => {
    // The cover file has the MCI line above the mark, separated by a blank gap; the header file is the mark alone.
    expect(innerGap(NEW_WET)).toBeGreaterThan(20);
    expect(innerGap(HEADER_WET)).toBe(0);
    const o = pngInfo(OLD_WET);
    const hd = pngInfo(HEADER_WET);
    expect(hd.colorType).toBe(6);
    expect(hd.w * o.h).toBe(hd.h * o.w);
    const ob = boxes(o.w, o.h).header;
    const hb = boxes(hd.w, hd.h).header;
    expect(hb.h).toBe(34);
    expect(hb.w).toBeLessThanOrEqual(ob.w + 1e-9);
    expect(hb.w).toBeCloseTo(97.76, 2);
    // Thin padding: the mark fills at least 95% of the file each way.
    const rows = inkRows(HEADER_WET);
    expect(rows.filter(Boolean).length / hd.h).toBeGreaterThan(0.95);
  });

  it('non-WET running headers are unchanged', () => {
    for (const t of ['PS', 'CP', 'FB']) expect(brandHeaderLogoDataUrl(t)).toBe(brandLogoDataUrl(t));
  });

  it('WET cover HTML and text PDF cover match 0125505 byte for byte', async () => {
    const ctx = { documentNumber: 'MCI-TRT-9999998-OMM-REV0', projectType: 'TRT', projectNumber: '9999998', client: 'C', description: 'D' };
    const html = renderCoverPageHtml(ctx, emptyCover());
    expect(sha(html)).toBe(R1_WET_COVER_HTML);
    servePublic();
    expect(sha(await writeText(html))).toBe(R1_WET_COVER_TEXT_PDF);
  });

  it('text PDF: the WET cover draws the 2026 image inside the old 504 x 175.3pt box', async () => {
    servePublic();
    const html = renderCoverPageHtml({ documentNumber: 'MCI-TRT-9999998-OMM-REV0', projectType: 'TRT', projectNumber: '9999998', client: 'C', description: 'D' }, emptyCover());
    const imgs = await drawnImages(await writeText(html));
    expect(imgs).toHaveLength(1);
    expect(imgs[0].px).toEqual({ w: pngInfo(NEW_WET).w, h: pngInfo(NEW_WET).h });
    const o = boxes(pngInfo(OLD_WET).w, pngInfo(OLD_WET).h).textPdf;
    expect(imgs[0].pt.w).toBeLessThanOrEqual(o.w + 1e-6);
    expect(imgs[0].pt.h).toBeLessThanOrEqual(o.h + 1e-6);
    expect(imgs[0].pt.w).toBeCloseTo(504, 3);
  });
});

// Taken from main 0a7d02a with the same fixtures (logos served from public/ to the text PDF writer).
const MAIN_PRINT_HTML: Record<string, string> = {
  // Re-baselined 2026-12-04 for the legend (DANGER, WARNING, CAUTION, NOTE) and VERT's new default definitions; with the old legend defaults the earlier hashes return.
  // Revision page now prints its tables like any other table; stubbing that page on main and this branch gives identical hashes, so nothing else changed.
  ps: '88d2910480db31264076c2bf75af7d238bc033fd05c4764169e817007bd37b53',
  cp: 'f489349c023c354c063f31ffb87040a067ac04caf05b29e9075e252aa2d25b2e', // OM_BODY_TYPO body 13px
  fb: 'a4b11ff8cb6fa114290084b79ed1e6817ee8319b2db63ef5a1480d104f7f8826',
};
const MAIN_TEXT_PDF: Record<string, string> = {
  ps: '8547bfc3e4fc46cd3e4d27bc66c9789871c7c809f2e97613bef2a36281ea122c',
  cp: 'e1a00046bf2fac04c47c7fb71a1c2f64eae88f5e057dc46b004f797bd0769237', // OM_BODY_TYPO body 13px
  fb: 'c2aac0924fd3eeb0d3668394693efbe989c05b7d3e276c17fbf7e9eee84032d5',
};

describe('Flowtronex, MCI and FloBoy output is unchanged', () => {
  it.each(Object.keys(MAIN_PRINT_HTML))('%s stock manual print HTML matches main byte for byte', (k) => {
    expect(sha(stockHtml(ctxs[k]))).toBe(MAIN_PRINT_HTML[k]);
  });

  it.each(Object.keys(MAIN_TEXT_PDF))('%s stock manual text PDF (logo drawn) matches main byte for byte', async (k) => {
    servePublic();
    expect(sha(await writeText(stockHtml(ctxs[k])))).toBe(MAIN_TEXT_PDF[k]);
  });

  it('only the WET stock manual’s print HTML differs from main, and only in the logo paths (cover: 2026, headers: 2026 header)', () => {
    const html = stockHtml(ctxs.trt);
    expect(html).not.toContain(OLD_WET);
    expect(html.split(`src="${NEW_WET}"`).length - 1).toBe(1);
    expect(html.split(`src="${HEADER_WET}"`).length - 1).toBeGreaterThan(0);
    expect(sha(asMainWetStyle(html.split(HEADER_WET).join(OLD_WET).split(NEW_WET).join(OLD_WET)))).toBe(MAIN_TRT_PRINT_HTML);
  });
});
const MAIN_TRT_PRINT_HTML = '9cac7d89fe2691ef00fad273ec53125e8d9a5a4f84f898f5fd5bf3e7a12fb5f8';
// Taken from 0125505 (the first round of this change).
const R1_WET_COVER_HTML = 'bb0febacfcfd6a9a235e400380c853e55fe7d8bf7e9a800a5c3f5ac87c0c411c';
const R1_WET_COVER_TEXT_PDF = '33064ee9d3e3b3264f08281ef84081d1256cd0b05703cbd2a01cb4fb29b44941';


