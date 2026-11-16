// @vitest-environment jsdom
// Real print pagination (om-print-pages): page box geometry, and the page each element prints on
// read from the column it lands in. jsdom has no layout, so element boxes are faked from a
// data-col attribute (the column, i.e. page, Chrome would put the element in); copies keep it.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cssLengthPx, measurePrintPages, pageBoxFrom, printPageBox } from '@/lib/om-print-pages';
import { applyMeasuredTocPages } from '@/lib/om-toc-paginate';

const PAGE = { width: 720, height: 950.4, firstHeight: 960 };
const rect = (left: number, height = 10) => ({ left, top: 0, right: left + 10, bottom: height, width: 10, height, x: left, y: 0, toJSON: () => ({}) }) as DOMRect;

/**
 * What a method runs right now. When it is already a spy, its current implementation: vitest 4
 * re-uses an existing spy on a second spyOn, so the spy itself would call back into itself.
 */
function currentImpl<F extends (...args: never[]) => unknown>(fn: F): F {
  return (vi.isMockFunction(fn) ? (fn.getMockImplementation() ?? fn) : fn) as F;
}

// Columns are `width` wide with the 400px gap measurePrintPages puts between them. data-col may
// list several columns ("4,5": an element split across two pages). `override` can replace the
// columns of any element (layout that depends on the current DOM).
function fakeLayout(width = 720, override?: (el: Element) => number[] | null) {
  const STEP = width + 400;
  const boxes: string[] = [];
  const add = currentImpl(document.body.appendChild).bind(document.body);
  vi.spyOn(document.body, 'appendChild').mockImplementation(<T extends Node>(n: T): T => {
    if (n instanceof HTMLElement && n.style.columnWidth) boxes.push(n.style.height);
    return add(n);
  });
  const colsOf = (el: Element | null): number[] => {
    if (!el) return [];
    const o = override?.(el);
    if (o) return o;
    const c = el.closest('[data-col]');
    return c ? c.getAttribute('data-col')!.split(',').map(Number) : [];
  };
  const list = (cols: number[]) => {
    const l = cols.map((c) => rect(c * STEP));
    return Object.assign(l, { item: (i: number) => l[i] }) as unknown as DOMRectList;
  };
  vi.spyOn(Element.prototype, 'getClientRects').mockImplementation(function (this: Element) {
    return list(colsOf(this));
  });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this.tagName === 'THEAD') return rect(0, 54);
    const c = colsOf(this);
    return rect(c.length ? c[0] * STEP : 0);
  });
  // Text ranges: inside a [data-split-at=N] element split over two columns, characters from
  // offset N on are in the second column.
  Object.defineProperty(Range.prototype, 'getClientRects', {
    configurable: true,
    value: function (this: Range) {
      const node = this.startContainer;
      const el = node.nodeType === 3 ? node.parentElement : (node as Element);
      const cols = colsOf(el);
      const split = el?.closest('[data-split-at]');
      const oneChar = node === this.endContainer && this.endOffset - this.startOffset === 1;
      if (split && cols.length > 1 && oneChar) {
        return list([this.startOffset < Number(split.getAttribute('data-split-at')) ? cols[0] : cols[1]]);
      }
      return list(cols);
    },
  });
  return boxes;
}

function printDom() {
  document.head.innerHTML =
    '<style>.om-cover{break-after:page}.om-toc{break-before:page;break-after:page}' +
    'tr.om-major-break{break-before:page}@media print{.om-toc{color:red}}</style>';
  document.body.innerHTML = `<div id="om-root">
    <div class="om-cover" data-col="0"><h1>Cover</h1></div>
    <div class="om-toc" data-col="0">
      <div class="toc-line" data-toc-sec="1"><span class="toc-page">0</span></div>
      <div class="toc-line" data-toc-sec="1.1"><span class="toc-page">0</span></div>
      <div class="toc-line" data-toc-sec="2"><span class="toc-page">0</span></div>
      <div class="toc-line" data-toc-sec="2.1"><span class="toc-page">0</span></div>
    </div>
    <table class="om-print-shell"><thead><tr><td>header</td></tr></thead><tbody>
      <tr data-col="0"><td><h2 data-sec="1.0">Section 1.0</h2></td></tr>
      <tr data-col="1"><td><h3 data-sec="1.1">Section 1.1</h3></td></tr>
      <tr class="om-major-break" data-col="3"><td><h2 data-sec="2.0">Section 2.0</h2></td></tr>
      <tr data-col="3"><td><h3 data-sec="2.1">Section 2.1</h3></td></tr>
    </tbody></table></div>`;
  return document.getElementById('om-root') as HTMLElement;
}

afterEach(() => {
  vi.restoreAllMocks();
  delete (Range.prototype as { getClientRects?: unknown }).getClientRects;
  document.head.innerHTML = '';
  document.body.innerHTML = '';
});

