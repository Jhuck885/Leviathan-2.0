// @vitest-environment jsdom
// Per-section Portrait/Landscape: the setting, the export HTML wrapper, the print shells and CSS,
// the orientation-aware print page measure and the text PDF page sizes.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PDFArray, PDFDocument, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import {
  emptySectionOverrides,
  isLandscape,
  isSubsectionNum,
  normalizeSectionOverrides,
  withLandscape,
  type SectionOverrides,
} from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { exportOmPdf, LANDSCAPE_PRINT_CSS, mountOmPreviewPrint, prepareOmPrintDocument, printRunPageBox } from '@/lib/om-pdf-export';
import { measurePrintPages, printPageBox, printPageBoxOf, printPageNameOf } from '@/lib/om-print-pages';
import { writeOmPdfBytes } from '@/lib/om-pdf-write';
import type { CustomSection } from '@/components/OmSectionInsert';

const ctx = { documentNumber: 'MCI-TRT-9999997-OMM-REV0', projectType: 'TRT', projectNumber: '9999997', docType: 'OMM', wetTemplateId: 'plh-goby', client: 'E2E 9999997' };
const tpl = getOmTemplate('TRT', { wetTemplateId: 'plh-goby', documentNumber: ctx.documentNumber } as never);
const fields: Record<string, string> = {};
tpl.fixed.forEach(([id]) => (fields[id] = `Body of ${id}.`));
const kid = { id: 'c9999997120', sectionNum: '5.12.1', title: 'Weekly sheet', level: 3, content: 'Kid body.' } as CustomSection;
const html = (overrides: Partial<SectionOverrides> = {}, customs: Record<number, CustomSection[]> = { 5: [kid] }) =>
  buildOmDocumentHtml({
    ctx: ctx as never,
    cover: emptyCover(),
    revisionRows: defaultRevisionRows(ctx as never),
    fields,
    fixed: tpl.fixed,
    customSections: customs,
    mediaMap: {},
    sectionOverrides: { ...emptySectionOverrides(), ...overrides },
  } as never);
const body = (h: string) => new DOMParser().parseFromString(h, 'text/html');
const secsIn = (el: Element) => [...el.querySelectorAll('[data-sec]')].map((x) => x.getAttribute('data-sec'));
const wrappers = (h: string) => [...body(h).querySelectorAll('.om-landscape')].map(secsIn);

afterEach(() => {
  delete (Range.prototype as { getClientRects?: unknown }).getClientRects;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.head.innerHTML = '';
  document.body.innerHTML = '';
});

describe('the setting', () => {
  it('normalizes to a list of section keys, left out when no section is landscape', () => {
    expect(normalizeSectionOverrides({ landscape: ['s5_12', 's5_12', 3, '', 'c1'] }).landscape).toEqual(['s5_12', 'c1']);
    expect('landscape' in normalizeSectionOverrides({ landscape: [] })).toBe(false);
    expect('landscape' in normalizeSectionOverrides({ hidden: [] })).toBe(false);
    expect(normalizeSectionOverrides({ landscape: 'x' }).landscape).toBeUndefined();
  });
  it('toggles one section on and off; a parent heading reads its canvas key', () => {
    const on = withLandscape(emptySectionOverrides(), 's5_12', true);
    expect(on.landscape).toEqual(['s5_12']);
    expect(isLandscape('s5_12', on)).toBe(true);
    expect(isLandscape('s5_13', on)).toBe(false);
    expect('landscape' in withLandscape(on, 's5_12', false)).toBe(false);
    expect(isLandscape('parent:5.10', withLandscape(on, 's5_10', true))).toBe(true);
    expect(isLandscape('parent:5.10', on)).toBe(false);
  });
});

