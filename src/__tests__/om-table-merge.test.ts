// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createHash } from 'node:crypto';
import { PDFDocument, PDFName, PDFRawStream, PDFRef, decodePDFRawStream } from 'pdf-lib';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { dropTableColumn, moveTableRow, type MediaMap, type SectionMedia, type SectionTable } from '@/lib/om-media';
import {
  canMergeDown,
  mergeDown,
  mergesForRowDelete,
  normalizedMerges,
  unmergeCell,
} from '@/lib/om-table-merge';
import { writeOmPdfBytes } from '@/lib/om-pdf-write';
import { SectionMediaControls } from '@/components/SectionMediaControls';
import { atRevisionDate } from './fixtures/revision-date';

const measured = vi.hoisted(() => ({ pageOf: null as null | ((row: Element) => number), calls: 0 }));
vi.mock('@/lib/om-print-pages', () => ({
  measurePrintPages: (root: HTMLElement, selector: string) => {
    measured.calls += 1;
    const pages = new Map<Element, number>();
    root.querySelectorAll(selector).forEach((el) => pages.set(el, measured.pageOf ? measured.pageOf(el) : 1));
    return { pageCount: 1, pages };
  },
}));
import { joinMergedCells, repeatMergedCellsAtPageBreaks } from '@/lib/om-print-merge';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// jsdom has no CSS.escape (the row menu focus after a delete uses it); the ids here need no escaping.
const g = globalThis as unknown as { CSS?: { escape?: (s: string) => string } };
if (!g.CSS?.escape) g.CSS = { ...(g.CSS || {}), escape: (s: string) => s };

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

type Opts = Parameters<typeof buildOmDocumentHtml>[0];
const ctx = {
  documentNumber: 'UNNUMBERED-aaaaaaaaaaaaaaaaaaaa',
  projectType: 'TRT',
  projectNumber: '',
  client: 'E2E 9999997',
  description: '',
  docType: 'OMM',
  docTypeName: 'O&M Manual',
  revision: '0',
  revisionLabel: 'REV0',
  wetTemplateId: 'blank',
  blankDocument: true,
} as Opts['ctx'];

function manual(table: SectionTable): string {
  const tpl = getOmTemplate('TRT', { wetTemplateId: 'blank', blankDocument: true, documentNumber: ctx.documentNumber, docType: 'OMM' });
  const mediaMap: MediaMap = { c61: { images: [], tables: [table], alerts: [] } };
  return atRevisionDate(() =>
    buildOmDocumentHtml({
      ctx,
      cover: emptyCover(),
      revisionRows: defaultRevisionRows(ctx),
      fields: {},
      fixed: tpl.fixed,
      customSections: { 1: [{ id: 'c61', sectionNum: '1.1', title: 'Troubleshooting Guide', content: '', level: 2 }] } as Opts['customSections'],
      mediaMap,
      sectionOverrides: emptySectionOverrides(),
    })
  );
}

/** The RO troubleshooting layout: the Problem cell is filled on the first row of each group only. */
const trouble = (): SectionTable =>
  ({
    id: 'tbl_t',
    variant: 'grid',
    title: 'Troubleshooting Common Faults',
    headers: ['Problem', 'Common Cause', 'Remedy'],
    colWidths: [13.5, 30, 56.5],
    rows: [
      ['{b}Not making enough water{/b}', 'Flush fill valve is open.', 'Wait for the high limit sensor.'],
      ['', 'Water temperature is lower than normal.', 'Control the water temperature.'],
      ['', 'Low supply water pressure.', 'Check the 5-micron pre-filter.'],
      ['{b}Making too much water{/b}', 'Reject throttle valve closed too far.', 'Open the reject throttle valve.'],
      ['', 'VFD speed is too high.', 'Lower VFD speed.'],
      ['{b}Product water conductivity too high{/b}', 'O-ring by-pass.', 'Remove the membrane element.'],
      ['', 'Chlorine damage.', 'Replace the membrane element.'],
    ],
    rowKinds: ['data', 'data', 'data', 'data', 'data', 'data', 'data'],
  }) as SectionTable;

const merged = (): SectionTable => ({
  ...trouble(),
  merges: [
    { row: 0, col: 0, rows: 3 },
    { row: 3, col: 0, rows: 2 },
    { row: 5, col: 0, rows: 2 },
  ],
});