describe('print page box', () => {
  it('Letter with the print margins is a 7.5in x 9.9in content box (10in on the first page)', () => {
    const m = 0.55 * 96, s = 0.5 * 96;
    const box = pageBoxFrom('letter', [m, s, m, s], [s, s, s, s]);
    expect(box.width).toBe(720);
    // 9.9in is 950.4px; Chrome prints it as 951px.
    expect(box.height).toBe(951);
    expect(box.firstHeight).toBe(960);
  });
  it('rounds the content height up to a whole pixel, as Chrome prints it', () => {
    // Measured in Chrome print: these content heights hold 947px, 953px and 955px of avoid-break blocks.
    const at = (top: number, bottom: number) => pageBoxFrom('letter', [top * 96, 48, bottom * 96, 48]).height;
    expect([at(0.57, 0.57), at(0.55, 0.53), at(0.55, 0.51), at(0.5, 0.5)]).toEqual([947, 953, 955, 960]);
  });
  it('reads landscape, A4 and explicit sizes; lengths in in, mm, pt, px', () => {
    expect(pageBoxFrom('letter landscape', [0, 0, 0, 0])).toMatchObject({ width: 1056, height: 816 });
    expect(pageBoxFrom('a4', [0, 0, 0, 0]).width).toBeCloseTo(793.7, 1);
    expect(pageBoxFrom('6in 4in', [0, 0, 0, 0])).toMatchObject({ width: 576, height: 384 });
    expect([cssLengthPx('0.5in'), cssLengthPx('25.4mm'), cssLengthPx('72pt'), cssLengthPx('12px'), cssLengthPx('auto')]).toEqual([48, 96, 96, 12, null]);
  });
});

describe('measurePrintPages', () => {
  it('pages follow the forced breaks and the column each element lands in', () => {
    const root = printDom();
    const boxes = fakeLayout();
    const html = root.outerHTML;
    const { pages, pageCount } = measurePrintPages(root, '[data-sec]', PAGE);
    const bySec = Object.fromEntries([...pages].map(([el, p]) => [el.getAttribute('data-sec'), p]));
    // cover p1, TOC p2, body from p3: columns 0, 1 and 3 of the body are pages 3, 4 and 6.
    expect(bySec).toEqual({ '1.0': 3, '1.1': 4, '2.0': 6, '2.1': 6 });
    expect(pageCount).toBe(6);
    // The first page uses the first-page height; the running header comes off every body page.
    expect(boxes).toEqual(['960px', '950.4px', `${950.4 - 54}px`]);
    // The print DOM is untouched and the measuring copies are gone; @media print is restored.
    expect(root.outerHTML).toBe(html);
    expect(document.body.children).toHaveLength(1);
    expect((document.styleSheets[0].cssRules[3] as CSSMediaRule).media.mediaText).toBe('print');
  });

  it('switches @media print on while measuring', () => {
    const root = printDom();
    fakeLayout();
    let seen = '';
    const real = window.getComputedStyle.bind(window);
    vi.spyOn(window, 'getComputedStyle').mockImplementation((el: Element) => {
      if (!seen) seen = (document.styleSheets[0].cssRules[3] as CSSMediaRule).media.mediaText;
      return real(el);
    });
    measurePrintPages(root, '[data-sec]', PAGE);
    expect(seen).toBe('all');
  });
});

describe('repeated table headers', () => {
  it('a data table continuing on the next page gets its header again at the top of that page', () => {
    const root = printDom();
    root.querySelector('tbody')!.insertAdjacentHTML(
      'beforeend',
      `<tr data-col="4"><td><table class="om-table"><thead><tr><th>Description</th></tr></thead><tbody>
        <tr><td>a</td></tr><tr><td>b</td></tr><tr data-col="5"><td>c</td></tr></tbody></table></td></tr>`
    );
    fakeLayout();
    const inserted: HTMLElement[] = [];
    const real = currentImpl(Node.prototype.insertBefore);
    vi.spyOn(Node.prototype, 'insertBefore').mockImplementation(function <T extends Node>(this: Node, n: T, ref: Node | null): T {
      if (n instanceof HTMLElement && n.hasAttribute('data-om-pp-head')) inserted.push(n);
      return real.call(this, n, ref) as T;
    });
    measurePrintPages(root, '[data-sec]', PAGE);
    expect(inserted.map((r) => [r.textContent, r.style.getPropertyValue('break-before'), (r.nextElementSibling as HTMLElement).textContent])).toEqual([
      ['Description', 'column', 'c'],
    ]);
  });
  it('a row with its own page break gets the header there and no second break', () => {
    const root = printDom();
    root.querySelector('tbody')!.insertAdjacentHTML(
      'beforeend',
      `<tr data-col="4"><td><table class="om-table"><thead><tr><th>Description</th></tr></thead><tbody>
        <tr><td>a</td></tr><tr style="break-before: page" data-col="5"><td>c</td></tr></tbody></table></td></tr>`
    );
    fakeLayout();
    const inserted: HTMLElement[] = [];
    const real = currentImpl(Node.prototype.insertBefore);
    vi.spyOn(Node.prototype, 'insertBefore').mockImplementation(function <T extends Node>(this: Node, n: T, ref: Node | null): T {
      if (n instanceof HTMLElement && n.hasAttribute('data-om-pp-head')) inserted.push(n);
      return real.call(this, n, ref) as T;
    });
    measurePrintPages(root, '[data-sec]', PAGE);
    const row = inserted[0].nextElementSibling as HTMLElement;
    expect([inserted[0].style.getPropertyValue('break-before'), row.textContent, row.style.getPropertyValue('break-before')]).toEqual(['column', 'c', 'auto']);
    // The print DOM keeps its break.
    expect((root.querySelectorAll('.om-table tbody tr')[1] as HTMLElement).style.breakBefore).toBe('page');
  });
});

