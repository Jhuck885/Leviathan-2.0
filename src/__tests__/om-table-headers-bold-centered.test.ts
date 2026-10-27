// @vitest-environment jsdom
// Every table header cell (column headers, header/banner rows, title rows) is bold and centered, in the
// editor, in print and in the text PDF, whatever header alignment or weight a book stored. Header cells
// carry no controls of their own.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { PDFDocument, PDFName, PDFRawStream, PDFRef, decodePDFRawStream } from 'pdf-lib';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import type { MediaMap, SectionMedia, SectionTable } from '@/lib/om-media';
import { buildPrintCss } from '@/lib/om-pdf-export';
import { brandTableBlue } from '@/lib/brand-logos';
import { writeOmPdfBytes } from '@/lib/om-pdf-write';
import { SectionMediaControls } from '@/components/SectionMediaControls';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Opts = Parameters<typeof buildOmDocumentHtml>[0];
const ctx = {
  documentNumber: 'UNNUMBERED-hdrboldhdrboldhdrbo',
  projectType: 'TRT',
  projectNumber: '9999997',
  client: 'E2E 9999997 HDRB',
  description: '',
  docType: 'OMM',
  docTypeName: 'O&M Manual',
  revision: '0',
  revisionLabel: 'REV0',
  wetTemplateId: 'blank',
  blankDocument: true,
} as Opts['ctx'];

const long = Array.from({ length: 60 }, (_, i) => [`Step ${i + 1}`, `Record reading ${i + 1}.`, '']);

/** Stored header formatting the editor no longer offers: left/right header and title alignment, a bold marker. */
const TABLES: Record<string, SectionTable> = {
  merged: {
    id: 'tm', variant: 'grid', title: 'Merged', headers: ['Tag', '{b}Description{/b}', 'Notes'],
    rows: [['Pump skid', '', ''], ['P-101', 'Feed', 'Shared'], ['P-102', 'Spare', ''], ['Section B', '', ''], ['V-1', 'Valve', 'x']],
    rowKinds: ['header', 'data', 'data', 'title', 'data'], bannerAbove: true, titleAlign: 'left',
    merges: [{ row: 1, col: 2, rows: 2 }],
    cellAlign: [['right', 'right', 'right'], ['left', 'center', 'left'], [], ['left', 'left', 'left'], ['right', 'left', 'right']],
  } as SectionTable,
  checklist: {
    id: 'tc', variant: 'grid', title: '', tableStyle: 'checklist', titleAlign: 'left', headers: ['Item', 'Done'],
    rows: [['Group one', ''], ['Check A', '[ ]']], rowKinds: ['title', 'data'],
  } as SectionTable,
  info: {
    id: 'ti', variant: 'info', title: 'Info', headers: ['Field', 'Value'], titleAlign: 'left',
    rows: [['Equipment', ''], ['Model', 'X-100'], ['Notes', ''], ['Serial', '1']], rowKinds: ['header', 'data', 'title', 'data'],
    cellAlign: [['left', 'left'], [], ['right', 'right'], []],
  } as SectionTable,
  landscape: {
    id: 'tl', variant: 'grid', title: 'Wide', headers: ['A', 'B', 'C', 'D', 'E', 'F'], titleAlign: 'left',
    rows: [['Wide banner', '', '', '', '', ''], ['1', '2', '3', '4', '5', '6'], ['Wide title', '', '', '', '', '']], rowKinds: ['header', 'data', 'title'],
  } as SectionTable,
  long: {
    id: 'tlong', variant: 'grid', title: 'Long', headers: ['Step', 'Action', 'Result'],
    rows: [['Long banner', '', ''], ...long], rowKinds: ['header', ...long.map(() => 'data' as const)], bannerAbove: true,
  } as SectionTable,
};

function manual(): string {
  const tpl = getOmTemplate('TRT', { wetTemplateId: 'blank', blankDocument: true, documentNumber: ctx.documentNumber, docType: 'OMM' });
  const media = (t: SectionTable): SectionMedia => ({ images: [], tables: [t], alerts: [] });
  const ids = Object.keys(TABLES);
  const mediaMap: MediaMap = Object.fromEntries(ids.map((k) => [`c_${k}`, media(TABLES[k])]));
  return buildOmDocumentHtml({
    ctx,
    cover: emptyCover(),
    revisionRows: defaultRevisionRows(ctx),
    fields: {},
    fixed: tpl.fixed,
    customSections: {
      1: ids.map((k, i) => ({ id: `c_${k}`, sectionNum: `1.${i + 1}`, title: k, content: '', level: 2, ...(i ? { insertAfter: `1.${i}` } : {}) })),
    } as Opts['customSections'],
    mediaMap,
    sectionOverrides: { ...emptySectionOverrides(), landscape: ['c_landscape'] },
  });
}