function parse(html: string): Document {
  return new DOMParser().parseFromString(`<!DOCTYPE html><html><head></head><body><div id="om-root">${html}</div></body></html>`, 'text/html');
}
const bodyRows = (doc: Document) => [...doc.querySelectorAll('.om-table-block table tbody tr')] as HTMLTableRowElement[];

// buildOmDocumentHtml(manual(trouble())) on main 135b0e4, before merged cells existed.
const MAIN_HASH = '31c20864720b8932b0e6b700adf7c9a2050701a7cb66dfa62dd544e2a7bfb249';

describe('tables without merges', () => {
  it('print byte-identical to main', () => {
    expect(sha(manual(trouble()))).toBe(MAIN_HASH);
  });
  it('unmerging every cell removes the field and prints as before', () => {
    let t = merged();
    [0, 3, 5].forEach((r) => (t = unmergeCell(t, r, 0)));
    expect('merges' in t).toBe(false);
    expect(sha(manual(t))).toBe(MAIN_HASH);
  });
});

describe('merged cells print as one cell over the group', () => {
  it('the top cell spans its rows and the empty cells under it are left out', () => {
    const rows = bodyRows(parse(manual(merged())));
    expect(rows.map((r) => r.cells.length)).toEqual([3, 2, 2, 3, 2, 3, 2]);
    expect([0, 3, 5].map((i) => [rows[i].cells[0].rowSpan, rows[i].cells[0].className, rows[i].cells[0].textContent])).toEqual([
      [3, 'om-merged', 'Not making enough water'],
      [2, 'om-merged', 'Making too much water'],
      [2, 'om-merged', 'Product water conductivity too high'],
    ]);
    expect(rows.flatMap((r) => [...r.cells]).filter((c) => !c.textContent?.trim())).toHaveLength(0);
  });

  it('a merge stops before a title row and bad entries are dropped', () => {
    const t: SectionTable = {
      ...trouble(),
      rowKinds: ['data', 'data', 'title', 'data', 'data', 'data', 'data'],
      merges: [
        { row: 0, col: 0, rows: 5 },
        { row: 1, col: 0, rows: 2 },
        { row: 3, col: 9, rows: 2 },
        { row: 6, col: 0, rows: 4 },
        { row: 3, col: 1, rows: 1 },
      ],
    };
    expect(normalizedMerges(t)).toEqual([{ row: 0, col: 0, rows: 2 }]);
    // Overlapping merges in one column: the first one wins.
    expect(normalizedMerges({ ...trouble(), merges: [{ row: 2, col: 0, rows: 3 }, { row: 0, col: 0, rows: 3 }] })).toEqual([{ row: 0, col: 0, rows: 3 }]);
  });
});

describe('editing merges', () => {
  it('merge with cell below grows a span, and only onto an empty data cell', () => {
    let t = trouble();
    expect(canMergeDown(t, 0, 0)).toBe(true);
    t = mergeDown(mergeDown(t, 0, 0), 0, 0);
    expect(t.merges).toEqual([{ row: 0, col: 0, rows: 3 }]);
    // The Problem cell below the span has text: no merge.
    expect(canMergeDown(t, 0, 0)).toBe(false);
    expect(mergeDown(t, 0, 0)).toBe(t);
    // A covered cell has no menu action.
    expect(canMergeDown(t, 1, 0)).toBe(false);
  });

  it('merging onto the empty top of another merge joins them; unmerge splits it again', () => {
    const t = mergeDown({ ...trouble(), merges: [{ row: 1, col: 0, rows: 2 }] }, 0, 0);
    expect(t.merges).toEqual([{ row: 0, col: 0, rows: 3 }]);
    expect(unmergeCell(t, 0, 0).merges).toBeUndefined();
  });

  it('deleting a row inside a span shortens it; deleting the top row moves the label down', () => {
    const inside = mergesForRowDelete(merged(), 1);
    expect(inside.merges).toEqual([{ row: 0, col: 0, rows: 2 }, { row: 2, col: 0, rows: 2 }, { row: 4, col: 0, rows: 2 }]);
    const top = mergesForRowDelete(merged(), 3);
    expect(top.rows[4][0]).toBe('{b}Making too much water{/b}');
    expect(top.merges).toEqual([{ row: 0, col: 0, rows: 3 }, { row: 4, col: 0, rows: 2 }]);
  });

  it('moving a row inside a span keeps the label on top; across a span edge it unmerges', () => {
    const within = moveTableRow(merged(), 0, 1);
    expect(within.rows[0][0]).toBe('{b}Not making enough water{/b}');
    expect(within.rows[0][1]).toBe('Water temperature is lower than normal.');
    expect(within.merges).toEqual(merged().merges);
    const across = moveTableRow(merged(), 2, 1);
    expect(across.merges).toEqual([{ row: 5, col: 0, rows: 2 }]);
  });

  it('deleting a column drops its merges and moves the others left', () => {
    const t = { ...trouble(), merges: [{ row: 0, col: 0, rows: 2 }, { row: 4, col: 2, rows: 2 }] };
    t.rows[5][2] = '';
    expect(dropTableColumn(t, 0).merges).toEqual([{ row: 4, col: 1, rows: 2 }]);
    expect(dropTableColumn(trouble(), 0)).not.toHaveProperty('merges');
  });
});