describe('sub-pixel fragments in the page count', () => {
  // Body columns 0, 1 and 3 are pages 3, 4 and 6. data-tail="h" gives an element one more rect,
  // h px tall, in the column after its last one (the fragment a box leaves at the next page top);
  // data-solo="c:h" makes an element one rect h px tall in column c.
  function withTails() {
    const STEP = 720 + 400;
    const real = currentImpl(Element.prototype.getClientRects);
    vi.spyOn(Element.prototype, 'getClientRects').mockImplementation(function (this: Element) {
      const solo = this.getAttribute('data-solo');
      const base = Array.from(solo ? [] : (real.call(this) as unknown as DOMRect[]));
      const tail = this.getAttribute('data-tail');
      if (tail && base.length) base.push(rect(Math.max(...base.map((r) => r.left)) + STEP, Number(tail)));
      if (solo) base.push(rect(Number(solo.split(':')[0]) * STEP, Number(solo.split(':')[1])));
      return Object.assign(base, { item: (i: number) => base[i] }) as unknown as DOMRectList;
    });
  }
  const lastRow = (root: HTMLElement) => root.querySelector('tbody')!.lastElementChild!.firstElementChild!;
  it('a fragment under 1px left at the top of the next page is not a page; 1px is', () => {
    let root = printDom();
    fakeLayout();
    withTails();
    lastRow(root).setAttribute('data-tail', '0.97');
    expect(measurePrintPages(root, '[data-sec]', PAGE).pageCount).toBe(6);
    vi.restoreAllMocks();
    root = printDom();
    fakeLayout();
    withTails();
    lastRow(root).setAttribute('data-tail', '1');
    expect(measurePrintPages(root, '[data-sec]', PAGE).pageCount).toBe(7);
  });
  it('a whole box under 1px tall (a hairline rule) alone on a page still counts that page', () => {
    const root = printDom();
    root.querySelector('tbody')!.insertAdjacentHTML('beforeend', '<tr data-col="3"><td><hr data-solo="4:0.5"></td></tr>');
    fakeLayout();
    withTails();
    expect(measurePrintPages(root, '[data-sec]', PAGE).pageCount).toBe(7);
  });
});

describe('table header alone at the foot of a page', () => {
  it('the table and its kept title start on the next page instead', () => {
    const root = printDom();
    root.querySelector('tbody')!.insertAdjacentHTML(
      'beforeend',
      `<tr><td><p class="om-table-title" data-col="4" style="break-after: avoid; color: rgb(1, 2, 3)">Table 9</p>
        <table class="om-table"><thead data-col="4"><tr><th>Description</th></tr></thead><tbody>
        <tr data-col="5"><td>a</td></tr></tbody></table></td></tr>`
    );
    fakeLayout();
    const moved: string[] = [];
    const real = currentImpl(CSSStyleDeclaration.prototype.setProperty);
    vi.spyOn(CSSStyleDeclaration.prototype, 'setProperty').mockImplementation(function (this: CSSStyleDeclaration, ...a: [string, string | null, string?]) {
      real.apply(this, a);
      if (a[0] === 'break-before' && a[1] === 'column') moved.push(this.cssText);
    });
    measurePrintPages(root, '[data-sec]', PAGE);
    expect(moved.filter((t) => t.includes('rgb(1, 2, 3)'))).toHaveLength(1);
  });
});

describe('print TOC page numbers', () => {
  it('the print window TOC prints the measured page of each heading', () => {
    const root = printDom();
    // jsdom has no @page rules, so the page box is plain Letter (816px wide).
    fakeLayout(816);
    applyMeasuredTocPages(root);
    expect([...root.querySelectorAll('.toc-page')].map((e) => e.textContent)).toEqual(['3', '4', '6', '6']);
  });
});

// jsdom does not parse @page rules, so the document's style sheets are faked with page rules.
function pageSheets(rules: [string, Record<string, string>][]) {
  const cssRules = rules.map(([selectorText, props]) => ({ type: 6, selectorText, style: { getPropertyValue: (k: string) => props[k] || '' } }));
  vi.spyOn(document, 'styleSheets', 'get').mockReturnValue([{ cssRules }] as unknown as StyleSheetList);
}
const PRINT_PAGE: [string, Record<string, string>][] = [
  ['', { size: 'letter', 'margin-top': '0.55in', 'margin-right': '0.5in', 'margin-bottom': '0.55in', 'margin-left': '0.5in' }],
  [':first', { 'margin-top': '0.5in', 'margin-right': '0.5in', 'margin-bottom': '0.5in', 'margin-left': '0.5in' }],
];

