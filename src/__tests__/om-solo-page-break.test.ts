// @vitest-environment jsdom
// Pages of their own (a page before the sections, a page after a section) start a page in the text PDF as
// they do in print; a page placed after a section also ends its page; a section heading right after one
// starts a page in both PDFs. No blank pages. Books without such pages print exactly as on main.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, PDFName, PDFRawStream, PDFRef, StandardFonts, decodePDFRawStream } from 'pdf-lib';
import { SYMBOL_FONT_URL, writeOmPdfBytes } from '@/lib/om-pdf-write';
import { installTheadRunningHeader } from '@/lib/om-pdf-export';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { initialOmFields, initialOmMedia } from '@/lib/om-defaults';
import type { CustomSection } from '@/components/OmSectionInsert';
import { atRevisionDate } from './fixtures/revision-date';
import { asMainWetStyle } from './fixtures/wet-main-colors';

type Ctx = Parameters<typeof buildOmDocumentHtml>[0]['ctx'];
const CTX: Record<'trt' | 'ps', Ctx> = {
  trt: { documentNumber: 'MCI-TRT-9999997-OMM-REV0', projectType: 'TRT', docType: 'OMM', wetTemplateId: 'plh-goby' } as Ctx,
  ps: { documentNumber: 'MCI-PS-9999997-OMM-REV0', projectType: 'PS', docType: 'OMM', psTemplateId: 'ps-go-by' } as Ctx,
};
const solo = (id: string, title: string, insertAfter = 'front'): CustomSection => ({
  id, sectionNum: '0', title, content: `${title} body text.`, level: 1, page: true, insertAfter,
});
const html = (ctx: Ctx, pages: CustomSection[]) => {
  const tpl = getOmTemplate(ctx.projectType, { wetTemplateId: ctx.wetTemplateId, psTemplateId: ctx.psTemplateId, documentNumber: ctx.documentNumber });
  return atRevisionDate(() =>
    buildOmDocumentHtml({
      ctx,
      cover: emptyCover(),
      revisionRows: defaultRevisionRows(ctx),
      fields: initialOmFields(ctx as never),
      fixed: tpl.fixed,
      customSections: pages.length ? { 0: pages } : {},
      mediaMap: initialOmMedia(ctx.projectType, null, false, ctx.psTemplateId, ctx.wetTemplateId, ctx.docType, ctx.documentNumber),
      sectionOverrides: emptySectionOverrides(),
    })
  );
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-19T12:00:00Z'));
});
afterEach(() => vi.useRealTimers());

type Drawn = { font: string; size: number; x: number; y: number; text: string };
/** The strings drawn on each page, in drawing order. */
async function pages(bytes: Uint8Array): Promise<Drawn[][]> {
  const pdf = await PDFDocument.load(bytes);
  return pdf.getPages().map((p) => {
    const out: Drawn[] = [];
    const contents = p.node.get(PDFName.of('Contents'));
    const refs = contents instanceof PDFRef ? [contents] : (pdf.context.lookup(contents) as unknown as { asArray(): PDFRef[] }).asArray();
    refs.forEach((r) => {
      const ops = Buffer.from(decodePDFRawStream(pdf.context.lookup(r) as PDFRawStream).decode()).toString('latin1');
      for (const m of ops.matchAll(/\/(\S+) ([\d.]+) Tf\s*[\d.]+ TL\s*1 0 0 1 ([\d.-]+) ([\d.-]+) Tm\s*<([0-9A-Fa-f]*)> Tj/g)) {
        out.push({ font: m[1].replace(/-\d+$/, ''), size: Number(m[2]), x: Number(m[3]), y: Number(m[4]), text: Buffer.from(m[5], 'hex').toString('latin1') });
      }
    });
    return out;
  });
}
const lines = (pg: Drawn[]) => pg.map((d) => d.text.trim()).filter(Boolean);
/** Index of the page whose first drawn line starts with text, or -1. */
const startsPage = (pp: Drawn[][], text: string) => pp.findIndex((pg) => (lines(pg)[0] || '').startsWith(text));
const noBlankPage = (pp: Drawn[][]) => expect(pp.map((pg, i) => [i, lines(pg).length > 0])).toEqual(pp.map((_, i) => [i, true]));

