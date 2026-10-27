// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createHash } from 'node:crypto';
import { asMainWetColors } from './fixtures/wet-main-colors';
import { PDFDocument, PDFName, PDFRawStream, PDFRef, decodePDFRawStream } from 'pdf-lib';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { dropTableColumn, moveTableRow, tableCellAlign, type MediaMap, type SectionMedia, type SectionTable } from '@/lib/om-media';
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

const measured = vi.hoisted(() => ({
  pageOf: null as null | ((row: Element) => number),
  calls: 0,
  /** Measure call (1-based) from which the stand-in reports a layout it could not follow (settled: false). */
  unsettledFrom: 0,
  /**
   * Page layout stand-in: rows are `data-h` tall, a row with a repeated label `contExtra` taller.
   * Rows do not split, except (with `splitLabelled`) a row holding a merged cell's text: it starts
   * at the foot of the page and continues on the next. A row with break-before: page starts a page.
   */
  sim: null as null | Sim,
}));
type Sim = { pageH: number; contExtra: number; splitLabelled?: boolean };
const simulate = vi.hoisted(() => (root: HTMLElement, sim: { pageH: number; contExtra: number; splitLabelled?: boolean }) => {
  const pages = new Map<Element, number>();
  let page = 1;
  let used = 0;
  // Body tables only: the Revision History page prints its own tables before the body.
  [...root.querySelectorAll('.om-table-block table tbody tr')].filter((tr) => !tr.closest('.om-revision')).forEach((tr) => {
    if ((tr as HTMLElement).style.breakBefore === 'page' && used > 0) {
      page += 1;
      used = 0;
    }
    const h = Number(tr.getAttribute('data-h') || 10) + (tr.querySelector('td[data-om-merge-cont]') ? sim.contExtra : 0);
    if (used > 0 && used + h > sim.pageH) {
      if (sim.splitLabelled && tr.querySelector('td.om-merged')) {
        pages.set(tr, page);
        page += 1;
        used = used + h - sim.pageH;
        return;
      }
      page += 1;
      used = 0;
    }
    used += h;
    pages.set(tr, page);
  });
  return pages;
});
vi.mock('@/lib/om-print-pages', () => ({
  measurePrintPages: (root: HTMLElement, selector: string) => {
    measured.calls += 1;
    const sim = measured.sim ? simulate(root, measured.sim) : null;
    const pages = new Map<Element, number>();
    root.querySelectorAll(selector).forEach((el) => pages.set(el, sim ? sim.get(el) || 1 : measured.pageOf ? measured.pageOf(el) : 1));
    return { pageCount: 1, pages, settled: !(measured.unsettledFrom && measured.calls >= measured.unsettledFrom) };
  },
}));
import { joinMergedCells, repeatMergedCellsAtPageBreaks } from '@/lib/om-print-merge';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// jsdom has no CSS.escape (the row menu focus after a delete uses it); the ids here need no escaping.
const g = globalThis as unknown as { CSS?: { escape?: (s: string) => string } };
if (!g.CSS?.escape) g.CSS = { ...(g.CSS || {}), escape: (s: string) => s };

const sha = (s: string) => createHash('sha256').update(asMainWetColors(s)).digest('hex');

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
const bodyRows = (doc: Document) =>
  [...doc.querySelectorAll('.om-table-block table tbody tr')].filter((tr) => !tr.closest('.om-revision')) as HTMLTableRowElement[];