describe('@page :first', () => {
  it('the first printed page takes its height from @page :first, later pages from @page', () => {
    pageSheets(PRINT_PAGE);
    const box = printPageBox(document);
    expect(box.width).toBe(720);
    expect(box.height).toBe(951);
    expect(box.firstHeight).toBe(960);
  });
  it('measurePrintPages without a page box reads it from the document: 960px first page, then 951px', () => {
    const root = printDom();
    const boxes = fakeLayout();
    pageSheets(PRINT_PAGE);
    measurePrintPages(root, '[data-sec]');
    const h = boxes.map((b) => parseFloat(b));
    expect(h).toHaveLength(3);
    [960, 951, 951 - 54].forEach((v, i) => expect(h[i]).toBeCloseTo(v, 6));
  });
});

describe('split table row', () => {
  it('the part of a row that continues on the next page starts below the repeated header', () => {
    const root = printDom();
    root.querySelector('tbody')!.insertAdjacentHTML(
      'beforeend',
      `<tr data-col="4"><td><table class="om-table"><thead><tr><th>Description</th></tr></thead><tbody>
        <tr data-col="4,5"><td data-split-at="6">alpha beta gamma</td><td><b data-col="4">x</b><i data-col="5"></i></td></tr>
        </tbody></table></td></tr>`
    );
    fakeLayout();
    const gaps: [string, string][] = [];
    const real = currentImpl(Node.prototype.insertBefore);
    vi.spyOn(Node.prototype, 'insertBefore').mockImplementation(function <T extends Node>(this: Node, n: T, ref: Node | null): T {
      if (n instanceof HTMLElement && n.hasAttribute('data-om-pp-gap')) gaps.push([n.style.height, ref?.nodeType === 3 ? ref.textContent || '' : (ref as Element).tagName]);
      return real.call(this, n, ref) as T;
    });
    measurePrintPages(root, '[data-sec]', PAGE);
    // Header height (54px) inserted where each cell crosses onto the next page: before "beta gamma"
    // in the text cell, before the element that starts on the next page in the other cell.
    expect(gaps).toEqual([
      ['54px', 'beta gamma'],
      ['54px', 'I'],
    ]);
  });
});

describe('split row that does not settle', () => {
  // A split row whose end moves one page further every time the measure inserts the header gap.
  const growing = (root: HTMLElement) => {
    root.querySelector('tbody')!.insertAdjacentHTML(
      'beforeend',
      `<tr data-col="4"><td><table class="om-table"><thead><tr><th>Description</th></tr></thead><tbody>
        <tr data-grow><td data-split-at="0">alpha beta gamma</td></tr></tbody></table></td></tr>`
    );
    return (el: Element) => {
      const row = el.closest('tr[data-grow]');
      return row ? [4, 5 + row.querySelectorAll('[data-om-pp-gap]').length] : null;
    };
  };
  it('the measure stops at the cap and reports that its pages are not reliable', () => {
    const root = printDom();
    fakeLayout(720, growing(root));
    const r = measurePrintPages(root, '[data-sec]', PAGE);
    expect(r.settled).toBe(false);
  });
  it('the print TOC is left blank instead of printing page numbers pushed out by the cap', () => {
    const root = printDom();
    root.querySelector('.toc-line[data-toc-sec="2.1"]')!.setAttribute('data-toc-override', '9');
    fakeLayout(816, growing(root));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    applyMeasuredTocPages(root);
    expect([...root.querySelectorAll('.toc-page')].map((e) => e.textContent)).toEqual(['', '', '', '9']);
    expect(warn).toHaveBeenCalled();
  });
  it('outside the print shell (a plain block segment), the cap is reported too', () => {
    document.head.innerHTML = '<style>.om-cover{break-after:page}</style>';
    document.body.innerHTML = `<div id="om-root"><div class="om-cover" data-col="0"><h1>Cover</h1></div>
      <div data-col="1"><h2 data-sec="1.0">Section 1.0</h2><table class="om-table"><thead><tr><th>Description</th></tr></thead><tbody>
        <tr data-grow><td data-split-at="0">alpha beta gamma</td></tr></tbody></table></div></div>`;
    const root = document.getElementById('om-root') as HTMLElement;
    expect(root.querySelector('.om-print-shell')).toBeNull();
    fakeLayout(720, (el) => {
      const row = el.closest('tr[data-grow]');
      return row ? [1, 2 + row.querySelectorAll('[data-om-pp-gap]').length] : null;
    });
    expect(measurePrintPages(root, '[data-sec]', PAGE).settled).toBe(false);
  });
  it('a split row that settles is reliable', () => {
    const root = printDom();
    fakeLayout();
    expect(measurePrintPages(root, '[data-sec]', PAGE).settled).toBe(true);
  });
});