describe('text PDF: a page before the sections', () => {
  for (const [brand, ctx] of Object.entries(CTX)) {
    it(`${brand}: starts its own page after the contents, and Section 1.0 starts the next page`, async () => {
      const pp = await pages(await writeOmPdfBytes(html(ctx, [solo('pgn', 'IMPORTANT NOTICE')]), 'T'));
      const at = startsPage(pp, 'IMPORTANT NOTICE');
      expect(at).toBeGreaterThan(0);
      expect(lines(pp[at])).toEqual(['IMPORTANT NOTICE', 'IMPORTANT NOTICE body text.']);
      // The contents end on the page before it.
      expect(lines(pp[at - 1]).some((l) => /^\d+\.0\b/.test(l))).toBe(true);
      expect(startsPage(pp, 'Section 1.0')).toBe(at + 1);
      noBlankPage(pp);
    });
  }

  it('two back to back: each on its own page, no blank page between them', async () => {
    const pp = await pages(await writeOmPdfBytes(html(CTX.trt, [solo('pga', 'FIRST NOTICE'), solo('pgb', 'SECOND NOTICE')]), 'T'));
    const a = startsPage(pp, 'FIRST NOTICE');
    expect(a).toBeGreaterThan(0);
    expect(startsPage(pp, 'SECOND NOTICE')).toBe(a + 1);
    expect(startsPage(pp, 'Section 1.0')).toBe(a + 2);
    noBlankPage(pp);
  });

  it('a page that is already empty is not turned again: one at the very start makes no blank first page', async () => {
    const pp = await pages(await writeOmPdfBytes('<div class="om-solo-page"><p class="om-solo-title" style="x">NOTICE</p><div class="om-indent">Body.</div></div><p>After</p>', 'T'));
    expect(pp.map(lines)).toEqual([['NOTICE', 'Body.', 'After']]);
  });

  it('the title is bold 10.5pt and centred, as in print', async () => {
    const pp = await pages(await writeOmPdfBytes(html(CTX.ps, [solo('pgn', 'IMPORTANT NOTICE')]), 'T'));
    const t = pp[startsPage(pp, 'IMPORTANT NOTICE')][0];
    const f = await (await PDFDocument.create()).embedFont(StandardFonts.HelveticaBold);
    const w = Array.from('IMPORTANT NOTICE').reduce((m, c) => m + f.widthOfTextAtSize(c, 10.5), 0);
    expect([t.font, t.size]).toEqual(['Helvetica-Bold', 10.5]);
    expect(t.x + w / 2).toBeCloseTo(306, 3);
  });
});

describe('text PDF: a page after a section', () => {
  for (const [brand, ctx] of Object.entries(CTX)) {
    it(`${brand}: starts a page and ends it; what follows starts the next page`, async () => {
      const plain = await pages(await writeOmPdfBytes(html(ctx, []), 'T'));
      const pp = await pages(await writeOmPdfBytes(html(ctx, [solo('pgm', 'MID NOTE', '1.2')]), 'T'));
      const at = startsPage(pp, 'MID NOTE');
      expect(at).toBeGreaterThan(0);
      expect(lines(pp[at])).toEqual(['MID NOTE', 'MID NOTE body text.']);
      // The first line printed after 1.2 (and its content) on main starts the page after it.
      const section13 = lines(plain.flat()).find((l) => /^Section 1\.3\b/.test(l))!;
      expect(startsPage(pp, section13)).toBe(at + 1);
      noBlankPage(pp);
    });
  }

  it('the title is bold 10.5pt and centred', async () => {
    const pp = await pages(await writeOmPdfBytes(html(CTX.trt, [solo('pgm', 'MID NOTE', '1.2')]), 'T'));
    const t = pp[startsPage(pp, 'MID NOTE')][0];
    const f = await (await PDFDocument.create()).embedFont(StandardFonts.HelveticaBold);
    const w = Array.from('MID NOTE').reduce((m, c) => m + f.widthOfTextAtSize(c, 10.5), 0);
    expect([t.font, t.size]).toEqual(['Helvetica-Bold', 10.5]);
    expect(t.x + w / 2).toBeCloseTo(306, 3);
  });

  it('two back to back: one page each, no blank page between them', async () => {
    const pp = await pages(await writeOmPdfBytes(html(CTX.trt, [solo('pgm', 'MID ONE', '1.2'), solo('pgn', 'MID TWO', '1.2')]), 'T'));
    const a = startsPage(pp, 'MID ONE');
    expect(a).toBeGreaterThan(0);
    expect(startsPage(pp, 'MID TWO')).toBe(a + 1);
    expect(lines(pp[a + 2])[0]).toMatch(/^Section 1\.3\b/);
    noBlankPage(pp);
  });

  it('one at the very end leaves no blank last page', async () => {
    const pp = await pages(await writeOmPdfBytes('<p>Before</p><div class="om-solo-page om-solo-page-mid"><p style="text-align:center;font-weight:700;">LAST</p></div>', 'T'));
    expect(pp.map(lines)).toEqual([['Before'], ['LAST']]);
  });

  it('a page and the page before the sections together: no blank page anywhere', async () => {
    const pp = await pages(await writeOmPdfBytes(html(CTX.ps, [solo('pgn', 'IMPORTANT NOTICE'), solo('pgm', 'MID NOTE', '1.2')]), 'T'));
    expect(startsPage(pp, 'IMPORTANT NOTICE')).toBeGreaterThan(0);
    expect(startsPage(pp, 'MID NOTE')).toBeGreaterThan(startsPage(pp, 'Section 1.0'));
    noBlankPage(pp);
  });
});

