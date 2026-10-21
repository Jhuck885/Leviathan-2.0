import { measurePrintPages } from './om-print-pages';

const CONT = 'data-om-merge-cont';
const SPAN = 'data-om-merge-span';
const ROW = 'data-om-merge-row';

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

type Group = { td: HTMLTableCellElement; body: HTMLTableSectionElement; top: number; span: number; col: number };

/** Cut each merged cell at the given row offsets (from its top row) and repeat its text there. */
function cutGroups(root: HTMLElement, groups: Group[], cuts: number[][]): number {
  joinMergedCells(root);
  const cols = new Map<HTMLTableSectionElement, Map<HTMLTableCellElement, number>>();
  let n = 0;
  groups.forEach((g, i) => {
    const at = cuts[i];
    if (!at.length) return;
    if (!cols.has(g.body)) cols.set(g.body, cellColumns(g.body));
    const col = cols.get(g.body)!;
    const rows = Array.from(g.body.rows);
    g.td.setAttribute(SPAN, String(g.span));
    g.td.rowSpan = at[0];
    at.forEach((k, j) => {
      const copy = g.td.cloneNode(true) as HTMLTableCellElement;
      copy.removeAttribute(SPAN);
      copy.setAttribute(CONT, '1');
      copy.rowSpan = (j + 1 < at.length ? at[j + 1] : g.span) - k;
      const next = rows[g.top + k];
      const after = Array.from(next.cells).find((cell) => (col.get(cell) ?? 0) > g.col) || null;
      next.insertBefore(copy, after);
      col.set(copy, g.col);
      n += 1;
    });
  });
  return n;
}

/**
 * Print window: a merged cell whose rows print on more than one page is cut at each page start
 * and its text repeated at the top of the next page, so no page shows an empty merged cell.
 * Rows still split across pages as before. A cut can move rows, so the cells are put back and
 * cut again where the latest layout puts the page starts, until the cuts stop changing. A merged
 * cell whose cuts never settle (a cut moves a row back across the break it was made for) keeps the
 * cuts that printed best for it: no page with its text twice, then the fewest pages without it.
 * At most `passes` layouts; cuts that no layout has confirmed get one more layout, and when that
 * one moves them again the measured cuts that printed best are kept. Returns the number of cuts.
 */
export function repeatMergedCellsAtPageBreaks(root: HTMLElement, passes = 10): number {
  joinMergedCells(root);
  const groups: Group[] = [];
  root.querySelectorAll<HTMLTableCellElement>('td.om-merged').forEach((td) => {
    const body = td.closest('tbody') as HTMLTableSectionElement | null;
    if (!body || td.rowSpan < 2) return;
    const top = Array.from(body.rows).indexOf(td.parentElement as HTMLTableRowElement);
    groups.push({ td, body, top, span: td.rowSpan, col: cellColumns(body).get(td) ?? 0 });
  });
  if (!groups.length) return 0;
  const bodyRows = Array.from(new Set(groups.map((g) => g.body))).flatMap((b) => Array.from(b.rows));
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  // Per merged cell: how each set of cuts printed (pages with its text twice, pages without it).
  const printed = groups.map(() => new Map<string, [number, number]>());
  // Each measured set of cuts: how all merged cells printed together.
  const whole = new Map<string, [number, number]>();
  const pinned = new Map<number, number[]>();
  /** Cut, lay out, and return the page starts inside each merged cell. */
  const layout = (cuts: number[][]): { n: number; breaks: number[][] } => {
    const n = cutGroups(root, groups, cuts);
    bodyRows.forEach((r) => r.setAttribute(ROW, '1'));
    let pages: Map<Element, number>;
    try {
      pages = measurePrintPages(root, `tr[${ROW}]`).pages;
    } finally {
      bodyRows.forEach((r) => r.removeAttribute(ROW));
    }
    const total: [number, number] = [0, 0];
    const breaks = groups.map((g, i) => {
      const rows = Array.from(g.body.rows).slice(g.top, g.top + g.span);
      const page = (k: number) => pages.get(rows[k]) || 0;
      const starts = [0, ...cuts[i]].map(page);
      const twice = starts.filter((p, j) => j > 0 && p === starts[j - 1]).length;
      const without = new Set(rows.map((_, k) => page(k)).filter((p) => !starts.includes(p))).size;
      printed[i].set(JSON.stringify(cuts[i]), [twice, without]);
      total[0] += twice;
      total[1] += without;
      return rows.map((_, k) => k).filter((k) => k > 0 && page(k) > page(k - 1));
    });
    whole.set(JSON.stringify(cuts), total);
    return { n, breaks };
  };
  const target = (breaks: number[][]) => groups.map((_, i) => pinned.get(i) ?? breaks[i]);
  /** The measured cuts that printed best: fewest pages with the text twice, then fewest without it. */
  const best = <T>(m: Map<string, [number, number]>): T =>
    JSON.parse([...m].sort((a, b) => a[1][0] - b[1][0] || a[1][1] - b[1][1])[0][0]) as T;
  let cuts: number[][] = groups.map(() => []);
  let n = 0;
  let settled = false;
  for (let pass = 0; pass < passes && !settled; pass += 1) {
    const out = layout(cuts);
    n = out.n;
    let next = target(out.breaks);
    if (same(next, cuts)) settled = true;
    else if (whole.has(JSON.stringify(next))) {
      // Going round in a circle: settle the first merged cell that keeps moving (the ones below
      // it move with it) on the cuts that printed best for it, and go on with the rest.
      const i = groups.findIndex((_, j) => !pinned.has(j) && !same(next[j], cuts[j]));
      if (i < 0) settled = true;
      else {
        pinned.set(i, best<number[]>(printed[i]));
        next = target(out.breaks);
        if (same(next, cuts)) settled = true;
      }
    }
    if (!settled) cuts = next;
  }
  if (settled) return n;
  // Out of layouts with cuts no layout has seen: one more layout confirms them, or the measured
  // cuts that printed best are put back.
  const out = layout(cuts);
  if (same(target(out.breaks), cuts)) return out.n;
  return cutGroups(root, groups, best<number[][]>(whole));
}