describe('second measuring pass', () => {
  it('when filling in the numbers makes the TOC longer, the pages are measured again', () => {
    const root = printDom();
    // The TOC fills two pages once its numbers are filled in, which moves every body page by one.
    const filled = (toc: Element) => [...toc.querySelectorAll('.toc-page')].some((e) => e.textContent !== '0');
    fakeLayout(816, (el) => (el.classList.contains('om-toc') ? (filled(el) ? [0, 1] : [0]) : null));
    const toc = root.querySelector('.om-toc')!;
    const tocRect = currentImpl(toc.getBoundingClientRect);
    const realRect = () => tocRect.call(toc);
    vi.spyOn(toc, 'getBoundingClientRect').mockImplementation(() => ({ ...realRect(), height: filled(toc) ? 1100 : 400 }) as DOMRect);
    applyMeasuredTocPages(root);
    expect([...root.querySelectorAll('.toc-page')].map((e) => e.textContent)).toEqual(['4', '5', '7', '7']);
  });
});

describe('forced breaks inside a measured block', () => {
  it('break-before / break-after: page inside a segment become column breaks in the copy', () => {
    const root = printDom();
    document.head.insertAdjacentHTML('beforeend', '<style>tr.om-end{break-after:page}</style>');
    root.querySelector('tr.om-major-break')!.setAttribute('style', 'color: rgb(9, 9, 9)');
    root.querySelector('tr.om-major-break')!.insertAdjacentHTML('beforebegin', '<tr class="om-end" data-col="1" style="color: rgb(8, 8, 8)"><td>end</td></tr>');
    fakeLayout();
    const set: string[] = [];
    const real = currentImpl(CSSStyleDeclaration.prototype.setProperty);
    vi.spyOn(CSSStyleDeclaration.prototype, 'setProperty').mockImplementation(function (this: CSSStyleDeclaration, ...a: [string, string | null, string?]) {
      real.apply(this, a);
      if (a[1] === 'column' && /rgb\((9, 9, 9|8, 8, 8)\)/.test(this.cssText)) set.push(`${this.color} ${a[0]}`);
    });
    measurePrintPages(root, '[data-sec]', PAGE);
    expect([...new Set(set)].sort()).toEqual(['rgb(8, 8, 8) break-after', 'rgb(9, 9, 9) break-before']);
  });
});

// Rects at a given top inside a column (fakeLayout puts every box at top 0).
const rectAt = (col: number, top: number, height: number) =>
  ({ left: col * 1120, top, right: col * 1120 + 10, bottom: top + height, width: 10, height, x: col * 1120, y: top, toJSON: () => ({}) }) as DOMRect;
const rectList = (l: DOMRect[]) => Object.assign(l, { item: (i: number) => l[i] }) as unknown as DOMRectList;

// Wrap fakeLayout's getClientRects with per-element rects.
function overrideRects(pick: (el: Element) => DOMRect[] | null) {
  const spy = vi.spyOn(Element.prototype, 'getClientRects');
  const base = spy.getMockImplementation()!;
  spy.mockImplementation(function (this: Element) {
    const l = pick(this);
    return l ? rectList(l) : base.call(this);
  });
}

function insertedGaps(): HTMLElement[] {
  const out: HTMLElement[] = [];
  const real = currentImpl(Node.prototype.insertBefore);
  vi.spyOn(Node.prototype, 'insertBefore').mockImplementation(function <T extends Node>(this: Node, n: T, ref: Node | null): T {
    if (n instanceof HTMLElement && n.hasAttribute('data-om-pp-gap')) out.push(n);
    return real.call(this, n, ref) as T;
  });
  return out;
}

describe('split table row under a header that is itself split', () => {
  it('the gap is the header height (its fragments added), not the box spanning both columns', () => {
    const root = printDom();
    root.querySelector('tbody')!.insertAdjacentHTML(
      'beforeend',
      `<tr data-col="4"><td><table class="om-table"><thead data-col="4,5"><tr><th>Description</th></tr></thead><tbody>
        <tr data-col="5,6"><td data-split-at="6">alpha beta gamma</td></tr>
        </tbody></table></td></tr>`
    );
    fakeLayout();
    // Two header fragments of 20px and 34px; their union reads as one 1185px box.
    overrideRects((el) => (el.tagName === 'THEAD' ? [rectAt(4, 920, 20), rectAt(5, 0, 34)] : null));
    vi.spyOn(HTMLTableSectionElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return this.tagName === 'THEAD' ? rectAt(4, 0, 1185) : rectAt(0, 0, 10);
    });
    const gaps = insertedGaps();
    measurePrintPages(root, '[data-sec]', PAGE);
    expect(gaps.map((g) => g.style.height)).toEqual(['54px']);
  });
});