describe('print: the section after a page before the sections', () => {
  const shell = (doc: string) => {
    const d = new DOMParser().parseFromString(`<!DOCTYPE html><html><head></head><body><div id="om-root">${doc}</div></body></html>`, 'text/html');
    installTheadRunningHeader(d);
    return d;
  };
  const majorRows = (d: Document) =>
    [...d.querySelectorAll('table.om-print-shell > tbody > tr')].filter((tr) => tr.querySelector('h2.om-major-heading'));
  for (const [brand, ctx] of Object.entries(CTX)) {
    it(`${brand}: Section 1.0 starts a page after it; every other section breaks as before`, () => {
      const without = majorRows(shell(html(ctx, [])));
      const rows = majorRows(shell(html(ctx, [solo('pgn', 'IMPORTANT NOTICE')])));
      expect(without[0].classList.contains('om-major-break')).toBe(false);
      expect(rows.map((r) => r.classList.contains('om-major-break'))).toEqual(without.map(() => true));
      // The row before Section 1.0 holds the page before the sections.
      expect((rows[0].previousElementSibling as Element).querySelector('.om-solo-page')).not.toBeNull();
    });
  }
  it('a page after a section changes no section break (it already ends its page)', () => {
    const without = majorRows(shell(html(CTX.trt, [])));
    const rows = majorRows(shell(html(CTX.trt, [solo('pgm', 'MID NOTE', '1.2')])));
    expect(rows.map((r) => r.className)).toEqual(without.map((r) => r.className));
  });
});

// Books without pages of their own: the same bytes as main 1d22806 (fake clock 2026-10-19T12:00Z, title 'T';
// print shell HTML after installTheadRunningHeader). Hashes taken on main. The text PDF hashes are those of
// fix/table-row-page-break: in the text PDF it keeps a table row on one page and a table's caption and header
// with its first row, which moves Table 5-1 (caption, header and first row) to the next page in both books.
// Print-shell hashes refreshed for keep-head wraps (text PDF bytes unchanged).
const sha = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex');
const MAIN_TEXT_PDF: Record<string, string> = {
  // Re-baselined 2026-12-04 for the legend (DANGER, WARNING, CAUTION, NOTE) and VERT's new default definitions; with the old legend defaults the earlier hashes return.
  // Revision page now prints its tables like any other table; stubbing that page on main and this branch gives identical hashes, so nothing else changed.
  trt: '8cad4a2ec543bfbd46ee9788a38696abccd3cf813850587d8afd138368421ca5',
  ps: '0c15a3f30e128f32c51b49685eb491edcb4d93c4e52ecc29ca446be109d3947a',
};
const MAIN_PRINT_SHELL: Record<string, string> = {
  trt: 'd84571bf8b0418176b7623ab507e9cf43c6e023af6677b66f9fb8e95387d670b',
  ps: '1e0c37c2ddd0a6f7f077e0dd05149f72a2a58fa627e8d902643f15139d2db42e',
};
describe('books without pages of their own print as on main', () => {
  for (const [brand, ctx] of Object.entries(CTX)) {
    it(`${brand}: text PDF bytes and print shell HTML unchanged`, async () => {
      const doc = html(ctx, []);
      // As the app writes it: WET links in WET blue.
      expect(sha(await writeOmPdfBytes(doc, 'T', brand === 'trt' ? { linkColor: '#1F58A5' } : {}))).toBe(MAIN_TEXT_PDF[brand]);
      const d = new DOMParser().parseFromString(`<!DOCTYPE html><html><head></head><body><div id="om-root">${doc}</div></body></html>`, 'text/html');
      installTheadRunningHeader(d);
      expect(sha(asMainWetStyle(d.documentElement.outerHTML))).toBe(MAIN_PRINT_SHELL[brand]);
    });
  }


});

