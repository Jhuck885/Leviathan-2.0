// @vitest-environment jsdom
// Print window order for merged cells: cut where the rows break, measure the TOC on the cut table,
// then cut again where the stamped TOC moved the rows, all before print(). Rows that cannot be
// kept on one page are released first, before anything is cut or measured.
import { afterEach, describe, expect, it, vi } from 'vitest';

type Snap = { conts: number[]; spans: number[] };
const seen = vi.hoisted(() => ({ toc: null as null | { conts: number[]; spans: number[] }, printed: null as null | { conts: number[]; spans: number[] }, stamped: false, order: [] as string[] }));
const dataRows = vi.hoisted(() => (root: HTMLElement) => Array.from(root.querySelector('td.om-merged')?.closest('tbody')?.rows || []));
const snap = vi.hoisted(() => (root: HTMLElement) => {
  const rows = dataRows(root);
  return {
    conts: rows.map((r, i) => (r.querySelector('td[data-om-merge-cont]') ? i : -1)).filter((i) => i >= 0),
    spans: Array.from(root.querySelectorAll<HTMLTableCellElement>('td.om-merged')).map((td) => td.rowSpan),
  };
});
// Before the TOC is stamped the page breaks above row 2; after, above row 1.
vi.mock('@/lib/om-print-pages', async (orig) => ({
  // The print CSS reads the @page boxes when om-pdf-export loads.
  PRINT_PAGE: (await orig<typeof import('@/lib/om-print-pages')>()).PRINT_PAGE,
  releaseOversizedRows: vi.fn(() => {
    seen.order.push('release');
    return [];
  }),
  measurePrintPages: (root: HTMLElement, selector: string) => {
    seen.order.push(seen.stamped ? 'measure-after-toc' : 'measure');
    const rows: Element[] = dataRows(root);
    const first = seen.stamped ? 1 : 2;
    const pages = new Map<Element, number>();
    root.querySelectorAll(selector).forEach((el) => pages.set(el, rows.indexOf(el) >= first ? 2 : 1));
    return { pageCount: 2, pages, settled: true };
  },
}));
// Columns are fitted to their longest word before any row is released or measured.
vi.mock('@/lib/om-print-col-fit', () => ({
  fitPrintTableColumns: vi.fn(() => {
    seen.order.push('fit');
    return [];
  }),
}));
vi.mock('@/lib/om-toc-paginate', async (orig) => ({
  ...(await orig<typeof import('@/lib/om-toc-paginate')>()),
  applyMeasuredTocPages: vi.fn((root: HTMLElement) => {
    seen.toc = snap(root);
    seen.order.push('toc');
    seen.stamped = true;
    return {};
  }),
}));

import { exportOmPdf } from '@/lib/om-pdf-export';

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
  seen.toc = null;
  seen.printed = null;
  seen.stamped = false;
  seen.order = [];
});

describe('print window merged cells', () => {
  it('are cut before the TOC is measured and cut again after it is stamped', async () => {
    const frame = document.createElement('iframe');
    document.body.appendChild(frame);
    const win = frame.contentWindow!;
    const w = {
      document: win.document,
      alert: () => {},
      focus: () => {},
      close: () => {},
      print: () => (seen.printed = snap(win.document.getElementById('om-root')!)),
    };
    vi.stubGlobal('open', () => w);
    const html =
      '<div class="om-body"><h2 class="om-major-heading" data-sec="1.0">Section 1.0 Troubleshooting</h2>' +
      '<div class="om-table-block"><table><thead><tr><th>Problem</th><th>Cause</th></tr></thead><tbody>' +
      '<tr><td class="om-merged" rowspan="3">Low flow</td><td>a</td></tr><tr><td>b</td></tr><tr><td>c</td></tr>' +
      '</tbody></table></div></div>';
    await exportOmPdf(html, 'x.pdf', undefined, 'PS', undefined);
    const expected: [Snap, Snap] = [
      { conts: [2], spans: [2, 1] },
      { conts: [1], spans: [1, 2] },
    ];
    expect([seen.toc, seen.printed]).toEqual(expected);
    // Released once, before the first merged-cell cut measures the rows and before the TOC.
    expect(seen.order[0]).toBe('fit');
    expect(seen.order.filter((s) => s === 'fit')).toHaveLength(1);
    expect(seen.order[1]).toBe('release');
    expect(seen.order.filter((s) => s === 'release')).toHaveLength(1);
    expect(seen.order.indexOf('measure')).toBeGreaterThan(0);
    expect(seen.order.indexOf('toc')).toBeGreaterThan(seen.order.indexOf('measure'));
  });
});