describe('gap that starts at the foot of the page before', () => {
  const splitRow = () => {
    const root = printDom();
    root.querySelector('tbody')!.insertAdjacentHTML(
      'beforeend',
      `<tr data-col="4"><td><table class="om-table"><thead><tr><th>Description</th></tr></thead><tbody>
        <tr data-col="4,5"><td data-split-at="6">alpha beta gamma</td></tr>
        </tbody></table></td></tr>`
    );
    return root;
  };
  it('grows by the space left at that foot, so the continuation starts one header height down the next page', () => {
    const root = splitRow();
    fakeLayout();
    // The gap lands 880px down page 4 (column 4) of a 896.4px body page: 16.4px are left there.
    overrideRects((el) => (el.hasAttribute('data-om-pp-gap') ? [rectAt(4, 880, 16.4), rectAt(5, 0, 37.6)] : null));
    const gaps = insertedGaps();
    measurePrintPages(root, '[data-sec]', PAGE);
    expect(gaps).toHaveLength(1);
    expect(parseFloat(gaps[0].style.height)).toBeCloseTo(54 + 16.4, 6);
  });
  it('a gap that already starts at the top of the next page keeps the header height', () => {
    const root = splitRow();
    fakeLayout();
    overrideRects((el) => (el.hasAttribute('data-om-pp-gap') ? [rectAt(5, 0, 54)] : null));
    const gaps = insertedGaps();
    measurePrintPages(root, '[data-sec]', PAGE);
    expect(gaps.map((g) => g.style.height)).toEqual(['54px']);
  });
});