describe('print: a merged cell crossing a page break', () => {
  beforeEach(() => {
    measured.calls = 0;
    measured.pageOf = null;
  });
  const doc = () => parse(manual(merged()));

  it('repeats its label at the top of the next page', () => {
    const d = doc();
    const root = d.getElementById('om-root')!;
    const rows = bodyRows(d);
    // The page breaks after the second row of the first group.
    measured.pageOf = (r) => (rows.indexOf(r as HTMLTableRowElement) >= 2 ? 2 : 1);
    expect(repeatMergedCellsAtPageBreaks(root)).toBe(1);
    expect(rows[0].cells[0].rowSpan).toBe(2);
    const cont = rows[2].cells[0];
    expect([cont.rowSpan, cont.textContent, rows[2].cells.length]).toEqual([1, 'Not making enough water', 3]);
    expect(rows[2].cells[1].textContent).toBe('Low supply water pressure.');
    // Groups that print on one page are left alone.
    expect(rows[3].cells[0].rowSpan).toBe(2);
    // Undone exactly.
    joinMergedCells(root);
    expect(rows[0].cells[0].rowSpan).toBe(3);
    expect(rows[2].cells).toHaveLength(2);
    expect(d.querySelector('[data-om-merge-span],[data-om-merge-cont],[data-om-merge-row]')).toBeNull();
  });

  it('runs again from the rendered table each time (no stacked copies)', () => {
    const d = doc();
    const root = d.getElementById('om-root')!;
    const rows = bodyRows(d);
    measured.pageOf = (r) => (rows.indexOf(r as HTMLTableRowElement) >= 1 ? 2 : 1);
    repeatMergedCellsAtPageBreaks(root);
    measured.pageOf = (r) => (rows.indexOf(r as HTMLTableRowElement) >= 2 ? 2 : 1);
    repeatMergedCellsAtPageBreaks(root);
    expect([rows[0].cells[0].rowSpan, rows[1].cells.length, rows[2].cells[0].rowSpan]).toEqual([2, 2, 1]);
    expect(d.querySelectorAll('[data-om-merge-cont]')).toHaveLength(1);
  });

  it('does nothing, and measures nothing, when no table has merged cells', () => {
    const d = parse(manual(trouble()));
    const before = d.body.innerHTML;
    expect(repeatMergedCellsAtPageBreaks(d.getElementById('om-root')!)).toBe(0);
    expect(measured.calls).toBe(0);
    expect(d.body.innerHTML).toBe(before);
  });
});

