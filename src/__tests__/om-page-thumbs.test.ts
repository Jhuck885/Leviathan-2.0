// @vitest-environment jsdom
// Navigation pane Pages tab: the page model read from the print pagination, one page's picture,
// page geometry, grid keys, and the print CSS as it prints. jsdom has no layout, so pages are
// given directly (a Map, as measurePrintPages returns) or faked from data-col as in om-print-pages.test.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildPageModel,
  clonePage,
  currentPage,
  gridKey,
  pageGeometry,
  printedCssText,
  thumbLabel,
  thumbSize,
  targetForSec,
  secForTarget,
  frontMatterKeys,
} from '@/lib/om-page-thumbs';
import { PRINT_STEPS, printFilename } from '@/lib/om-page-layout';
import { resolvePrintBrand } from '@/lib/om-brand-resolve';
import { measurePrintPages } from '@/lib/om-print-pages';

afterEach(() => {
  vi.restoreAllMocks();
  document.head.innerHTML = '';
  document.body.innerHTML = '';
});

function book() {
  document.body.innerHTML = `<div id="om-root">
    <div class="om-cover" id="cover"><p>Cover</p></div>
    <div class="om-revision" id="rev"><p>Revisions</p></div>
    <div class="om-toc" id="toc"><div class="toc-line" data-sec="1.0">1.0 Intro</div></div>
    <table class="om-print-shell" id="shell"><thead id="head"><tr><td>RUNNING HEADER</td></tr></thead><tbody id="body">
      <tr id="r1"><td><h2 data-sec="1.0" id="h1">1.0 Intro</h2></td></tr>
      <tr id="r2"><td><p id="p1">Intro text</p></td></tr>
      <tr id="r3"><td><div class="om-table-block" id="tb"><table id="dt"><thead id="dth"><tr><th>Tag</th></tr></thead><tbody id="dtb">
        <tr id="d1"><td>A</td></tr><tr id="d2"><td>B</td></tr><tr id="d3"><td>C</td></tr>
      </tbody></table></div></td></tr>
      <tr id="r4"><td><h3 data-sec="1.1" id="h11">1.1 Scope</h3></td></tr>
    </tbody></table>
    <table class="om-print-shell om-print-landscape" id="land"><thead><tr><td>RUNNING HEADER</td></tr></thead><tbody>
      <tr id="l1"><td><h3 data-sec="1.2" id="h12">1.2 Wide table</h3></td></tr>
    </tbody></table>
    <table class="om-print-shell" id="shell2"><thead><tr><td>RUNNING HEADER</td></tr></thead><tbody>
      <tr id="z1"><td><h2 data-sec="2.0" id="h2">2.0 Operation</h2></td></tr>
    </tbody></table>
  </div>`;
  const root = document.getElementById('om-root')!;
  const $ = (id: string) => document.getElementById(id)!;
  // Cover 1, revision 2, TOC 3; body 4-5 (the data table splits after row B); landscape 6; 2.0 on 7.
  const pages = new Map<Element, number>();
  const set = (id: string, p: number) => {
    pages.set($(id), p);
    $(id).querySelectorAll('*').forEach((el) => pages.has(el) || pages.set(el, p));
  };
  set('cover', 1);
  set('rev', 2);
  set('toc', 3);
  pages.set($('shell'), 4);
  pages.set($('body'), 4);
  set('r1', 4);
  set('r2', 4);
  pages.set($('r3'), 4);
  pages.set($('r3').firstElementChild!, 4);
  pages.set($('tb'), 4);
  pages.set($('dt'), 4);
  set('dth', 4);
  pages.set($('dtb'), 4);
  set('d1', 4);
  set('d2', 4);
  set('d3', 5);
  set('r4', 5);
  set('land', 6);
  set('shell2', 7);
  // The print shell's header row is hidden in the measure copy: it has no page.
  root.querySelectorAll('table.om-print-shell > thead').forEach((h) => {
    pages.delete(h);
    h.querySelectorAll('*').forEach((el) => pages.delete(el));
  });
  const split = new Set<Element>(['shell', 'body', 'r3', 'tb', 'dt', 'dtb'].map($));
  split.add($('r3').firstElementChild!);
  return { root, pages, split, $ };
}