// A wrapped title is drawn without kerning (each Tj advances by the glyph widths), so it is wrapped at that width:
// a kern-heavy all-caps title whose first line fits 504pt kerned but not as drawn must still fit and centre.
describe('text PDF: a wrapped solo-page title fits the margins and is centred', () => {
  const KERN_TITLE = 'YARD YARD VALVE AWAY AVOW TRAY VALVE WAVY FLOW AWAY TOYOTA AVAILABLE AVAILABLE AWAY';
  const bolded = (t: string) => t.split(' ').map((w) => (w === 'TRAY' ? w : `<strong>${w}</strong>`)).join('<strong> </strong>');
  const cases: Record<string, string> = {
    'page before the sections': `<div class="om-solo-page"><p class="om-solo-title" style="text-align:center;font-weight:700 !important;font-size:14px;">${KERN_TITLE}</p><div class="om-indent">Body.</div></div><p>After</p>`,
    'page before the sections, a word set regular': `<div class="om-solo-page"><p class="om-solo-title om-solo-marks" style="text-align:center;font-weight:700 !important;font-size:14px;">${bolded(KERN_TITLE)}</p><div class="om-indent">Body.</div></div><p>After</p>`,
    'page after a section': `<p>Before</p><div class="om-solo-page om-solo-page-mid"><p style="text-align:center;font-weight:700;font-size:14px;">${KERN_TITLE}</p><div class="om-indent">Body.</div></div><p>After</p>`,
  };
  for (const [name, doc] of Object.entries(cases)) {
    it(`${name}: every drawn line is within 54..558pt and centred on 306pt (±0.01)`, async () => {
      const d = await PDFDocument.create();
      const f: Record<string, Awaited<ReturnType<typeof d.embedFont>>> = {
        Helvetica: await d.embedFont(StandardFonts.Helvetica),
        'Helvetica-Bold': await d.embedFont(StandardFonts.HelveticaBold),
      };
      const drawnW = (t: Drawn) => Array.from(t.text).reduce((m, c) => m + f[t.font].widthOfTextAtSize(c, t.size), 0);
      const title = (await pages(await writeOmPdfBytes(doc, 'T'))).flat().filter((t) => t.size === 10.5);
      const rows = [...new Set(title.map((t) => t.y))].map((y) => title.filter((t) => t.y === y));
      // It wraps, and every word of it is drawn once.
      expect(rows.length).toBeGreaterThan(1);
      expect(rows.map((r) => r.map((t) => t.text).join('').trim()).join(' ')).toBe(KERN_TITLE);
      rows.forEach((r) => {
        const x0 = r[0].x;
        const last = r[r.length - 1];
        const x1 = last.x + drawnW({ ...last, text: last.text.trimEnd() });
        expect(x0).toBeGreaterThanOrEqual(54 - 0.01);
        expect(x1).toBeLessThanOrEqual(558 + 0.01);
        expect(Math.abs((x0 + x1) / 2 - 306)).toBeLessThanOrEqual(0.01);
      });
    });
  }
});