describe('bottom margin at the foot of a page', () => {
  // A shell row ending in a block with a bottom margin, laid out so that only `tail` px of that
  // margin reach the top of the next column. `split`: the block (and the table in it) runs over two
  // columns, or sits whole in the column above the foot.
  const TABLE = '<table class="om-table"><thead><tr><th>Head</th></tr></thead><tbody><tr><td>a</td></tr></tbody></table>';
  const measure = (margin: number, tail: number, { top = 0, split = true, inner = TABLE } = {}) => {
    const root = printDom();
    root.querySelector('tbody')!.insertAdjacentHTML(
      'beforeend',
      `<tr id="foot" data-col="4,5"><td><div class="om-table-block" style="margin-bottom: ${margin}px">${inner}</div></td></tr>
       <tr data-col="5"><td><h3 data-sec="2.2">Section 2.2</h3></td></tr>`
    );
    fakeLayout();
    overrideRects((el) => {
      if (el.id === 'foot') return [rectAt(4, 600, 296.4 - tail), rectAt(5, top, tail)];
      if (el.classList.contains('om-table-block') || el.parentElement?.classList.contains('om-table-block')) {
        return split ? [rectAt(3, 500, 396.4), rectAt(4, 0, 896.4 - tail)] : [rectAt(4, 600, 296.4 - tail)];
      }
      return null;
    });
    const set: string[] = [];
    const real = currentImpl(CSSStyleDeclaration.prototype.setProperty);
    vi.spyOn(CSSStyleDeclaration.prototype, 'setProperty').mockImplementation(function (this: CSSStyleDeclaration, ...a: [string, string | null, string?]) {
      real.apply(this, a);
      if (a[0] === 'margin-bottom' && a[2] === 'important') set.push(`${a[1]} ${a[2]}`);
    });
    measurePrintPages(root, '[data-sec]', PAGE);
    return set;
  };
  it('of a table split across pages under its repeated header is dropped when it is all that runs onto the next page', () => {
    // Chrome print, Table 5-3 / 5.11's table: truncated with 0.7-17.2px of it past the foot (7.42px
    // and 2.50px in the WET books). The block's margin and the table's (collapsed into it) go.
    expect(measure(18, 7.42)).toEqual(['0 important', '0 important']);
    expect(measure(18, 2.5)).toEqual(['0 important', '0 important']);
  });
  it('of a table that sits whole on the page is kept, as Chrome keeps it', () => {
    // Chrome print, Table 2-12: 16.8px of its 18px margin past the foot, carried onto the next page
    // (kept for 0.4-17.4px past the foot), also in a shell row that began on an earlier page.
    expect(measure(18, 16.8, { split: false })).toEqual([]);
    expect(measure(18, 0.4, { split: false })).toEqual([]);
  });
  it('of a split plain block, or a split table without a header, is kept: Chrome carries the rest of it', () => {
    expect(measure(18, 7.42, { inner: '<p style="margin-bottom: 0px">Text</p>' })).toEqual([]);
    expect(measure(18, 7.42, { inner: '<div><p>Nested</p></div>' })).toEqual([]);
    expect(measure(18, 7.42, { inner: '<table class="om-table"><tbody><tr><td>a</td></tr></tbody></table>' })).toEqual([]);
  });
  it('is kept when the table header does not repeat (not a table-header-group)', () => {
    const inner = '<table class="om-table"><thead style="display: table-row-group"><tr><th>Head</th></tr></thead><tbody><tr><td>a</td></tr></tbody></table>';
    expect(measure(18, 7.42, { inner })).toEqual([]);
  });
  it('counts the columns of the table, not of the block around it', () => {
    // The block's title ends page 4 and the table starts whole on page 5: the block is split, the
    // table is not, and Chrome keeps the margin.
    const root = printDom();
    root.querySelector('tbody')!.insertAdjacentHTML(
      'beforeend',
      `<tr id="foot" data-col="4,5"><td><div class="om-table-block" style="margin-bottom: 18px"><p class="om-table-title">Table 5-3</p>${TABLE}</div></td></tr>
       <tr data-col="5"><td><h3 data-sec="2.2">Section 2.2</h3></td></tr>`
    );
    fakeLayout();
    overrideRects((el) => {
      if (el.id === 'foot') return [rectAt(4, 600, 289), rectAt(5, 0, 7.42)];
      if (el.classList.contains('om-table-block')) return [rectAt(3, 880, 16.4), rectAt(4, 0, 889)];
      if (el.tagName === 'TABLE' && el.parentElement?.classList.contains('om-table-block')) return [rectAt(4, 0, 889)];
      return null;
    });
    const set: string[] = [];
    const real = currentImpl(CSSStyleDeclaration.prototype.setProperty);
    vi.spyOn(CSSStyleDeclaration.prototype, 'setProperty').mockImplementation(function (this: CSSStyleDeclaration, ...a: [string, string | null, string?]) {
      real.apply(this, a);
      if (a[0] === 'margin-bottom' && a[2] === 'important') set.push(`${a[1]} ${a[2]}`);
    });
    measurePrintPages(root, '[data-sec]', PAGE);
    expect(set).toEqual([]);
  });
  it('is kept when content runs onto the next page too, or when the row does not reach a column top', () => {
    expect(measure(6, 10)).toEqual([]);
    expect(measure(18, 7.42, { top: 30 })).toEqual([]);
  });
  it('is dropped before the next shell row is checked for repeated headers', () => {
    // With the margin carried, the next row's table runs onto column 6 and repeats its header
    // there; with the margin dropped (as Chrome prints) it fits in column 5. Headers must follow
    // the truncation of every row before them.
    const root = printDom();
    root.querySelector('tbody')!.insertAdjacentHTML(
      'beforeend',
      `<tr id="foot" data-col="4,5"><td><div class="om-table-block" style="margin-bottom: 18px">${TABLE}</div></td></tr>
       <tr data-col="5"><td><table class="om-table"><thead><tr><th>Description</th></tr></thead><tbody>
        <tr><td>a</td></tr><tr id="last"><td>b</td></tr></tbody></table></td></tr>`
    );
    let dropped = false;
    fakeLayout(720, (el) => (el.id === 'last' && !dropped ? [6] : null));
    overrideRects((el) => {
      if (el.id === 'foot') return [rectAt(4, 600, 289), rectAt(5, 0, 7.42)];
      if (el.classList.contains('om-table-block') || el.parentElement?.classList.contains('om-table-block')) return [rectAt(3, 500, 396.4), rectAt(4, 0, 889)];
      return null;
    });
    const real = currentImpl(CSSStyleDeclaration.prototype.setProperty);
    vi.spyOn(CSSStyleDeclaration.prototype, 'setProperty').mockImplementation(function (this: CSSStyleDeclaration, ...a: [string, string | null, string?]) {
      real.apply(this, a);
      if (a[0] === 'margin-bottom' && a[1] === '0') dropped = true;
    });
    const heads: HTMLElement[] = [];
    const ins = Node.prototype.insertBefore;
    vi.spyOn(Node.prototype, 'insertBefore').mockImplementation(function <T extends Node>(this: Node, n: T, ref: Node | null): T {
      if (n instanceof HTMLElement && n.hasAttribute('data-om-pp-head') && (this as Element).querySelector('#last')) heads.push(n);
      return ins.call(this, n, ref) as T;
    });
    measurePrintPages(root, '[data-sec]', PAGE);
    expect(dropped).toBe(true);
    expect(heads).toEqual([]);
  });
});