describe('buildPageModel', () => {
  it('lists every printed page with its kind, orientation and section', () => {
    const { root, pages } = book();
    const model = buildPageModel(root, { pageCount: 7, pages, settled: true });
    expect(model.pages.map((p) => [p.page, p.kind, p.landscape, p.sec])).toEqual([
      [1, 'cover', false, null],
      [2, 'revision', false, null],
      [3, 'toc', false, null],
      [4, 'body', false, '1.0'],
      [5, 'body', false, '1.1'],
      [6, 'body', true, '1.2'],
      [7, 'body', false, '2.0'],
    ]);
    expect(model.pages[0].heading).toBe('Cover');
    expect(model.pages[3].heading).toBe('1.0 Intro');
    // The TOC line with data-sec is not a heading.
    expect(model.secPages).toEqual({ '1.0': 4, '1.1': 5, '1.2': 6, '2.0': 7 });
  });

  it('gives a page with no heading of its own the section running onto it', () => {
    const { root, pages, $ } = book();
    // Move 1.1 to page 6's place: page 5 then only holds row C of section 1.0.
    pages.set($('r4'), 6);
    pages.set($('h11'), 6);
    const model = buildPageModel(root, { pageCount: 7, pages, settled: true });
    expect(model.pages[4]).toMatchObject({ page: 5, sec: '1.0', heading: '1.0 Intro' });
  });

  it('current page is the page the section heading prints on', () => {
    const { root, pages } = book();
    const model = buildPageModel(root, { pageCount: 7, pages, settled: false });
    expect(model.settled).toBe(false);
    expect(currentPage(model, '1.1')).toBe(5);
    expect(currentPage(model, '9.9')).toBeNull();
    expect(currentPage(null, '1.1')).toBeNull();
    expect(currentPage(model, null)).toBeNull();
  });
});

describe('clonePage', () => {
  const text = (f: DocumentFragment) => (f.textContent || '').replace(/\s+/g, ' ').trim();

  it('takes whole blocks on the page and leaves the print DOM unchanged', () => {
    const { root, pages, split } = book();
    const before = root.innerHTML;
    expect(text(clonePage(root, 1, pages, split, document))).toBe('Cover');
    expect(text(clonePage(root, 3, pages, split, document))).toBe('1.0 Intro');
    expect(root.innerHTML).toBe(before);
  });

  it('repeats the running header and a split table header on each page', () => {
    const { root, pages, split } = book();
    const p4 = clonePage(root, 4, pages, split, document);
    expect(text(p4)).toBe('RUNNING HEADER 1.0 Intro Intro text Tag AB');
    const p5 = clonePage(root, 5, pages, split, document);
    expect(text(p5)).toBe('RUNNING HEADER Tag C 1.1 Scope');
    expect(p5.querySelectorAll('table.om-print-shell').length).toBe(1);
  });

  it('keeps landscape pages in their landscape shell', () => {
    const { root, pages, split } = book();
    const p6 = clonePage(root, 6, pages, split, document);
    expect(p6.querySelector('table.om-print-landscape')).not.toBeNull();
    expect(text(p6)).toBe('RUNNING HEADER 1.2 Wide table');
    expect(text(clonePage(root, 8, pages, split, document))).toBe('');
  });
});

describe('page geometry', () => {
  it('portrait is 8.5 x 11 and landscape 11 x 8.5, from the print @page rules', () => {
    expect(pageGeometry(false)).toMatchObject({ width: 816, height: 1056, contentWidth: 720 });
    expect(pageGeometry(true)).toMatchObject({ width: 1056, height: 816, contentWidth: 960 });
    expect(pageGeometry(false, true).margin).toEqual([48, 48, 48, 48]);
    pageGeometry(false).margin.forEach((m, i) => expect(m).toBeCloseTo([52.8, 48, 52.8, 48][i], 6));
  });

  it('landscape thumbnails are wide and short, at most a column wide', () => {
    const p = thumbSize(false, 110);
    const l = thumbSize(true, 110);
    expect(p).toMatchObject({ width: 110, height: 142 });
    expect(l.width).toBe(110);
    expect(l.height).toBeLessThan(l.width);
    expect(l.height).toBe(85);
  });
});

