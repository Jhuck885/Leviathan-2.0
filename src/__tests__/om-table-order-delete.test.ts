// @vitest-environment jsdom
// Table captions follow print order, as figures do. Delete 1.0 files its added sections into the next chapter's list
// after that chapter's own entries while print shows them first; "Table M-N" is numbered from print's own walk (the
// one walk that numbers figures), so print, the text PDF and the canvas captions number M-1, M-2 … down each chapter,
// before the Delete, after it, and after Restore. Every builder; each gets tables on the moved sections and on the
// chapters around them. Also: a typed "Figure – N" / "Table M-N" prefix is taken off whether N is the old list-order
// number or the print-order one.
import { describe, expect, it } from 'vitest';
import { getMedia, type MediaMap } from '@/lib/om-media';
import { blocksFromHtmlForTests } from '@/lib/om-pdf-write';
import { buildDocumentTableCaptions, listOrderFigureNumbersForTests, listOrderTableCaptionsForTests, nextDocumentTableCaption } from '@/lib/om-document-html';
import { captionLookup } from '@/components/om-table-print-context';
import { type PrintBook } from './fixtures/builder-print-cases';
import { DROP_BUILDER_CASES } from './fixtures/print-drop-cases';
import { baseBook, bookWith, del, html, restore, tplOf, withState } from './fixtures/keeps-book';
import type { KeepsBook } from '@/lib/om-delete-keeps';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { STOCK_TABLE_TITLES, applyTableNumber } from '@/lib/om-table-numbering';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

/** The book with one grid table (title `TBL <tag>`, or `title` when given) added to each section key. */
function withTables(book: PrintBook, at: [string, string, string?][]): PrintBook {
  const mediaMap: MediaMap = { ...((book.mediaMap || {}) as MediaMap) };
  at.forEach(([key, tag, title], i) => {
    const m = getMedia(mediaMap, key);
    const t = { id: `tbl-${i}`, title: title ?? `TBL ${tag}`, headers: ['A', 'B'], rows: [['1', '2']], variant: 'grid' as const };
    mediaMap[key] = { ...(mediaMap[key] || {}), ...m, tables: [...m.tables, t] };
  });
  return { ...book, mediaMap } as PrintBook;
}

/** Every table caption, in the order print puts them on the page. */
function printTables(h: string): string[] {
  const doc = new DOMParser().parseFromString(h, 'text/html');
  return [...doc.querySelectorAll('.om-table-title')].map((e) => (e.textContent || '').replace(/\s+/g, ' ').trim()).filter((t) => /^Table \d+-\d+/.test(t));
}
/** The same, as the text PDF writes them. */
function pdfTables(h: string): string[] {
  return blocksFromHtmlForTests(h)
    .filter((b): b is Extract<typeof b, { text: string }> => 'text' in b && /^Table \d+-\d+/.test(b.text))
    .map((b) => b.text.replace(/\s+/g, ' ').trim());
}
/** True when each chapter's tables run M-1, M-2, M-3 … in page order. */
function perChapterInOrder(caps: string[]): boolean {
  const seen = new Map<string, number>();
  return caps.every((c) => {
    const [, m, n] = /^Table (\d+)-(\d+)/.exec(c)!;
    const want = (seen.get(m) || 0) + 1;
    seen.set(m, want);
    return Number(n) === want;
  });
}
const docOpts = (b: PrintBook) => {
  const o = b as unknown as Parameters<typeof buildDocumentTableCaptions>[0];
  return { ctx: o.ctx, fields: o.fields, fixed: o.fixed, customSections: o.customSections, mediaMap: o.mediaMap, sectionOverrides: o.sectionOverrides };
};