// Left-aligned lines with symbols (body, headings, a link in WET blue) keep the advance they had on main: only
// centred solo-page titles changed. Hashes taken on main 41c63d5 and 05ed908 (fake clock, title 'T').
describe('text PDF: left-aligned lines with symbols are drawn as on main', () => {
  const DOC =
    '<h2 class="om-major-heading">Section 1.0 WAVY TOYOTA \u2192 AVAILABLE</h2><h3>1.1 YARD AWAY \u2713 VALVE</h3>' +
    '<p>Turn the WAVY TOYOTA valve \u2192 AVAILABLE, check \u2713 AWAY and <a href="https://example.com/t">TOYOTA \u2192 WAVY</a> after it.</p>';
  const SYM_MAIN: Record<string, string> = {
    plain: 'c56c078b68a19fe5e058fb6481bd0b66071dea98ed1d508ee036f4c8e36844b8',
    wet: 'a5034857cffc7617e38e6e8b1264901e4adb3c87f46ac7aa3e7398bc94e51c22',
  };
  for (const [name, opts] of Object.entries({ plain: {}, wet: { linkColor: '#1F58A5' } })) {
    it(`${name}: text PDF bytes unchanged`, async () => {
      const symFont = new Uint8Array(readFileSync('public' + SYMBOL_FONT_URL));
      expect(sha(await writeOmPdfBytes(DOC, 'T', { ...opts, loadSymbolFont: () => Promise.resolve(symFont) }))).toBe(SYM_MAIN[name]);
    });
  }
});

// A centred title with arrows or check marks: each run (Helvetica-Bold, then the symbol font, and so on) starts
// where the run before it ends as drawn, so no symbol overprints the letters before it and the line is centred.
describe('text PDF: a wrapped solo-page title with symbols is centred and nothing overprints', () => {
  const SYM_TITLE = 'YARD YARD VALVE AWAY \u2192 AVOW TRAY VALVE \u2713 WAVY FLOW AWAY TOYOTA \u2192 AVAILABLE AVAILABLE \u2713 AWAY';
  const symbols = Array.from(SYM_TITLE).filter((c) => c === '\u2192' || c === '\u2713');
  const linked = SYM_TITLE.replace('TOYOTA', '<a href="https://example.com/t">TOYOTA</a>');
  const cases: Record<string, [string, { linkColor?: string }]> = {
    'page before the sections': [`<div class="om-solo-page"><p class="om-solo-title" style="text-align:center;font-weight:700 !important;font-size:14px;">${SYM_TITLE}</p><div class="om-indent">Body.</div></div><p>After</p>`, {}],
    'page after a section': [`<p>Before</p><div class="om-solo-page om-solo-page-mid"><p style="text-align:center;font-weight:700;font-size:14px;">${SYM_TITLE}</p><div class="om-indent">Body.</div></div><p>After</p>`, {}],
    'page before the sections, a linked word in WET blue': [`<div class="om-solo-page"><p class="om-solo-title" style="text-align:center;font-weight:700 !important;font-size:14px;">${linked}</p><div class="om-indent">Body.</div></div><p>After</p>`, { linkColor: '#1F58A5' }],
  };
  for (const [name, [doc, opts]] of Object.entries(cases)) {
    it(`${name}: every run starts where the one before it ends (unkerned); each line within 54..558pt and centred (±0.01)`, async () => {
      const symFont = new Uint8Array(readFileSync('public' + SYMBOL_FONT_URL));
      const d = await PDFDocument.create();
      d.registerFontkit(fontkit);
      const f = { 'Helvetica-Bold': await d.embedFont(StandardFonts.HelveticaBold), DejaVuSans: await d.embedFont(symFont) };
      const bytes = await writeOmPdfBytes(doc, 'T', { ...opts, loadSymbolFont: () => Promise.resolve(symFont) });
      const drawn = (await pages(bytes)).flat().filter((t) => t.size === 10.5);
      // A symbol-font run is glyph ids (2 bytes each): it stands for the next symbols of the title, in order.
      let k = 0;
      const runs = drawn.map((t) => {
        if (t.font !== 'DejaVuSans') return { ...t, w: Array.from(t.text).reduce((m, c) => m + f['Helvetica-Bold'].widthOfTextAtSize(c, 10.5), 0) };
        const text = symbols.slice(k, (k += t.text.length / 2)).join('');
        return { ...t, text, w: Array.from(text).reduce((m, c) => m + f.DejaVuSans.widthOfTextAtSize(c, 10.5), 0) };
      });
      expect(k).toBe(symbols.length);
      const rows = [...new Set(runs.map((t) => t.y))].map((y) => runs.filter((t) => t.y === y));
      expect(rows.length).toBeGreaterThan(1);
      expect(rows.map((r) => r.map((t) => t.text).join('').trim()).join(' ')).toBe(SYM_TITLE);
      // The symbols really fall mid-line, after kerned pairs.
      expect(rows.some((r) => r.some((t, i) => t.font === 'DejaVuSans' && i > 0 && i < r.length - 1))).toBe(true);
      rows.forEach((r) => {
        r.slice(1).forEach((t, i) => expect(Math.abs(t.x - (r[i].x + r[i].w))).toBeLessThanOrEqual(0.01));
        const x0 = r[0].x;
        const last = r[r.length - 1];
        const x1 = last.x + last.w - (last.text.length - last.text.trimEnd().length) * f['Helvetica-Bold'].widthOfTextAtSize(' ', 10.5);
        expect(x0).toBeGreaterThanOrEqual(54 - 0.01);
        expect(x1).toBeLessThanOrEqual(558 + 0.01);
        expect(Math.abs((x0 + x1) / 2 - 306)).toBeLessThanOrEqual(0.01);
      });
    });
  }
});