describe('text PDF', () => {
  async function printed(html: string): Promise<string> {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-19T12:00:00Z'));
    let bytes: Uint8Array;
    try {
      bytes = await writeOmPdfBytes(html, 'T', { loadSymbolFont: () => Promise.resolve(null) });
    } finally {
      vi.useRealTimers();
    }
    const pdf = await PDFDocument.load(bytes);
    const parts: string[] = [];
    pdf.getPages().forEach((page) => {
      const contents = page.node.get(PDFName.of('Contents'));
      const refs = contents instanceof PDFRef ? [contents] : (pdf.context.lookup(contents) as unknown as { asArray(): PDFRef[] }).asArray();
      refs.forEach((r) => {
        const ops = Buffer.from(decodePDFRawStream(pdf.context.lookup(r) as PDFRawStream).decode()).toString('latin1');
        for (const m of ops.matchAll(/<([0-9A-Fa-f]*)> Tj/g)) parts.push(Buffer.from(m[1], 'hex').toString('latin1'));
      });
    });
    return parts.join(' ').replace(/\s+/g, ' ');
  }

  it('prints the label once per group and every cause and remedy', async () => {
    const text = await printed(manual(merged()));
    expect(text).toContain('Not making enough water | Flush fill valve is open. | Wait for the high limit sensor.');
    expect(text).toContain('Water temperature is lower than normal. | Control the water temperature.');
    expect(text).toContain('Product water conductivity too high | O-ring by-pass. | Remove the membrane element.');
    expect(text).toContain('Chlorine damage. | Replace the membrane element.');
    expect(text.match(/Not making enough water/g)).toHaveLength(1);
  });
});

describe('canvas', () => {
  let root: Root;
  let host: HTMLDivElement;
  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });
  const media = (t: SectionTable): SectionMedia => ({ images: [], tables: [t], alerts: [] });
  async function mount(t: SectionTable, onChange: (m: SectionMedia) => void = () => {}) {
    await act(async () => root.render(createElement(SectionMediaControls, { media: media(t), onChange })));
  }
  const dataRows = () => [...host.querySelectorAll('table tbody tr')] as HTMLTableRowElement[];
  async function cellMenu(row: number, cell: number) {
    const btn = dataRows()[row].cells[cell].querySelector('button[aria-label="Cell options"]') as HTMLButtonElement;
    await act(async () => btn.click());
    return [...document.querySelectorAll('[role="menuitem"]')] as HTMLButtonElement[];
  }

  it('draws a merged cell over its rows with no empty cells under it', async () => {
    await mount(merged());
    const rows = dataRows();
    // Two cells per row plus the row menu, three where a group starts.
    expect(rows.map((r) => r.cells.length)).toEqual([4, 3, 3, 4, 3, 4, 3]);
    expect([0, 3, 5].map((i) => rows[i].cells[0].rowSpan)).toEqual([3, 2, 2]);
  });

  it('Merge with cell below and Unmerge from the cell menu', async () => {
    const seen: SectionMedia[] = [];
    await mount(trouble(), (m) => seen.push(m));
    let items = await cellMenu(0, 0);
    await act(async () => items.find((b) => b.textContent?.includes('Merge with cell below'))!.click());
    expect(seen[0].tables[0].merges).toEqual([{ row: 0, col: 0, rows: 2 }]);
    await mount(seen[0].tables[0], (m) => seen.push(m));
    items = await cellMenu(0, 0);
    await act(async () => items.find((b) => b.textContent?.trim().endsWith('Unmerge'))!.click());
    expect(seen[1].tables[0]).toEqual(trouble());
  });

  it('deleting a row under a merged cell from the row menu shortens the merge', async () => {
    const seen: SectionMedia[] = [];
    await mount(merged(), (m) => seen.push(m));
    const rowBtn = dataRows()[1].querySelector('button[aria-label="Row options"]') as HTMLButtonElement;
    await act(async () => rowBtn.click());
    const del = [...document.querySelectorAll('[role="menuitem"]')].find((b) => b.textContent?.trim().endsWith('Delete row')) as HTMLButtonElement;
    await act(async () => del.click());
    expect(seen[0].tables[0].rows).toHaveLength(6);
    expect(seen[0].tables[0].merges).toEqual([{ row: 0, col: 0, rows: 2 }, { row: 2, col: 0, rows: 2 }, { row: 4, col: 0, rows: 2 }]);
  });

  it('Merge with cell below is off when the cell below has text', async () => {
    await mount(trouble());
    const items = await cellMenu(2, 0);
    expect(items.find((b) => b.textContent?.includes('Merge with cell below'))!.disabled).toBe(true);
    expect(items.some((b) => b.textContent?.includes('Unmerge'))).toBe(false);
  });
});