describe('gridKey', () => {
  it('moves in a two-column grid', () => {
    expect(gridKey('ArrowRight', 0, 5)).toBe(1);
    expect(gridKey('ArrowLeft', 0, 5)).toBe(0);
    expect(gridKey('ArrowDown', 1, 5)).toBe(3);
    expect(gridKey('ArrowDown', 3, 5)).toBe(3);
    expect(gridKey('ArrowUp', 3, 5)).toBe(1);
    expect(gridKey('ArrowUp', 1, 5)).toBe(1);
    expect(gridKey('Home', 3, 5)).toBe(0);
    expect(gridKey('End', 0, 5)).toBe(4);
    expect(gridKey('PageDown', 0, 5)).toBe(4);
    expect(gridKey('a', 0, 5)).toBeNull();
    expect(gridKey('ArrowRight', 0, 0)).toBeNull();
  });

  it('labels pages for screen readers', () => {
    expect(thumbLabel({ page: 6, landscape: true, kind: 'body', sec: '1.2', heading: '1.2 Wide table' })).toBe('Page 6, 1.2 Wide table, landscape');
    expect(thumbLabel({ page: 1, landscape: false, kind: 'cover', sec: null, heading: 'Cover' })).toBe('Page 1, Cover');
  });
});

describe('printedCssText', () => {
  it('unwraps print rules, drops screen-only rules, and moves html/body to :host', () => {
    document.head.innerHTML =
      '<style>html, body { font-size: 11px; } #om-root p { color: red; } @media print { .a { color: blue; } } @media screen { .b { color: green; } }</style>';
    const css = printedCssText(document.styleSheets);
    expect(css).toContain(':host, :host');
    expect(css).toContain('#om-root p');
    expect(css).toContain('.a');
    expect(css).not.toContain('.b');
    expect(css).not.toContain('@media');
  });
});

describe('the print layout the thumbnails use', () => {
  it('measures with measurePrintPages: every element gets its printed page', () => {
    // Fake Chrome's columns from data-col, as om-print-pages.test does (no @page rule: Letter, no margins).
    const STEP = 816 + 400;
    const rect = (left: number) => ({ left, top: 0, right: left + 10, bottom: 10, width: 10, height: 10, x: left, y: 0, toJSON: () => ({}) }) as DOMRect;
    const colsOf = (el: Element) => {
      const c = el.closest('[data-col]');
      return c ? c.getAttribute('data-col')!.split(',').map(Number) : [];
    };
    vi.spyOn(Element.prototype, 'getClientRects').mockImplementation(function (this: Element) {
      const l = colsOf(this).map((c) => rect(c * STEP));
      return Object.assign(l, { item: (i: number) => l[i] }) as unknown as DOMRectList;
    });
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const c = colsOf(this);
      return rect(c.length ? c[0] * STEP : 0);
    });
    document.body.innerHTML = `<div id="om-root">
      <div class="om-cover" data-col="0"><h1>Cover</h1></div>
      <div data-col="1,2"><h2 data-sec="1.0" data-col="1">1.0 A</h2><p data-col="2">more</p></div>
    </div>`;
    const root = document.getElementById('om-root')!;
    const measured = measurePrintPages(root, '*');
    const model = buildPageModel(root, measured);
    expect(model.pages.map((p) => [p.page, p.kind, p.sec])).toEqual([
      [1, 'cover', null],
      [2, 'body', '1.0'],
      [3, 'body', '1.0'],
    ]);
    const split = new Set(measured.split);
    expect((clonePage(root, 3, measured.pages, split, document).textContent || '').trim()).toBe('more');
  });
});