// buildOmDocumentHtml(manual(trouble())) on main 135b0e4, before merged cells existed.
// Revision page now prints its tables like any other table; stubbing that page on main and this branch gives identical hashes, so nothing else changed.
const MAIN_HASH = '4ea14c419ead9cd4080ef80dc3993bd4012018a82339d8f7ce067a2fc4fb8d24';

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

  it('in a checklist table the merged cells keep the checklist cell style', () => {
    const rows = bodyRows(parse(manual({ ...merged(), tableStyle: 'checklist' })));
    expect(rows.map((r) => r.cells.length)).toEqual([3, 2, 2, 3, 2, 3, 2]);
    const tops = [0, 3, 5].map((i) => rows[i].cells[0]);
    expect(tops.map((c) => [c.rowSpan, c.className])).toEqual([[3, 'om-merged'], [2, 'om-merged'], [2, 'om-merged']]);
    // Every data cell, merged or not, has the checklist's compact padding and no grid border.
    rows.flatMap((r) => [...r.cells]).forEach((c) => {
      expect(c.style.padding).toBe('1px 8px');
      expect(c.style.borderTopStyle).not.toBe('solid');
      expect(c.style.borderLeftStyle).not.toBe('solid');
    });
    // The same table without the style keeps the grid on its merged cells.
    const grid = bodyRows(parse(manual(merged())))[0].cells[0];
    expect([grid.style.padding, grid.style.borderTopStyle]).toEqual(['5px 8px', 'solid']);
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
    // Only whole row and column numbers.
    const odd = [{ row: 0.5, col: 0, rows: 2 }, { row: 0, col: 0, rows: 2.5 }, { row: '0', col: 0, rows: 2 }, { row: 0, col: 0.5, rows: 2 }];
    expect(normalizedMerges({ ...trouble(), merges: odd as unknown as SectionTable['merges'] })).toEqual([]);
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

  it('Merge with cell below is off when the row below is a title or header row, even with an empty cell', () => {
    const t: SectionTable = { ...trouble(), rowKinds: ['data', 'title', 'data', 'header', 'data', 'data', 'data'] };
    t.rows[1] = ['', '', ''];
    t.rows[3] = ['', '', ''];
    expect([canMergeDown(t, 0, 1), canMergeDown(t, 2, 1), canMergeDown(t, 5, 0)]).toEqual([false, false, true]);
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

  it('deleting the top row moves its alignment down with the label', () => {
    const t: SectionTable = { ...merged(), cellAlign: [['center', 'right', 'left'], ['left', 'left', 'center']] };
    const top = mergesForRowDelete(t, 0);
    expect([tableCellAlign(top, 1, 0), tableCellAlign(top, 1, 1), tableCellAlign(top, 1, 2)]).toEqual(['center', 'left', 'center']);
    expect(top.rows[1][0]).toBe('{b}Not making enough water{/b}');
    // Nothing stored for alignment: still nothing.
    expect(mergesForRowDelete(merged(), 0)).not.toHaveProperty('cellAlign');
  });

  it('moving a row inside a span keeps the label and its alignment on top; the other cells move with the row', () => {
    const t: SectionTable = { ...merged(), cellAlign: [['center', 'right', 'left'], ['left', 'left', 'center']] };
    const within = moveTableRow(t, 0, 1);
    expect([0, 1, 2].map((c) => tableCellAlign(within, 0, c))).toEqual(['center', 'left', 'center']);
    expect([0, 1, 2].map((c) => tableCellAlign(within, 1, c))).toEqual(['left', 'right', 'left']);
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
    measured.sim = null;
    measured.unsettledFrom = 0;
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

  it('leaves the merged cells whole when a layout measure does not settle', () => {
    const d = doc();
    const root = d.getElementById('om-root')!;
    const rows = bodyRows(d);
    const before = root.innerHTML;
    // The first layout breaks inside the first group; the second (with the cut) is not followed to the end.
    measured.pageOf = (r) => (rows.indexOf(r as HTMLTableRowElement) >= 2 ? 2 : 1);
    measured.unsettledFrom = 2;
    expect(repeatMergedCellsAtPageBreaks(root)).toBe(0);
    expect(measured.calls).toBe(2);
    expect(root.innerHTML).toBe(before);
    // Not even the first layout settled: nothing is cut either.
    measured.calls = 0;
    measured.unsettledFrom = 1;
    expect(repeatMergedCellsAtPageBreaks(root)).toBe(0);
    expect(root.innerHTML).toBe(before);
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

  /** 20 rows, one merged Problem cell per group: A over rows 0-8, B over 9-14, C over 15-19. */
  const long = (): SectionTable => ({
    id: 'tbl_l',
    variant: 'grid',
    title: 'Long groups',
    headers: ['Problem', 'Common Cause', 'Remedy'],
    colWidths: [20, 40, 40],
    rows: Array.from({ length: 20 }, (_, i) => [i === 0 ? 'A' : i === 9 ? 'B' : i === 15 ? 'C' : '', `cause ${i}`, `remedy ${i}`]),
    rowKinds: Array.from({ length: 20 }, () => 'data' as const),
    merges: [
      { row: 0, col: 0, rows: 9 },
      { row: 9, col: 0, rows: 6 },
      { row: 15, col: 0, rows: 5 },
    ],
  });
  const groups = [
    { label: 'A', top: 0, span: 9 },
    { label: 'B', top: 9, span: 6 },
    { label: 'C', top: 15, span: 5 },
  ];
  /** Rows each label prints on, and the rows each group starts a page on in the final layout. */
  function check(root: HTMLElement, sim: Sim) {
    const rows = [...root.querySelectorAll('.om-table-block table tbody tr')].filter((tr) => !tr.closest('.om-revision'));
    const pages = simulate(root, sim);
    return groups.map(({ label, top, span }) => {
      const at = rows.map((r, i) => ([...r.querySelectorAll('td.om-merged')].some((td) => td.textContent === label) ? i : -1)).filter((i) => i >= 0);
      const want = [top];
      for (let r = top + 1; r < top + span; r += 1) if (pages.get(rows[r])! > pages.get(rows[r - 1])!) want.push(r);
      return { label, at, want };
    });
  }

  it('a group over many pages gets its label on every page, cut where the final layout breaks', () => {
    const d = parse(manual(long()));
    const root = d.getElementById('om-root')!;
    bodyRows(d).forEach((r, i) => r.setAttribute('data-h', String(10 + ((i * 7) % 13))));
    measured.sim = { pageH: 40, contExtra: 12 };
    repeatMergedCellsAtPageBreaks(root);
    const got = check(root, measured.sim);
    got.forEach((g) => expect(g.at).toEqual(g.want));
    // Group A crosses at least three pages.
    expect(got[0].want.length).toBeGreaterThanOrEqual(3);
  });

  it('a cut the next layout no longer puts at a page start is taken back', () => {
    // First layout (rows 10 tall, pages 45): A breaks above rows 4 and 8, B above row 12. The repeated
    // labels push the rows down, so A then breaks above row 7 and B above rows 10 and 13: the cuts at
    // rows 8 and 12 must go, or A and B would print twice on one page.
    const d = parse(manual(long()));
    const root = d.getElementById('om-root')!;
    bodyRows(d).forEach((r) => r.setAttribute('data-h', '10'));
    measured.sim = { pageH: 45, contExtra: 6 };
    repeatMergedCellsAtPageBreaks(root);
    const got = check(root, measured.sim);
    expect(got.map((g) => g.at)).toEqual([[0, 4, 7], [9, 10, 13], [15, 16, 19]]);
    got.forEach((g) => expect(g.at).toEqual(g.want));
  });

  it('cuts that go round in a circle: the first row in dispute starts a page, with the text', () => {
    // Row 2 is 30 tall with 15 left on page 1. Without the text it moves whole to page 2 (break above
    // row 2); cut there it holds the text, starts at the foot of page 1 and splits (break above row 3);
    // cut above row 3 instead, row 2 moves again. Row 2 then starts page 2 and holds the text there;
    // row 7 goes round the same way on page 2 and starts page 3.
    const d = parse(manual(long()));
    const root = d.getElementById('om-root')!;
    const h = [20, 15, 30, 5, 5, 5, 5, 5, 5, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10];
    bodyRows(d).forEach((r, i) => r.setAttribute('data-h', String(h[i])));
    measured.sim = { pageH: 50, contExtra: 0, splitLabelled: true };
    repeatMergedCellsAtPageBreaks(root);
    const pages = simulate(root, measured.sim);
    const rows = bodyRows(d);
    const a = check(root, measured.sim)[0].at;
    expect(a).toEqual([0, 2, 7]);
    expect(a.map((r) => pages.get(rows[r]))).toEqual([1, 2, 3]);
    // Every merged cell settled on cuts its own layout confirms.
    check(root, measured.sim).forEach((g) => expect(g.at).toEqual(g.want));
    expect([rows[2].style.breakBefore, rows[7].style.breakBefore]).toEqual(['page', 'page']);
    // Undone with the cuts.
    joinMergedCells(root);
    expect([rows[2].style.breakBefore, rows[7].style.breakBefore]).toEqual(['', '']);
    expect(d.querySelector('[data-om-merge-break]')).toBeNull();
    // Within the 10 layouts.
    expect(measured.calls).toBeLessThanOrEqual(10);
  });

  it('every layout of the sweep ends with the cuts its own layout confirms', () => {
    const bad: string[] = [];
    const block = [...parse(manual(long())).querySelectorAll('.om-table-block')].find((el) => !el.closest('.om-revision'))!.outerHTML;
    for (let pageH = 22; pageH <= 78; pageH += 4) {
      for (const contExtra of [0, 6, 15]) {
        for (const seed of [1, 7]) {
          const d = parse(block);
          const root = d.getElementById('om-root')!;
          bodyRows(d).forEach((r, i) => r.setAttribute('data-h', String(8 + ((i * seed + seed) % 11))));
          measured.sim = { pageH, contExtra };
          repeatMergedCellsAtPageBreaks(root);
          check(root, measured.sim).forEach((g) => {
            if (g.at.join() !== g.want.join()) bad.push(`pageH ${pageH} extra ${contExtra} seed ${seed} ${g.label}: ${g.at} vs ${g.want}`);
          });
        }
      }
    }
    expect(bad).toEqual([]);
  }, 30000);

  it('cuts no layout has confirmed when the layouts run out get one more layout', () => {
    const d = doc();
    const root = d.getElementById('om-root')!;
    const rows = bodyRows(d);
    measured.pageOf = (r) => (rows.indexOf(r as HTMLTableRowElement) >= 2 ? 2 : 1);
    // One layout finds the break above row 2; the cut made there is laid out once more and kept.
    expect(repeatMergedCellsAtPageBreaks(root, 1)).toBe(1);
    expect(measured.calls).toBe(2);
    expect(rows[2].cells[0].hasAttribute('data-om-merge-cont')).toBe(true);
  });

  it('when that layout moves the cuts again, the measured cuts that printed best are put back', () => {
    const d = doc();
    const root = d.getElementById('om-root')!;
    const rows = bodyRows(d);
    // Uncut and cut above row 1, the page breaks above row 2; cut above row 2, it breaks above row 1.
    const contAt = () => rows.findIndex((r) => r.querySelector('td[data-om-merge-cont]'));
    measured.pageOf = (r) => (rows.indexOf(r as HTMLTableRowElement) >= (contAt() === 2 ? 1 : 2) ? 2 : 1);
    // Layouts: none -> cut at 2; cut at 2 -> cut at 1 (out of layouts); cut at 1 -> breaks at 2, so it
    // would print the text twice on page 1. Cut at 2 printed the text once on each page.
    repeatMergedCellsAtPageBreaks(root, 2);
    expect(measured.calls).toBe(3);
    expect(contAt()).toBe(2);
    expect(d.querySelectorAll('[data-om-merge-cont]')).toHaveLength(1);
  });

  it('settles only on the page starts its last layout was measured with', () => {
    // A layout stand-in that does not always honour a page start (so the rows of a merged cell can go
    // round with the start in place). Pages of rows 0-3 for each state of rows 0-3, one digit per row:
    // 1 = holds the repeated text, 2 = starts a page (both = 3). After a second circle at the row that
    // already starts a page, the cuts that printed best were measured without that page start: the
    // cuts stay, the start goes, and that layout is measured before settling.
    const four = (): SectionTable => ({
      id: 'tbl_4',
      variant: 'grid',
      title: 'Four rows',
      headers: ['Problem', 'Remedy'],
      colWidths: [30, 70],
      rows: [['A', 'r0'], ['', 'r1'], ['', 'r2'], ['', 'r3']],
      rowKinds: ['data', 'data', 'data', 'data'],
      merges: [{ row: 0, col: 0, rows: 4 }],
    });
    const LAYOUT: Record<string, string> = {
      '0000': '1234', '0111': '1123', '0011': '1112', '0001': '1123', '0031': '1222',
      '0120': '1111', '0020': '1122', '0030': '1112', '0021': '1123',
    };
    const d = parse(manual(four()));
    const root = d.getElementById('om-root')!;
    const rows = bodyRows(d);
    const state = () => rows.map((r) => (r.querySelector('td[data-om-merge-cont]') ? 1 : 0) + (r.style.breakBefore === 'page' ? 2 : 0)).join('');
    const seen: string[] = [];
    measured.pageOf = (r) => {
      const st = state();
      if (rows.indexOf(r as HTMLTableRowElement) === 0) seen.push(st);
      return Number(LAYOUT[st][rows.indexOf(r as HTMLTableRowElement)]);
    };
    expect(repeatMergedCellsAtPageBreaks(root)).toBe(1);
    // Cut above row 3, where its layout breaks, and no page start left from the earlier layouts.
    expect(state()).toBe('0001');
    expect(seen.at(-1)).toBe('0001');
    expect(rows.map((r) => r.style.breakBefore)).toEqual(['', '', '', '']);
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

  it('text a merge covers prints in neither the print window nor the text PDF', async () => {
    const t = merged();
    t.rows[1][0] = 'Covered leftover';
    const html = manual(t);
    expect(html).not.toContain('Covered leftover');
    const text = await printed(html);
    expect(text).not.toContain('Covered leftover');
    expect(text).toContain('Water temperature is lower than normal. | Control the water temperature.');
  });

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