describe('export HTML', () => {
  it('is unchanged when no section is landscape', () => {
    const plain = html();
    expect(plain).not.toContain('om-landscape');
    expect(html(normalizeSectionOverrides({ ...emptySectionOverrides(), landscape: [] }))).toBe(plain);
  });
  it('wraps a landscape section with its subsections only; the next section is outside', () => {
    const h = html({ landscape: ['s5_12'] });
    expect(wrappers(h)).toEqual([['5.12', '5.12.1']]);
    const w = body(h).querySelector('.om-landscape')!;
    expect(w.getAttribute('data-om-orient')).toBe('landscape');
    expect(w.textContent).toContain('Body of s5_12.');
    expect(w.textContent).toContain('Kid body.');
    expect(w.textContent).not.toContain('Body of s5_13.');
  });
  it('two landscape sections in a row are two wrappers (each starts its own page)', () => {
    expect(wrappers(html({ landscape: ['s5_12', 's5_13'] }))).toEqual([['5.12', '5.12.1'], ['5.13']]);
  });
  it('a landscape custom subsection, a parent heading and a major', () => {
    expect(wrappers(html({ landscape: [kid.id] }))).toEqual([['5.12.1']]);
    expect(wrappers(html({ landscape: ['s5_10'] }))).toEqual([['5.10', '5.10.1', '5.10.2', '5.10.3']]);
    const major = wrappers(html({ landscape: ['s6'] }));
    expect(major).toEqual([['6', '6.1', '6.2']]);
  });
  it('the wrapper closes inside its major section', () => {
    const doc = body(html({ landscape: ['s5_13'] }));
    const w = doc.querySelector('.om-landscape')!;
    expect(w.parentElement!.classList.contains('om-major-section')).toBe(true);
    expect(w.nextElementSibling).toBeNull();
  });
});