describe('om-page-layout follows Generate PDF', () => {
  it('runs the print window steps in the order exportOmPdf runs them', () => {
    const src = readFileSync(join(__dirname, '../lib/om-pdf-export.ts'), 'utf8');
    const body = src.slice(src.indexOf('export async function exportOmPdf'));
    const names = PRINT_STEPS.flatMap((s) => s.split('|'));
    const calls = Array.from(body.matchAll(new RegExp(`\\b(${names.join('|')})\\(`, 'g')), (m) => m[1]);
    const steps = calls.map((c) => PRINT_STEPS.find((s) => s.split('|').includes(c))!);
    const ordered = steps.filter((s, i) => s !== steps[i - 1]);
    expect(ordered).toEqual([...PRINT_STEPS]);
    // Every step exportOmPdf runs on the print document must be listed: a call taking the print
    // document or root that PRINT_STEPS does not name fails here (waiting for images changes nothing).
    const NOT_A_STEP = new Set(['waitForImages']);
    const onPrintDom = new Set(Array.from(body.matchAll(/\b([A-Za-z_]\w*)\((?:w\.document|rootEl|doc|root)\b/g), (m) => m[1]));
    expect([...onPrintDom].filter((c) => !NOT_A_STEP.has(c) && !names.includes(c))).toEqual([]);
    const mine = readFileSync(join(__dirname, '../lib/om-page-layout.ts'), 'utf8');
    // Shared PRINT_STEPS live in runPrintStepsThroughToc (layoutPrintPages + measureTocPagesAsPrint).
    const fnBody = mine.slice(mine.indexOf('export async function runPrintStepsThroughToc'));
    const myCalls = Array.from(fnBody.matchAll(new RegExp(`\\b(${names.join('|')})\\(`, 'g')), (m) => m[1]);
    const mySteps = myCalls.map((c) => PRINT_STEPS.find((s) => s.split('|').includes(c))!).filter((s, i, a) => s !== a[i - 1]);
    expect(mySteps).toEqual([...PRINT_STEPS]);
    expect(mine).toMatch(/layoutPrintPages[\s\S]*runPrintStepsThroughToc\(/);
    expect(mine).toMatch(/measureTocPagesAsPrint[\s\S]*runPrintStepsThroughToc\(/);
  });

  it('resolves the project type as exportOmPdf does', () => {
    // Both print paths call the one resolver in om-brand-resolve.ts.
    for (const f of ['../lib/om-pdf-export.ts', '../lib/om-page-layout.ts']) {
      expect(readFileSync(join(__dirname, f), 'utf8')).toContain('resolvePrintBrand(');
    }
    const src = readFileSync(join(__dirname, '../lib/om-brand-resolve.ts'), 'utf8');
    expect(src).toContain("if (explicit === 'TRT' || explicit === 'PS' || explicit === 'FB' || explicit === 'CP') return explicit;");
    expect(src).toContain('const m = src.match(/MCI[\\u2013\\u2014-]([A-Z]{2,3})/i);');
    expect(resolvePrintBrand('wet', 'x.pdf', '')).toBe('WET');
    expect(resolvePrintBrand('', 'MCI-TRT-0000001.pdf', '')).toBe('TRT');
    expect(resolvePrintBrand(undefined, 'x', '<p>none</p>')).toBe('PS');
  });
});

describe('pane wiring', () => {
  const targets = [
    { id: 's1', num: '1.0' },
    { id: 's1_2', num: '1.2' },
    { id: 'c-x', num: '2.0' },
  ];
  it('a page goes to its section, else the nearest parent heading', () => {
    expect(targetForSec('1.2', targets)).toBe('s1_2');
    expect(targetForSec('2.0', targets)).toBe('c-x');
    expect(targetForSec('1.2.3', targets)).toBe('s1_2');
    expect(targetForSec('9.1', targets)).toBeNull();
    expect(targetForSec(null, targets)).toBeNull();
  });
  it('the current heading gives the current section', () => {
    expect(secForTarget('s1_2', targets)).toBe('1.2');
    expect(secForTarget('nope', targets)).toBeNull();
    expect(secForTarget(null, targets)).toBeNull();
  });
  it('front matter pages go to the cover and revision panels', () => {
    expect(frontMatterKeys('cover')).toEqual(['cover']);
    expect(frontMatterKeys('toc')).toEqual(['toc', 'revision', 'cover']);
    expect(frontMatterKeys('body')).toEqual([]);
  });
});

describe('print file name', () => {
  it('matches Generate PDF (OmBuilder generatePdf)', () => {
    expect(printFilename('MCI-TRT-9999997-MNT-OMM-REV0')).toBe('MCI-TRT-9999997-MNT-OMM-REV0.pdf');
    expect(printFilename('')).toBe('OM.pdf');
    expect(printFilename('A/B')).toBe('A_B.pdf');
    const src = readFileSync(join(process.cwd(), 'src/components/OmBuilder.tsx'), 'utf8');
    expect(src).toContain(".replace(/[^a-zA-Z0-9._\\-\\u2013\\u2014 ]/g, '_')");
    expect(src).toContain("isPlaceholderDocNumber(ctx.documentNumber) ? 'OM-Unnumbered' : 'OM'");
  });
});