// A title with words set regular fits a line by its drawn (mixed-weight) width, not as if all of it were bold:
// this one is 487.29pt as drawn but 521.09pt all bold, so it stays on one line.
describe('text PDF: a part-regular solo-page title fits by its mixed-weight width', () => {
  const TITLE = 'NOTE the pump station wet well level sensors are checked every week by the operator on duty here now';
  it('one line, centred on 306pt (±0.01)', async () => {
    const [w0, ...rest] = TITLE.split(' ');
    const doc = `<div class="om-solo-page"><p class="om-solo-title om-solo-marks" style="text-align:center;font-weight:700 !important;font-size:14px;"><strong>${w0}</strong> ${rest.join(' ')}</p><div class="om-indent">Body.</div></div><p>After</p>`;
    const d = await PDFDocument.create();
    const f: Record<string, Awaited<ReturnType<typeof d.embedFont>>> = {
      Helvetica: await d.embedFont(StandardFonts.Helvetica),
      'Helvetica-Bold': await d.embedFont(StandardFonts.HelveticaBold),
    };
    const title = (await pages(await writeOmPdfBytes(doc, 'T'))).flat().filter((t) => t.size === 10.5);
    expect([...new Set(title.map((t) => t.y))]).toHaveLength(1);
    expect(title.map((t) => t.text).join('').trim()).toBe(TITLE);
    expect(title.map((t) => t.font)).toEqual(['Helvetica-Bold', ...rest.map(() => 'Helvetica')]);
    const last = title[title.length - 1];
    const x1 = last.x + Array.from(last.text.trimEnd()).reduce((m, c) => m + f[last.font].widthOfTextAtSize(c, 10.5), 0);
    expect(Math.abs((title[0].x + x1) / 2 - 306)).toBeLessThanOrEqual(0.01);
  });
});

// Only the first section heading after a page of its own starts a page; the ones after it run on as before.
describe('text PDF: only the first heading after a page of its own breaks', () => {
  const majors = '<h2 class="om-major-heading">Section 1.0 One</h2><p>one</p><h2 class="om-major-heading">Section 2.0 Two</h2><p>two</p><h2 class="om-major-heading">Section 3.0 Three</h2><p>three</p>';
  it('page before the sections, then three sections', async () => {
    const pp = await pages(await writeOmPdfBytes(`<p>Contents</p><div class="om-solo-page"><p class="om-solo-title" style="x">NOTICE</p><div class="om-indent">Body.</div></div>${majors}`, 'T'));
    expect(pp.map(lines)).toEqual([['Contents'], ['NOTICE', 'Body.'], ['Section 1.0 One', 'one', 'Section 2.0 Two', 'two', 'Section 3.0 Three', 'three']]);
  });
  it('page after a section, then three sections', async () => {
    const pp = await pages(await writeOmPdfBytes(`<p>Before</p><div class="om-solo-page om-solo-page-mid"><p style="text-align:center;font-weight:700;">MID</p><div class="om-indent">Body.</div></div>${majors}`, 'T'));
    expect(pp.map(lines)).toEqual([['Before'], ['MID', 'Body.'], ['Section 1.0 One', 'one', 'Section 2.0 Two', 'two', 'Section 3.0 Three', 'three']]);
  });
});
