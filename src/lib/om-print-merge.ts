import { measurePrintPages } from './om-print-pages';

const ROW = 'data-om-merge-row';
const CONT = 'data-om-merge-cont';
const SPAN = 'data-om-merge-span';

/** Column of each cell in a table body, counting the cells merged down from rows above. */
function cellColumns(tbody: HTMLTableSectionElement): Map<HTMLTableCellElement, number> {
  const out = new Map<HTMLTableCellElement, number>();
  const busy: number[] = [];
  Array.from(tbody.rows).forEach((row) => {
    let c = 0;
    Array.from(row.cells).forEach((cell) => {
      while ((busy[c] || 0) > 0) c += 1;
      out.set(cell, c);
      for (let k = 0; k < cell.colSpan; k += 1) busy[c + k] = Math.max(busy[c + k] || 0, cell.rowSpan);
      c += cell.colSpan;
    });
    for (let k = 0; k < busy.length; k += 1) if (busy[k] > 0) busy[k] -= 1;
  });
  return out;
}

/** Put merged cells back as they were rendered (one cell over the whole group). */
export function joinMergedCells(root: HTMLElement): void {
  root.querySelectorAll(`td[${CONT}]`).forEach((td) => td.remove());
  root.querySelectorAll<HTMLTableCellElement>(`td[${SPAN}]`).forEach((td) => {
    td.rowSpan = Number(td.getAttribute(SPAN));
    td.removeAttribute(SPAN);
  });
}

/**
 * Print window: a merged cell whose rows print on more than one page is cut at each page start
 * and its text repeated at the top of the next page, so no page shows an empty merged cell.
 * Rows still split across pages as before. Splitting can move rows, so it runs until nothing
 * changes. Returns the number of cuts.
 */
export function repeatMergedCellsAtPageBreaks(root: HTMLElement, passes = 3): number {
  joinMergedCells(root);
  if (!root.querySelector('td.om-merged')) return 0;
  const bodies = new Set<HTMLTableSectionElement>();
  root.querySelectorAll('td.om-merged').forEach((td) => {
    const body = td.closest('tbody');
    if (body) bodies.add(body as HTMLTableSectionElement);
  });
  bodies.forEach((b) => Array.from(b.rows).forEach((r) => r.setAttribute(ROW, '1')));
  let cuts = 0;
  try {
    for (let pass = 0; pass < passes; pass += 1) {
      const pages = measurePrintPages(root, `tr[${ROW}]`).pages;
      let changed = false;
      bodies.forEach((body) => {
        const cols = cellColumns(body);
        const rows = Array.from(body.rows);
        Array.from(body.querySelectorAll<HTMLTableCellElement>('td.om-merged')).forEach((td) => {
          const top = rows.indexOf(td.parentElement as HTMLTableRowElement);
          const group = rows.slice(top, top + td.rowSpan);
          const k = group.findIndex((r, i) => i > 0 && (pages.get(r) || 0) > (pages.get(group[i - 1]) || 0));
          if (k <= 0) return;
          const col = cols.get(td) ?? 0;
          const copy = td.cloneNode(true) as HTMLTableCellElement;
          copy.removeAttribute(SPAN);
          copy.setAttribute(CONT, '1');
          copy.rowSpan = td.rowSpan - k;
          if (!td.hasAttribute(SPAN)) td.setAttribute(SPAN, String(td.rowSpan));
          td.rowSpan = k;
          const next = group[k];
          const after = Array.from(next.cells).find((cell) => (cols.get(cell) ?? 0) > col) || null;
          next.insertBefore(copy, after);
          cols.set(copy, col);
          cuts += 1;
          changed = true;
        });
      });
      if (!changed) break;
    }
  } finally {
    bodies.forEach((b) => Array.from(b.rows).forEach((r) => r.removeAttribute(ROW)));
  }
  return cuts;
}