/** The print window's document: print CSS plus the book. */
function printDoc(): Document {
  const css = buildPrintCss(brandTableBlue('TRT'), 'TRT');
  const doc = document.implementation.createHTMLDocument('p');
  doc.head.innerHTML = `<style>${css}</style>`;
  doc.body.innerHTML = `<div id="om-root">${manual()}</div>`;
  return doc;
}

/** Header cells of one table: every th, and every title-row cell (the one cell spanning its row). */
function headerCells(table: Element): HTMLElement[] {
  const titles = [...table.querySelectorAll('tr')].filter((tr) => tr.children.length === 1 && (tr.children[0] as HTMLTableCellElement).colSpan > 1).map((tr) => tr.children[0]);
  return [...new Set([...table.querySelectorAll('th'), ...titles])] as HTMLElement[];
}
const tableOf = (doc: Document, id: string) => doc.querySelector(`[data-sec="c_${id}"]`)?.closest('.om-page, [data-sec]')?.querySelector('table.om-grid') ||
  [...doc.querySelectorAll('table.om-grid')].find((t) => t.textContent?.includes(({ merged: 'Pump skid', checklist: 'Group one', info: 'Equipment', landscape: 'Wide banner', long: 'Long banner' } as Record<string, string>)[id]));

describe('print HTML: header cells are bold and centered', () => {
  it.each(Object.keys(TABLES))('%s table', (id) => {
    const doc = printDoc();
    const t = tableOf(doc, id)!;
    expect(t, id).toBeTruthy();
    const cells = headerCells(t);
    expect(cells.length).toBeGreaterThan(0);
    cells.forEach((c) => {
      expect(c.style.fontWeight, c.textContent || '').toBe('700');
      expect(c.style.textAlign, c.textContent || '').toBe('center');
    });
  });

  it('stored left/right header and title alignment still print centered; body cells keep theirs', () => {
    const t = tableOf(printDoc(), 'merged')!;
    const banner = t.querySelector('th.om-proc-banner') as HTMLElement;
    expect(banner.textContent).toBe('Pump skid');
    expect(banner.style.textAlign).toBe('center');
    const title = t.querySelector('td.om-tbl-title') as HTMLElement;
    expect(title.textContent).toBe('Section B');
    expect(title.style.textAlign).toBe('center');
    const body = [...t.querySelectorAll('tbody td:not(.om-tbl-title)')] as HTMLElement[];
    expect(body.find((c) => c.textContent === 'V-1')!.style.textAlign).toBe('right');
    expect(body.find((c) => c.textContent === 'Feed')!.style.textAlign).toBe('center');
    expect(body.every((c) => c.style.fontWeight === '400')).toBe(true);
  });

  it('merged body cells are untouched; the header row above them is bold and centered', () => {
    const t = tableOf(printDoc(), 'merged')!;
    expect((t.querySelector('td.om-merged') as HTMLElement).getAttribute('rowspan')).toBe('2');
    headerCells(t).forEach((c) => expect([c.style.fontWeight, c.style.textAlign]).toEqual(['700', 'center']));
  });

  it('a long table repeats its header rows on each page: they sit in thead, which repeats', () => {
    const doc = printDoc();
    const t = tableOf(doc, 'long')!;
    const thead = t.querySelector('thead')!;
    expect([...thead.querySelectorAll('th')].map((c) => c.textContent)).toEqual(['Long banner', 'Step', 'Action', 'Result']);
    [...thead.querySelectorAll('th')].forEach((c) => expect([(c as HTMLElement).style.fontWeight, (c as HTMLElement).style.textAlign]).toEqual(['700', 'center']));
    expect(doc.querySelector('style')!.textContent).toMatch(/table:not\(\.om-print-shell\):not\(\.om-cover-frame\) thead \{ display: table-header-group !important; \}/);
  });

  it('the landscape section table is bold and centered too', () => {
    const doc = printDoc();
    const t = tableOf(doc, 'landscape')!;
    expect(t.closest('[data-om-orient="landscape"], .om-landscape')).toBeTruthy();
    headerCells(t).forEach((c) => expect([c.style.fontWeight, c.style.textAlign]).toEqual(['700', 'center']));
  });
});