describe('Table captions follow print order after Delete 1.0 and Restore (every builder)', () => {
  for (const key of DROP_BUILDER_CASES) {
    it(`${key}: tables on the moved sections and the chapters around them number M-1, M-2 … down each chapter (print, text PDF, canvas)`, async () => {
      const probe = await baseBook(key);
      const tpl = tplOf(probe);
      const hidden0 = (probe.sectionOverrides?.hidden || []) as string[];
      const shown = tpl.sectionGroups.map((g) => g.major).filter((m) => !hidden0.includes(`s${m}`));
      const first = shown[0];
      const next = shown[1];
      const { book, keeps } = await bookWith(key, [{ major: first, title: 'KA' }, { major: first, title: 'KB' }]);
      const ids = Object.values(keeps.customSections).flat();
      const idOf = (t: string) => ids.find((c) => c.title === t)!.id;
      const subOf = (m: number) => tpl.fixed.find(([id, , num]) => num.startsWith(`${m}.`) && !hidden0.includes(id))?.[0];
      const at: [string, string][] = [[idOf('KA'), 'KA'], [idOf('KB'), 'KB']];
      if (subOf(first)) at.push([subOf(first)!, 'first-own']);
      if (next) {
        at.push([`s${next}`, 'next-body']);
        if (subOf(next)) at.push([subOf(next)!, 'next-own']);
        const later = shown[2];
        if (later && subOf(later)) at.push([subOf(later)!, 'later-own']);
      }
      const tblBook = withTables(book, at);
      const stateOf = (k: KeepsBook) => withState(tblBook, k.customSections, k.sectionOverrides);
      const check = (k: KeepsBook, label: string) => {
        const b = stateOf(k);
        const h = html(b);
        const caps = printTables(h);
        expect(caps.length, label).toBeGreaterThan(0);
        expect(perChapterInOrder(caps), `${label}: ${caps.join(' | ')}`).toBe(true);
        expect(pdfTables(h), `${label}: text PDF`).toEqual(caps);
        // The canvas shows each locked table with the caption print gives it.
        const captionFor = captionLookup(buildDocumentTableCaptions(docOpts(b)));
        at.forEach(([, tag], i) => {
          const printed = caps.find((c) => c.endsWith(`TBL ${tag}`));
          if (printed) expect(captionFor(`tbl-${i}`), `${label}: canvas ${tag}`).toBe(printed);
        });
        return { h, caps };
      };
      const before = check(keeps, 'before');
      const after = del(keeps, [first]);
      const { caps: capsAfter } = check(after, 'after Delete 1.0');
      if (next) {
        // The moved sections print first in the chapter they join, so their tables come before its own.
        const pos = (t: string) => capsAfter.findIndex((c) => c.endsWith(`TBL ${t}`));
        expect(pos('KA')).toBeLessThan(pos('KB'));
        if (subOf(next)) expect(pos('KB')).toBeLessThan(pos('next-own'));
        // A new table opened in the chapter's own section is numbered as print will number it.
        const own = subOf(next);
        if (own) {
          const b = stateOf(after);
          const nextCap = nextDocumentTableCaption(docOpts(b), own);
          const withNew = printTables(html(withTables(b, [...at, [own, 'NEW']])));
          expect(withNew.find((c) => c.endsWith('TBL NEW'))).toBe(`${nextCap} – TBL NEW`);
        }
      }
      const back = restore(after, [first]);
      const { h } = check(back, 'after Restore');
      expect(h).toBe(before.h);
    }, 120000);
  }
});