describe('repeated header of a collapsed 1px grid', () => {
  // Empirical fit, Chrome print, Table 6-2 "Compaction": a header repeated on a new page over a
  // body row with a 1px top border, in a collapsed table with no border on the thead itself,
  // prints 0.5px taller than its clone. Anything else adds nothing.
  const clonePadding = ({ body = '1px solid black', head = '1px solid black', collapse = 'collapse', thead = '', second = '' } = {}) => {
    const root = printDom();
    root.querySelector('tbody')!.insertAdjacentHTML(
      'beforeend',
      `<tr data-col="4"><td><table class="om-table" style="border-collapse: ${collapse}"><thead style="${thead}"><tr><th style="border-top: ${head}; padding-top: 4px">Description</th>${second ? `<th style="border-top: ${second}; padding-top: 4px">Unit</th>` : ''}</tr></thead><tbody>
        <tr><td style="border-top: ${body}">a</td>${second ? `<td style="border-top: ${body}">u</td>` : ''}</tr><tr data-col="5"><td style="border-top: ${body}">c</td>${second ? `<td style="border-top: ${body}">v</td>` : ''}</tr></tbody></table></td></tr>`
    );
    fakeLayout();
    const inserted: HTMLElement[] = [];
    const real = currentImpl(Node.prototype.insertBefore);
    vi.spyOn(Node.prototype, 'insertBefore').mockImplementation(function <T extends Node>(this: Node, n: T, ref: Node | null): T {
      if (n instanceof HTMLElement && n.hasAttribute('data-om-pp-head')) inserted.push(n);
      return real.call(this, n, ref) as T;
    });
    measurePrintPages(root, '[data-sec]', PAGE);
    return inserted.flatMap((r) => Array.from((r as HTMLTableRowElement).cells).map((c) => c.style.getPropertyValue('padding-top')));
  };
  it('adds a fixed 0.5px over a 1px body-row top border', () => {
    // 4px of padding plus exactly 0.5px.
    expect(clonePadding()).toEqual(['4.5px']);
  });
  it('adds nothing with separate borders, other body or header cell borders, or a border on the thead', () => {
    // Chrome print with a 1px body border: a 2px header cell border measures 0 against the clone,
    // no header cell border -0.5px; neither is the fitted case, so the clone keeps its 4px.
    expect(clonePadding({ head: '2px solid black' })).toEqual(['4px']);
    expect(clonePadding({ head: 'none' })).toEqual(['4px']);
    // Every header cell, not just one: a second cell with a 2px top border leaves both as they are.
    expect(clonePadding({ second: '2px solid black' })).toEqual(['4px', '4px']);
    expect(clonePadding({ collapse: 'separate' })).toEqual(['4px']);
    expect(clonePadding({ body: 'none' })).toEqual(['4px']);
    expect(clonePadding({ body: '2px solid black' })).toEqual(['4px']);
    expect(clonePadding({ thead: 'border: 2px solid black' })).toEqual(['4px']);
  });
});

describe('header copy over a borderless row (checklist table)', () => {
  // Measured in Chrome: the header copy, a body row in the copy, shares a collapsed border with the
  // row above it. Over a borderless checklist row its 1px top border makes that row 0.5px taller
  // (15.19px -> 15.69px) and the copy loses that half without it (20.94px -> 20.44px); over a ruled
  // grid row neither height changes. In print the header is on the next page and the row keeps its
  // height, so the copy's top border goes and its own height is kept with padding.
  const copyCells = (lost: number) => {
    const root = printDom();
    root.querySelector('tbody')!.insertAdjacentHTML(
      'beforeend',
      `<tr data-col="4"><td><table class="om-table om-tbl-checklist" style="border-collapse: collapse"><thead><tr><th style="border-top: 1px solid black; padding-top: 2px">Task</th><th style="border-top: 1px solid black; padding-top: 2px">Frequency</th></tr></thead><tbody>
        <tr class="om-tbl-group"><td colspan="2" style="border-top: 1px solid black"></td></tr><tr><td style="border: 0">a</td><td style="border: 0">Daily</td></tr>
        <tr data-col="5"><td style="border: 0">c</td><td style="border: 0">Weekly</td></tr><tr class="om-tbl-group" data-col="5"><td colspan="2" style="border-top: 1px solid black"></td></tr></tbody></table></td></tr>`
    );
    fakeLayout();
    const base = vi.mocked(Element.prototype.getBoundingClientRect).getMockImplementation()!;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (!this.hasAttribute('data-om-pp-head')) return base.call(this);
      const ruled = Array.from((this as HTMLTableRowElement).cells).some((c) => c.style.getPropertyValue('border-top-width') !== '0px');
      return { ...rect(0, ruled ? 20.94 : 20.94 - lost), toJSON: () => ({}) } as DOMRect;
    });
    const inserted: HTMLElement[] = [];
    const real = currentImpl(Node.prototype.insertBefore);
    vi.spyOn(Node.prototype, 'insertBefore').mockImplementation(function <T extends Node>(this: Node, n: T, ref: Node | null): T {
      if (n instanceof HTMLElement && n.hasAttribute('data-om-pp-head')) inserted.push(n);
      return real.call(this, n, ref) as T;
    });
    measurePrintPages(root, '[data-sec]', PAGE);
    return inserted.flatMap((r) => Array.from((r as HTMLTableRowElement).cells).map((c) => [c.style.getPropertyValue('border-top-width'), c.style.getPropertyValue('padding-top')].join(' ')));
  };
  it('takes the copy\'s top border off and keeps its height with padding', () => {
    expect(copyCells(0.5)).toEqual(['0px 2.5px', '0px 2.5px']);
  });
  it('adds no padding where taking the border off does not change the copy (a ruled row above)', () => {
    expect(copyCells(0)).toEqual(['0px 2px', '0px 2px']);
  });
});