describe('print CSS: the print resets keep header cells bold and centered', () => {
  const css = buildPrintCss(brandTableBlue('TRT'), 'TRT');
  const rules = (sel: RegExp) => css.split('}').filter((r) => sel.test(r.split('{')[0]));
  it('no th rule sets a weight under 700', () => {
    const th = rules(/\bth\b/);
    expect(th.length).toBeGreaterThan(0);
    expect(th.filter((r) => /font-weight:\s*[1-6]00/.test(r))).toEqual([]);
    expect(th.some((r) => /font-weight:\s*700 !important/.test(r) && /text-align:\s*center !important/.test(r))).toBe(true);
  });
  it('title-row cells and anything inside a header cell are forced bold; title cells centered', () => {
    expect(rules(/td\.om-tbl-title(?!\s*\*)/).join()).toMatch(/font-weight: 700 !important; text-align: center !important/);
    expect(rules(/th \*/).join()).toMatch(/font-weight: 700 !important/);
  });
  it('computed under the print CSS: every header cell is 700 and centered', () => {
    const doc = printDoc();
    const win = doc.defaultView || window;
    const cells = [...doc.querySelectorAll('table.om-grid')].flatMap(headerCells);
    expect(cells.length).toBeGreaterThan(10);
    cells.forEach((c) => {
      const cs = win.getComputedStyle(c);
      expect([cs.fontWeight, cs.textAlign], c.textContent || '').toEqual(['700', 'center']);
    });
  });
});

/** Each text op on each page: font resource name, x, and the string drawn. */
async function textOps(bytes: Uint8Array) {
  const pdf = await PDFDocument.load(bytes);
  const out: { font: string; x: number; text: string }[] = [];
  pdf.getPages().forEach((page) => {
    const contents = page.node.get(PDFName.of('Contents'));
    const refs = contents instanceof PDFRef ? [contents] : (pdf.context.lookup(contents) as unknown as { asArray(): PDFRef[] }).asArray();
    refs.forEach((r) => {
      const ops = Buffer.from(decodePDFRawStream(pdf.context.lookup(r) as PDFRawStream).decode()).toString('latin1');
      let font = '';
      for (const m of ops.matchAll(/\/([A-Za-z-]+?)-\d+ [\d.]+ Tf|1 0 0 1 ([\d.]+) [\d.]+ Tm\n<([0-9A-Fa-f]*)> Tj/g)) {
        if (m[1]) font = m[1];
        else out.push({ font, x: Number(m[2]), text: Buffer.from(m[3], 'hex').toString('latin1') });
      }
    });
  });
  return out;
}

describe('text PDF: header and title rows are drawn bold and centred', () => {
  it('column headers, banner rows and title rows in Helvetica-Bold off the margin; data rows stay regular at the margin', async () => {
    const ops = await textOps(await writeOmPdfBytes(manual(), 'T', { loadSymbolFont: () => Promise.resolve(null) }));
    const find = (s: string) => ops.find((o) => o.text.startsWith(s))!;
    for (const head of ['Pump skid', 'Tag | Description | Notes', 'Section B', 'Item | Done', 'Group one', 'Equipment', 'Notes', 'Wide banner', 'A | B | C', 'Wide title', 'Long banner', 'Step | Action | Result']) {
      const o = find(head);
      expect(o, head).toBeTruthy();
      expect(o.font, head).toBe('Helvetica-Bold');
      expect(o.x, head).toBeGreaterThan(54);
    }
    for (const data of ['P-101', 'Check A', 'Model', 'Step 1 |']) {
      const o = find(data);
      expect(o.font, data).toBe('Helvetica');
      expect(o.x, data).toBe(54);
    }
  });
});

