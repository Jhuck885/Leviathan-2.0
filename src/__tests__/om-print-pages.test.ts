// @vitest-environment jsdom
// Real print pagination (om-print-pages): page box geometry, and the page each element prints on
// read from the column it lands in. jsdom has no layout, so element boxes are faked from a
// data-col attribute (the column, i.e. page, Chrome would put the element in); copies keep it.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cssLengthPx, measurePrintPages, pageBoxFrom } from '@/lib/om-print-pages';
import { applyMeasuredTocPages } from '@/lib/om-toc-paginate';

const PAGE = { width: 720, height: 950.4, firstHeight: 960 };
const rect = (left: number, height = 10) => ({ left, top: 0, right: left + 10, bottom: height, width: 10, height, x: left, y: 0, toJSON: () => ({}) }) as DOMRect;

// Columns are `width` wide with the 400px gap measurePrintPages puts between them.
function fakeLayout(width = 720) {
  const STEP = width + 400;
  const boxes: string[] = [];
  const add = document.body.appendChild.bind(document.body);
  vi.spyOn(document.body, 'appendChild').mockImplementation(<T extends Node>(n: T): T => {
    if (n instanceof HTMLElement && n.style.columnWidth) boxes.push(n.style.height);
    return add(n);
  });
  const colOf = (el: Element): number | null => {
    const c = el.closest('[data-col]');
    return c ? Number(c.getAttribute('data-col')) : null;
  };
  vi.spyOn(Element.prototype, 'getClientRects').mockImplementation(function (this: Element) {
    const c = colOf(this);
    const list = c == null ? [] : [rect(c * STEP)];
    return Object.assign(list, { item: (i: number) => list[i] }) as unknown as DOMRectList;
  });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this.tagName === 'THEAD') return rect(0, 54);
    const c = colOf(this);
    return rect(c == null ? 0 : c * STEP);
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
  document.head.innerHTML = '';
  document.body.innerHTML = '';
});

describe('print page box', () => {
  it('Letter with the print margins is a 7.5in x 9.9in content box (10in on the first page)', () => {
    const m = 0.55 * 96, s = 0.5 * 96;
    const box = pageBoxFrom('letter', [m, s, m, s], [s, s, s, s]);
    expect(box.width).toBe(720);
    expect(box.height).toBeCloseTo(950.4, 6);
    expect(box.firstHeight).toBe(960);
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
    const real = Node.prototype.insertBefore;
    vi.spyOn(Node.prototype, 'insertBefore').mockImplementation(function <T extends Node>(this: Node, n: T, ref: Node | null): T {
      if (n instanceof HTMLElement && n.hasAttribute('data-om-pp-head')) inserted.push(n);
      return real.call(this, n, ref) as T;
    });
    measurePrintPages(root, '[data-sec]', PAGE);
    expect(inserted.map((r) => [r.textContent, r.style.getPropertyValue('break-before'), (r.nextElementSibling as HTMLElement).textContent])).toEqual([
      ['Description', 'column', 'c'],
    ]);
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
    const real = CSSStyleDeclaration.prototype.setProperty;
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