describe('A typed number prefix is taken off whether it is the old list-order number or the print-order one', () => {
  for (const key of ['ps-go-by', 'trt-plh-goby', 'fb-omm', 'wsp-trt-default']) {
    it(`${key}: figures after Delete 1.0`, async () => {
      const probe = await baseBook(key);
      const tpl = tplOf(probe);
      const hidden0 = (probe.sectionOverrides?.hidden || []) as string[];
      const shown = tpl.sectionGroups.map((g) => g.major).filter((m) => !hidden0.includes(`s${m}`));
      const [first, next] = shown;
      const { book, keeps } = await bookWith(key, [{ major: first, title: 'KA' }, { major: first, title: 'KB' }]);
      const ids = Object.values(keeps.customSections).flat();
      const idOf = (t: string) => ids.find((c) => c.title === t)!.id;
      const own = tpl.fixed.find(([id, , num]) => num.startsWith(`${next}.`) && !hidden0.includes(id))?.[0] || `s${next}`;
      const after = del(keeps, [first]);
      const at: [string, string][] = [[own, 'own'], [idOf('KA'), 'KA'], [idOf('KB'), 'KB']];
      const figBook = (caption: (key: string, tag: string, i: number) => string) => {
        const mediaMap: MediaMap = { ...((book.mediaMap || {}) as MediaMap) };
        at.forEach(([k, tag], i) => {
          const m = getMedia(mediaMap, k);
          mediaMap[k] = { ...(mediaMap[k] || {}), ...m, images: [...m.images, { id: `fig-${i}`, dataUrl: PNG, caption: caption(k, tag, i) }] };
        });
        return withState({ ...book, mediaMap } as PrintBook, after.customSections, after.sectionOverrides);
      };
      const plain = figBook((_k, tag) => `FIG ${tag}`);
      const captions = (h: string) => [...new DOMParser().parseFromString(h, 'text/html').querySelectorAll('.om-figure-caption')].map((e) => (e.textContent || '').replace(/\s+/g, ' ').trim());
      const want = captions(html(plain)).filter((c) => / FIG (own|KA|KB)$/.test(c));
      expect(want).toHaveLength(3);
      const printNum = (tag: string) => parseInt(want.find((c) => c.endsWith(`FIG ${tag}`))!.replace(/^Figure – /, ''), 10);
      const listNums = listOrderFigureNumbersForTests(docOpts(plain));
      const listNum = (k: string, i: number) => listNums.get(`${k}::fig-${i}`)!;
      // The case is real: list order and print order give these figures different numbers.
      expect(at.some(([k, tag], i) => listNum(k, i) !== printNum(tag))).toBe(true);
      for (const typed of [(k: string, tag: string, i: number) => `Figure – ${listNum(k, i)} FIG ${tag}`, (_k: string, tag: string) => `Figure – ${printNum(tag)} FIG ${tag}`]) {
        const got = captions(html(figBook(typed))).filter((c) => / FIG (own|KA|KB)$/.test(c));
        expect(got).toEqual(want);
      }
    }, 120000);
  }
  for (const key of ['ps-go-by', 'trt-plh-goby', 'fb-omm', 'wsp-trt-default']) {
    it(`${key}: tables after Delete 1.0: a typed "Table M-N" goes only when it is the old or the new number`, async () => {
      const probe = await baseBook(key);
      const tpl = tplOf(probe);
      const hidden0 = (probe.sectionOverrides?.hidden || []) as string[];
      const shown = tpl.sectionGroups.map((g) => g.major).filter((m) => !hidden0.includes(`s${m}`));
      const [first, next] = shown;
      const { book, keeps } = await bookWith(key, [{ major: first, title: 'KA' }, { major: first, title: 'KB' }]);
      const ids = Object.values(keeps.customSections).flat();
      const idOf = (t: string) => ids.find((c) => c.title === t)!.id;
      const own = tpl.fixed.find(([id, , num]) => num.startsWith(`${next}.`) && !hidden0.includes(id))?.[0] || `s${next}`;
      const after = del(keeps, [first]);
      const at: [string, string][] = [[own, 'own'], [idOf('KA'), 'KA'], [idOf('KB'), 'KB']];
      const tblBook = (title: (key: string, tag: string, i: number) => string) =>
        withState(withTables(book, at.map(([k, tag], i) => [k, tag, title(k, tag, i)])), after.customSections, after.sectionOverrides);
      const plain = tblBook((_k, tag) => `TBL ${tag}`);
      const want = printTables(html(plain)).filter((c) => / TBL (own|KA|KB)$/.test(c));
      expect(want).toHaveLength(3);
      const printNum = (tag: string) => /^Table (\d+-\d+)/.exec(want.find((c) => c.endsWith(`TBL ${tag}`))!)![1];
      const listCaps = listOrderTableCaptionsForTests(docOpts(plain));
      const listNum = (k: string, i: number) => /^Table (\d+-\d+)/.exec(listCaps.get(`${k}::tbl-${i}`)!)![1];
      // The case is real: list order and print order give these tables different numbers.
      expect(at.some(([k, tag], i) => listNum(k, i) !== printNum(tag))).toBe(true);
      const tagged = (h: string) => printTables(h).filter((c) => / (own|KA|KB)$/.test(c));
      // The old (list-order) number and the new (print-order) number are taken off: print, text PDF.
      for (const typed of [(k: string, tag: string, i: number) => `Table ${listNum(k, i)} TBL ${tag}`, (_k: string, tag: string) => `Table ${printNum(tag)} – TBL ${tag}`]) {
        const h = html(tblBook(typed));
        expect(tagged(h)).toEqual(want);
        expect(pdfTables(h).filter((c) => / (own|KA|KB)$/.test(c))).toEqual(want);
      }
      // Any other number is the user's own text and is kept, as are partial prefixes.
      const kept = (tag: string) => [`Table 9-9 STBL ${tag}`, `Table ${printNum(tag)}9 STBL ${tag}`, `Table ${printNum(tag).split('-')[0]} STBL ${tag}`, `Tables ${printNum(tag)} STBL ${tag}`, `Table ${printNum(tag)}.5 STBL ${tag}`];
      for (let j = 0; j < kept('KA').length; j++) {
        const h = html(tblBook((_k, tag) => kept(tag)[j]));
        const keptWant = want.map((c) => {
          const tag = / TBL (own|KA|KB)$/.exec(c)![1];
          return `${/^Table \d+-\d+/.exec(c)![0]} – ${kept(tag)[j]}`;
        });
        expect(tagged(h)).toEqual(keptWant);
        expect(pdfTables(h).filter((c) => / (own|KA|KB)$/.test(c))).toEqual(keptWant);
      }
    }, 120000);
  }
});

describe('Stock preset table titles', () => {
  it('every "Table M-N – …" title a preset makes is a stock title, and loses its number whatever number it prints with', () => {
    const dir = join(process.cwd(), 'src/lib/om-presets');
    const found = new Set<string>();
    for (const f of readdirSync(dir)) {
      for (const m of readFileSync(join(dir, f), 'utf8').matchAll(/'(Table \d+-\d+ – [^']*)'/g)) found.add(m[1]);
    }
    expect(found.size).toBeGreaterThan(0);
    expect([...found].filter((t) => !STOCK_TABLE_TITLES.has(t))).toEqual([]);
    for (const t of STOCK_TABLE_TITLES) {
      const rest = t.replace(/^Table \d+-\d+ – /, '');
      expect(applyTableNumber(t, 7, 3)).toBe(`Table 7-3 – ${rest}`);
    }
    expect(applyTableNumber('Table 9-9 STBL KA', 7, 3)).toBe('Table 7-3 – Table 9-9 STBL KA');
    expect(applyTableNumber('Table 9-9 – Maintenance Schedule', 7, 3)).toBe('Table 7-3 – Table 9-9 – Maintenance Schedule');
  });
});
