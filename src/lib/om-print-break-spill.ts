/**
 * Empty pages before a forced page break.
 *
 * A block that sits whole at the foot of a page keeps its bottom margin in Chrome print, and that
 * margin goes onto the next page by itself when it does not fit (om-print-pages.ts,
 * truncateFootMargin). When the next print-shell row starts with a forced page break (a major
 * section, a "start on new page" item, a solo page, an attached pack), that page holds only the
 * running header and prints blank.
 *
 * Space at the end of a row just before a forced page break never shows, so where the measured
 * pages show such a gap, the row's trailing bottom margins are dropped. Nothing else moves. With no
 * layout (jsdom) or no gap, the print DOM is left exactly as it was.
 */
import { measurePrintPages, type PrintPagination } from './om-print-pages';

const LAST = 'data-om-spill-last';
const NEXT = 'data-om-spill-next';
/** Shell rows that start a new printed page (print CSS: page-break-before: always). */
const FORCED_ROW = 'om-major-break om-solo-page om-pack-break om-major-section'.split(' ');

type Measure = (root: HTMLElement, selector: string) => PrintPagination;

function visible(el: Element): boolean {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

/** The last visible element at the end of a cell, down its last visible children. */
function lastContent(cell: Element): Element | null {
  let at: Element | null = null;
  let kids = Array.from(cell.children);
  for (;;) {
    const next = [...kids].reverse().find(visible);
    if (!next) return at;
    at = next;
    kids = Array.from(next.children);
  }
}

/** The cell's trailing blocks whose bottom margins end the row (as truncateFootMargin collects them). */
function trailingMarginChain(cell: Element): HTMLElement[] {
  const view = cell.ownerDocument.defaultView!;
  const chain: HTMLElement[] = [];
  for (let el = cell.lastElementChild as HTMLElement | null; el; el = el.lastElementChild as HTMLElement | null) {
    const cs = view.getComputedStyle(el);
    if (cs.display === 'none') break;
    chain.push(el);
    if (parseFloat(cs.paddingBottom) > 0 || parseFloat(cs.borderBottomWidth) > 0) break;
    if (cs.display !== 'block' && cs.display !== 'table' && cs.display !== 'flow-root') break;
  }
  return chain.filter((el) => (parseFloat(view.getComputedStyle(el).marginBottom) || 0) > 0);
}

/**
 * Drop the trailing bottom margins of each shell row whose margin alone would fill a page before
 * the next row's forced page break. Returns the rows changed.
 */
export function collapseSpillBeforeBreaks(root: HTMLElement, measure: Measure = measurePrintPages): HTMLTableRowElement[] {
  if (!visible(root)) return [];
  const pairs: [HTMLTableRowElement, Element, HTMLTableRowElement][] = [];
  root.querySelectorAll<HTMLTableRowElement>('table.om-print-shell > tbody > tr').forEach((row) => {
    const next = row.nextElementSibling as HTMLTableRowElement | null;
    if (!next || !FORCED_ROW.some((c) => next.classList.contains(c))) return;
    const cell = row.cells[row.cells.length - 1];
    const last = cell && trailingMarginChain(cell).length ? lastContent(cell) : null;
    if (last) pairs.push([row, last, next]);
  });
  if (!pairs.length) return [];
  pairs.forEach(([, last, next], i) => {
    last.setAttribute(LAST, String(i));
    next.setAttribute(NEXT, String(i));
  });
  let pages: Map<Element, number>;
  let split: Element[];
  try {
    ({ pages, split } = measure(root, `[${LAST}],[${NEXT}]`));
  } finally {
    pairs.forEach(([, last, next]) => {
      last.removeAttribute(LAST);
      next.removeAttribute(NEXT);
    });
  }
  const changed: HTMLTableRowElement[] = [];
  pairs.forEach(([row, last, next]) => {
    const a = pages.get(last);
    const b = pages.get(next);
    // The forced break already starts a page; a page between the two is the margin's own.
    if (a == null || b == null || b - a < 2 || split.includes(last)) return;
    trailingMarginChain(row.cells[row.cells.length - 1]).forEach((el) => el.style.setProperty('margin-bottom', '0', 'important'));
    changed.push(row);
  });
  return changed;
}