describe('editor: header cells are bold and centered and have no controls', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });
  const mount = async (t: SectionTable, onChange: (m: SectionMedia) => void = () => {}) =>
    act(async () => root.render(createElement(SectionMediaControls, { media: { images: [], tables: [t], alerts: [] }, onChange })));
  const openMenu = async (btn: Element) => {
    await act(async () => (btn as HTMLButtonElement).click());
    const items = [...document.querySelectorAll('[role="menuitem"],[role="menuitemcheckbox"]')].map((b) => b.textContent?.trim() || '');
    await act(async () => (btn as HTMLButtonElement).click());
    return items;
  };

  it.each(['merged', 'checklist', 'info', 'landscape', 'long'])('%s: header and title inputs are bold and centered whatever was stored', async (id) => {
    await mount(TABLES[id]);
    const table = host.querySelector('table')!;
    const heads = [...table.querySelectorAll('thead input, tbody td[colspan] > input')] as HTMLInputElement[];
    expect(heads.length).toBeGreaterThan(0);
    heads.forEach((i) => {
      expect(i.className, i.value).toContain('font-bold');
      expect(i.className, i.value).toContain('text-center');
      expect(i.className, i.value).not.toMatch(/text-left|text-right|font-semibold/);
    });
  });

  it('column header cells hold only their text: no menu, arrow or button', async () => {
    for (const id of ['merged', 'checklist', 'landscape', 'long']) {
      await mount(TABLES[id]);
      const ths = [...host.querySelectorAll('table thead tr:last-child th')].slice(0, TABLES[id].headers.length);
      expect(ths).toHaveLength(TABLES[id].headers.length);
      ths.forEach((th) => {
        expect(th.querySelectorAll('button, [aria-haspopup], select').length, id).toBe(0);
        expect(th.querySelectorAll('input').length).toBe(1);
      });
      expect(host.querySelectorAll('table thead [data-col-menu]').length).toBe(0);
    }
  });

  it('no header format items anywhere: no Bold on header or title rows, no title alignment option', async () => {
    await mount(TABLES.merged);
    const rowMenus = [...host.querySelectorAll('table [data-row-menu]')];
    const headerMenus = rowMenus.filter((b) => b.closest('tr')!.querySelector('td[colspan] > input'));
    expect(headerMenus.length).toBe(2);
    for (const b of headerMenus) {
      const items = await openMenu(b);
      expect(items).toEqual(expect.arrayContaining(['Move up', 'Move down']));
      expect(items.filter((l) => /bold|align|italic|underline|colou?r/i.test(l))).toEqual([]);
    }
    const tableItems = await openMenu(host.querySelector('button[aria-label="Table options"]')!);
    expect(tableItems.filter((l) => /title rows|left-aligned/i.test(l))).toEqual([]);
  });

  it('column body alignment moved beside the column width: it aligns body cells only, header cells stay centered', async () => {
    const seen: SectionMedia[] = [];
    await mount(TABLES.merged, (m) => seen.push(m));
    const menu = host.querySelector('[data-col-menu="tm:0"]')!;
    expect(menu.closest('table')).toBeNull();
    expect(menu.getAttribute('aria-label')).toBe('Options for column Tag');
    expect(menu.getAttribute('title')).toBe('Options for column Tag');
    await act(async () => (menu as HTMLButtonElement).click());
    const items = [...document.querySelectorAll('[role="menuitem"],[role="menuitemcheckbox"]')];
    expect(items.map((b) => b.textContent?.trim())).toEqual(['Align column left', 'Align column center', 'Align column right', 'Remove column']);
    await act(async () => (items.find((b) => b.textContent?.includes('Align column center')) as HTMLButtonElement).click());
    const t = seen[0].tables[0];
    expect(t.headers).toEqual(TABLES.merged.headers);
    expect(t.cellAlign?.[4]?.[0]).toBe('center');
    // Re-rendered with that change, every header still renders bold and centered.
    await mount(t);
    const doc = printDoc();
    headerCells(tableOf(doc, 'merged')!).forEach((c) => expect([c.style.fontWeight, c.style.textAlign]).toEqual(['700', 'center']));
  });

  it('aria-label and tooltip carry the header text without style markers, or the column number when blank', async () => {
    await mount({ ...TABLES.merged, id: 'tn', headers: ['Tag', '{b}Description{/b}', '  '] });
    const names = [0, 1, 2].map((i) => {
      const b = host.querySelector(`[data-col-menu="tn:${i}"]`)!;
      expect(b.getAttribute('title')).toBe(b.getAttribute('aria-label'));
      return b.getAttribute('aria-label');
    });
    expect(names).toEqual(['Options for column Tag', 'Options for column Description', 'Options for column 3']);
  });

  it('info tables (no column header row): no column menu, but alignment and column removal are still reachable', async () => {
    await mount(TABLES.info);
    expect(host.querySelectorAll('[data-col-menu]').length).toBe(0);
    // Remove column: the width slider row's Remove button, one per column.
    const removes = [...host.querySelectorAll('button')].filter((b) => b.textContent?.trim() === 'Remove');
    expect(removes.length).toBe(TABLES.info.headers.length);
    // Alignment: every body cell's own menu.
    const cellMenus = [...host.querySelectorAll('button[aria-label="Cell options"]')];
    expect(cellMenus.length).toBeGreaterThan(0);
    for (const b of cellMenus) expect((await openMenu(b)).map((l) => l.replace(/^✓/, ''))).toEqual(expect.arrayContaining(['Align left', 'Align center', 'Align right']));
  });
});