describe('full page inside a landscape section', () => {
  const solo = (insertAfter: string) => ({ id: 'pg9999997', page: true, insertAfter, title: 'Full page', content: 'Solo body.' }) as unknown as CustomSection;
  const soloIn = (h: string) => body(h).querySelector('.om-solo-page')!;

  it('prints portrait between two landscape parts; the section resumes landscape after it', () => {
    const h = html({ landscape: ['s5'] }, { 5: [kid, solo('5.10.2')] });
    const w = wrappers(h);
    expect(w).toHaveLength(2);
    expect(w[0][0]).toBe('5');
    expect(w[0][w[0].length - 1]).toBe('5.10.2');
    expect(w[1]).toEqual(['5.10.3', '5.11', '5.12', '5.12.1', '5.13']);
    const page = soloIn(h);
    expect(page.closest('.om-landscape')).toBeNull();
    const [first, second] = body(h).querySelectorAll('.om-landscape');
    expect(first.compareDocumentPosition(page) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(page.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it('a full page at the end of the landscape section leaves no empty landscape wrapper', () => {
    const h = html({ landscape: ['s5_12'] }, { 5: [kid, solo('5.12.1')] });
    expect(wrappers(h)).toEqual([['5.12', '5.12.1']]);
    expect([...body(h).querySelectorAll('.om-landscape')].every((x) => x.childNodes.length > 0)).toBe(true);
    expect(soloIn(h).closest('.om-landscape')).toBeNull();
  });
  it('a full page right before a landscape subsection does not change it', () => {
    expect(wrappers(html({ landscape: ['s5_12'] }, { 5: [kid, solo('5.11')] }))).toEqual([['5.12', '5.12.1']]);
  });
  it('the text PDF turns back to landscape after the full page', async () => {
    const h = html({ landscape: ['s5'] }, { 5: [kid, solo('5.10.2')] });
    const pdf = await PDFDocument.load(await writeOmPdfBytes(h, 'x', { loadSymbolFont: async () => null }));
    const runs = pdf
      .getPages()
      .map((p) => (p.getWidth() > p.getHeight() ? 'L' : 'P'))
      .filter((x, i, a) => x !== a[i - 1])
      .join('');
    // Portrait front matter and 1-4, landscape 5 to 5.10.2, the portrait full page, landscape 5.10.3-5.13, portrait 6 on.
    expect(runs).toBe('PLPLP');
  });
});

describe('landscape scope', () => {
  it('ends at the next section that is not a subsection: 5.1 does not take in 5.10', () => {
    const w = wrappers(html({ landscape: ['s5_1'] }));
    expect(w).toHaveLength(1);
    expect(w[0][0]).toBe('5.1');
    expect(w[0].every((n) => n === '5.1' || n!.startsWith('5.1.'))).toBe(true);
    expect(body(html({ landscape: ['s5_1'] })).querySelector('[data-sec="5.10"]')!.closest('.om-landscape')).toBeNull();
  });
  it('the scope test itself: subsections at any depth, never a longer sibling number (5.10 is not under 5.1)', () => {
    // Printed numbers are healed to run on (hiding 5.2-5.9 renumbers 5.10 to 5.2), so 5.10 never
    // directly follows the 5.1 group in a built book; the scope test is checked on its own here.
    expect([isSubsectionNum('5.1.2', '5.1'), isSubsectionNum('5.12.1', '5'), isSubsectionNum('5.12.1', '5.12')]).toEqual([true, true, true]);
    expect([isSubsectionNum('5.10', '5.1'), isSubsectionNum('5.10.1', '5.1'), isSubsectionNum('5.1', '5.1'), isSubsectionNum('51.1', '5')]).toEqual([false, false, false, false]);
  });
});

describe('print window', () => {
  const printDoc = async (h: string) => {
    const frame = document.createElement('iframe');
    document.body.appendChild(frame);
    const win = frame.contentWindow!;
    const w = { document: win.document, alert: () => {}, focus: () => {}, close: () => {}, print: () => {} };
    vi.stubGlobal('open', () => w);
    // No logo image: jsdom never loads it and the print window would wait for it.
    await exportOmPdf(h.replace(/<img [^>]*>/g, ''), 'x.pdf', undefined, 'TRT', undefined);
    return win.document;
  };
  const shells = (doc: Document) =>
    [...doc.querySelectorAll('#om-root > table.om-print-shell')].map((t) => [t.classList.contains('om-print-landscape') ? 'L' : 'P', secsIn(t)[0]]);

  it('without landscape: one shell table and no landscape CSS', async () => {
    const doc = await printDoc(html());
    expect(shells(doc)).toEqual([['P', '1']]);
    expect(doc.getElementById('om-landscape-print-css')).toBeNull();
    expect(doc.documentElement.outerHTML).not.toContain('landscape');
  });
  it('front matter only (no body sections): no shell, and the print styles are as before', async () => {
    const doc = await printDoc('<div class="om-cover"><div class="om-page-header"><span class="om-doc-number">N</span></div><p>Cover page text long enough to export.</p></div>');
    expect(shells(doc)).toEqual([]);
    expect(doc.getElementById('om-keep-head-style')).not.toBeNull();
    expect(doc.getElementById('om-landscape-print-css')).toBeNull();
  });
  it('landscape sections get shells of their own, with the running header; the rest goes back to portrait', async () => {
    const doc = await printDoc(html({ landscape: ['s5_12', 's5_13'] }));
    expect(shells(doc)).toEqual([['P', '1'], ['L', '5.12'], ['L', '5.13'], ['P', '6']]);
    doc.querySelectorAll('#om-root > table.om-print-shell').forEach((t) => {
      expect(t.querySelector(':scope > thead .om-print-thead-header .om-doc-number')?.textContent).toBe(ctx.documentNumber);
    });
    const L = doc.querySelectorAll('table.om-print-landscape');
    expect(secsIn(L[0])).toEqual(['5.12', '5.12.1']);
    expect(secsIn(L[1])).toEqual(['5.13']);
    // The major breaks still count across the shells: 6.0 starts a new page.
    expect(doc.querySelector('[data-sec="6"]')!.closest('tr')!.classList.contains('om-major-break')).toBe(true);
    expect(doc.getElementById('om-landscape-print-css')!.textContent).toBe(LANDSCAPE_PRINT_CSS);
  });
  it('a full page inside a landscape section: landscape shell, the full page portrait, landscape again', async () => {
    const solo = { id: 'pg9999997', page: true, insertAfter: '5.10.2', title: 'Full page', content: 'Solo body.' } as unknown as CustomSection;
    const doc = await printDoc(html({ landscape: ['s5'] }, { 5: [kid, solo] }));
    const s = shells(doc);
    expect(s.map((x) => x[0]).join('')).toBe('PLPLP');
    expect(s[1][1]).toBe('5');
    expect(s[3][1]).toBe('5.10.3');
    expect(s[4][1]).toBe('6');
    const L = doc.querySelectorAll('table.om-print-landscape');
    expect(L[1].textContent).toContain('Body of s5_13.');
    expect([...L].some((t) => t.textContent!.includes('Solo body.'))).toBe(false);
  });
  it('the landscape CSS: a named 11 x 8.5 page, a full-width root in print, a page break on each side', () => {
    expect(LANDSCAPE_PRINT_CSS).toMatch(/@page landscape \{ size: 11in 8\.5in; margin: 0\.55in 0\.5in 0\.55in 0\.5in; \}/);
    expect(LANDSCAPE_PRINT_CSS).toMatch(/\n  #om-root \{ max-width: none !important; \}\n/);
    expect(LANDSCAPE_PRINT_CSS).toMatch(/@media print \{ #om-root \{ max-width: none !important; \} \}/);
    expect(LANDSCAPE_PRINT_CSS).toMatch(/table\.om-print-shell\.om-print-landscape \{ page: landscape; page-break-before: always !important; break-before: page !important; page-break-after: always !important; break-after: page !important; \}/);
    expect(LANDSCAPE_PRINT_CSS).toMatch(/table\.om-print-shell\.om-print-landscape \+ table\.om-print-shell \{ page-break-before: always !important; break-before: page !important; \}/);
  });
});

// jsdom has no layout: element boxes come from data-col (the page column) as in om-print-pages.test.
function fakeLayout(widthOf: (el: Element) => number, extra?: (el: Element) => DOMRect[] | null) {
  const boxes: string[] = [];
  const add = document.body.appendChild.bind(document.body);
  vi.spyOn(document.body, 'appendChild').mockImplementation(<T extends Node>(n: T): T => {
    if (n instanceof HTMLElement && n.style.columnWidth) boxes.push(`${n.style.width}x${n.style.height}`);
    return add(n);
  });
  const rect = (left: number, height = 10) => ({ left, top: 0, right: left + 10, bottom: height, width: 10, height, x: left, y: 0, toJSON: () => ({}) }) as DOMRect;
  const rects = (el: Element): DOMRect[] => {
    const e = extra?.(el);
    if (e) return e;
    const c = el.closest('[data-col]');
    const box = el.closest('[aria-hidden]');
    const step = (box ? parseFloat((box as HTMLElement).style.width) : 720) + 400;
    return c ? c.getAttribute('data-col')!.split(',').map((x) => rect(Number(x) * step)) : [];
  };
  vi.spyOn(Element.prototype, 'getClientRects').mockImplementation(function (this: Element) {
    const l = rects(this);
    return Object.assign(l, { item: (i: number) => l[i] }) as unknown as DOMRectList;
  });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this.tagName === 'THEAD') return rect(0, 54);
    return rects(this)[0] || rect(0);
  });
  Object.defineProperty(Range.prototype, 'getClientRects', {
    configurable: true,
    value: function (this: Range) {
      const n = this.startContainer;
      const l = rects(n.nodeType === 3 ? n.parentElement! : (n as Element));
      return Object.assign(l, { item: (i: number) => l[i] });
    },
  });
  // Chrome reports the CSS page name; jsdom does not know `page`.
  const real = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation((el: Element, p?: string | null) => {
    const cs = real(el, p);
    const name = el.classList?.contains('om-print-landscape') ? 'landscape' : 'auto';
    return new Proxy(cs, { get: (t, k) => (k === 'getPropertyValue' ? (x: string) => (x === 'page' ? name : t.getPropertyValue(x)) : Reflect.get(t, k)) });
  });
  void widthOf;
  return boxes;
}

const PORTRAIT = { width: 720, height: 951, firstHeight: 960 };
const LAND = { width: 960, height: 711, firstHeight: 720 };

function shellDom() {
  // The print window's landscape CSS gives each landscape shell (and the shell after it) a page break.
  document.head.innerHTML = `<style>.om-cover{break-after:page}tr.om-major-break{break-before:page}${LANDSCAPE_PRINT_CSS.replace(/@page[^}]*\}/, '')}</style>`;
  document.body.innerHTML = `<div id="om-root">
    <div class="om-cover" data-col="0"><h1>Cover</h1></div>
    <table class="om-print-shell"><thead><tr><td>header</td></tr></thead><tbody>
      <tr data-col="0"><td><h2 data-sec="5">Section 5.0</h2></td></tr>
      <tr data-col="1"><td><h3 data-sec="5.11">Section 5.11</h3></td></tr></tbody></table>
    <table class="om-print-shell om-print-landscape"><thead><tr><td>header</td></tr></thead><tbody>
      <tr data-col="0"><td><h3 data-sec="5.12">Section 5.12</h3></td></tr>
      <tr data-col="2"><td><p data-sec="5.12.1">Section 5.12.1</p></td></tr></tbody></table>
    <table class="om-print-shell om-print-landscape"><thead><tr><td>header</td></tr></thead><tbody>
      <tr data-col="0,1" data-subpixel="1"><td><h3 data-sec="5.13">Section 5.13</h3></td></tr></tbody></table>
    <table class="om-print-shell"><thead><tr><td>header</td></tr></thead><tbody>
      <tr class="om-major-break" data-col="0"><td><h2 data-sec="6">Section 6.0</h2></td></tr></tbody></table></div>`;
  return document.getElementById('om-root') as HTMLElement;
}

describe('orientation-aware print page measure', () => {
  it('each landscape shell starts a new page and is measured in the landscape page box', () => {
    const root = shellDom();
    const boxes = fakeLayout(() => 720);
    const { pages, pageCount } = measurePrintPages(root, '[data-sec]', PORTRAIT, { landscape: LAND });
    const bySec = Object.fromEntries([...pages].map(([el, p]) => [el.getAttribute('data-sec'), p]));
    // cover 1; portrait body 2-3; 5.12 landscape 4-6; 5.13 landscape 7-8; 6.0 portrait 9.
    expect(bySec).toEqual({ '5': 2, '5.11': 3, '5.12': 4, '5.12.1': 6, '5.13': 7, '6': 9 });
    expect(pageCount).toBe(9);
    // Column boxes: cover (first page), portrait body, two landscape shells, portrait body; header off each body page.
    const P = `720px x${951 - 54}px`, L = `960px x${711 - 54}px`;
    expect(boxes).toEqual(['720px x960px', P, L, L, P].map((x) => x.replace(' x', 'x')));
  });
  it('a change of page name alone (no forced break) also starts a new page', () => {
    const root = shellDom();
    document.head.innerHTML = '<style>.om-cover{break-after:page}</style>';
    fakeLayout(() => 720);
    const { pages } = measurePrintPages(root, '[data-sec]', PORTRAIT, { landscape: LAND });
    const bySec = Object.fromEntries([...pages].map(([el, p]) => [el.getAttribute('data-sec'), p]));
    // 5.12 and 5.13 share one landscape run here (same name, no break): 4-6, then 5.13 from its column.
    expect(bySec).toEqual({ '5': 2, '5.11': 3, '5.12': 4, '5.12.1': 6, '5.13': 4, '6': 7 });
  });
  it('a sub-pixel or empty fragment at the top of the next page is not a page', () => {
    const root = shellDom();
    const step = 960 + 400;
    fakeLayout(() => 720, (el) =>
      el.matches('[data-subpixel], [data-subpixel] > td')
        ? [0, 1].map((c) => ({ left: c * step, top: 0, right: c * step + 10, bottom: 656, width: 960, height: 656, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect).concat([{ left: 2 * step, top: 0, right: 2 * step + 960, bottom: 0.14, width: 960, height: 0.14, x: 0, y: 0, toJSON: () => ({}) } as DOMRect])
        : null
    );
    const { pages } = measurePrintPages(root, '[data-sec]', PORTRAIT, { landscape: LAND });
    expect(pages.get(root.querySelector('[data-sec="6"]')!)).toBe(9);
  });
  it('reads the named page box from @page landscape over @page', () => {
    const rules = [
      ['', { size: 'letter', 'margin-top': '0.55in', 'margin-right': '0.5in', 'margin-bottom': '0.55in', 'margin-left': '0.5in' }],
      [':first', { 'margin-top': '0.5in', 'margin-right': '0.5in', 'margin-bottom': '0.5in', 'margin-left': '0.5in' }],
      ['landscape', { size: '11in 8.5in' }],
    ].map(([selectorText, props]) => ({ type: 6, selectorText, style: { getPropertyValue: (k: string) => (props as Record<string, string>)[k] || '' } }));
    vi.spyOn(document, 'styleSheets', 'get').mockReturnValue([{ cssRules: rules }] as unknown as StyleSheetList);
    const l = printPageBox(document, 'landscape');
    expect(l.width).toBe(960);
    expect(l.height).toBe(711);
    expect(printPageBox(document).width).toBe(720);
    expect(printPageBox(document, 'none-such').width).toBe(720);
  });
  it('page box per section: a block in a landscape shell gets the landscape box, others the default', () => {
    const root = shellDom();
    const rules = [
      ['', { size: 'letter', 'margin-top': '0.55in', 'margin-right': '0.5in', 'margin-bottom': '0.55in', 'margin-left': '0.5in' }],
      ['landscape', { size: '11in 8.5in' }],
    ].map(([selectorText, props]) => ({ type: 6, selectorText, style: { getPropertyValue: (k: string) => (props as Record<string, string>)[k] || '' } }));
    vi.spyOn(document, 'styleSheets', 'get').mockReturnValue([{ cssRules: rules }] as unknown as StyleSheetList);
    const at = (sec: string) => root.querySelector(`[data-sec="${sec}"]`)!;
    expect(printPageNameOf(at('5.12.1'))).toBe('landscape');
    expect(printPageNameOf(at('5.11'))).toBe('');
    const cache = {};
    expect(printPageBoxOf(at('5.12.1'), cache)).toMatchObject({ width: 960 });
    expect(printPageBoxOf(at('5.13'), cache).height).toBe(711);
    expect(printPageBoxOf(at('6'), cache)).toMatchObject({ width: 720 });
    expect(Object.keys(cache).sort()).toEqual(['', 'landscape']);
    expect(printRunPageBox(document, true).width).toBe(960);
    expect(printRunPageBox(document, false).width).toBe(720);
  });
  it('without named pages the segments and boxes are as before', () => {
    const root = shellDom();
    root.querySelectorAll('.om-print-landscape').forEach((t) => t.classList.remove('om-print-landscape'));
    const boxes = fakeLayout(() => 720);
    measurePrintPages(root, '[data-sec]', PORTRAIT);
    expect(boxes.every((b) => b.startsWith('720px'))).toBe(true);
    expect(boxes).toHaveLength(2);
  });
});

describe('text PDF', () => {
  const sizes = async (h: string) => {
    const pdf = await PDFDocument.load(await writeOmPdfBytes(h, 'x', { loadSymbolFont: async () => null }));
    return pdf.getPages().map((p) => (p.getWidth() > p.getHeight() ? 'L' : 'P') + `${p.getWidth()}x${p.getHeight()}`);
  };
  it('a landscape section starts a new 792 x 612 page; the section after it a new portrait page', async () => {
    const h = html({ landscape: ['s5_12', 's5_13'] });
    const s = await sizes(h);
    expect(s[0]).toBe('P612x792');
    const firstL = s.findIndex((x) => x.startsWith('L'));
    const lastL = s.length - 1 - [...s].reverse().findIndex((x) => x.startsWith('L'));
    // 5.12 and 5.13 each start a landscape page; everything after is portrait.
    expect(s.slice(firstL, lastL + 1).every((x) => x === 'L792x612')).toBe(true);
    expect(lastL - firstL + 1).toBe(2);
    expect(s.slice(lastL + 1).length).toBeGreaterThan(0);
    expect(s.slice(lastL + 1).every((x) => x === 'P612x792')).toBe(true);
    expect(s.slice(0, firstL).every((x) => x === 'P612x792')).toBe(true);
  });
  it('no landscape: every page is portrait; a landscape section at the very end leaves no blank page', async () => {
    expect((await sizes(html())).every((x) => x === 'P612x792')).toBe(true);
    const end = await sizes('<p>Intro</p><div class="om-landscape"><h3>Section 9.1 Last</h3><p>Wide table</p></div>');
    expect(end).toEqual(['P612x792', 'L792x612']);
  });
  it('a landscape section first in the document turns the empty first page instead of adding one', async () => {
    expect(await sizes('<div class="om-landscape"><p>Wide</p></div><p>After</p>')).toEqual(['L792x612', 'P612x792']);
  });
  it('text in a landscape section wraps to the landscape width', async () => {
    // Lines drawn (text-show operators) for the same paragraph on a portrait and a landscape page.
    const lines = async (h: string) => {
      const pdf = await PDFDocument.load(await writeOmPdfBytes(h, 'x', { loadSymbolFont: async () => null }));
      let n = 0;
      pdf.getPages().forEach((p) => {
        const c = p.node.Contents();
        const list = c instanceof PDFArray ? c.asArray().map((x) => pdf.context.lookup(x)) : [c];
        list.forEach((st) => {
          const text = new TextDecoder('latin1').decode(decodePDFRawStream(st as PDFRawStream).decode());
          n += (text.match(/\bTj\b/g) || []).length;
        });
      });
      return n;
    };
    const long = Array.from({ length: 400 }, (_, i) => 'word' + i).join(' ');
    const portrait = await lines(`<p>${long}</p>`);
    const landscape = await lines(`<div class="om-landscape"><p>${long}</p></div>`);
    // 504pt vs 684pt of text width.
    expect(landscape).toBeLessThan(portrait);
    expect(landscape / portrait).toBeCloseTo(504 / 684, 1);
  });
});
