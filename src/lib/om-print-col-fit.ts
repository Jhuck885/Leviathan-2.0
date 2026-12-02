import { printMediaOn, printPageBoxOf, type PrintPageBox } from './om-print-pages';

/**
 * Table columns wide enough for their longest word in print.
 *
 * Data tables print with table-layout:fixed and the column widths set in the editor, so a column
 * never grows to fit its text. When a single word is wider than its column (a long label such as
 * "Concentration" in a narrow first column), the cell CSS (overflow-wrap / word-break: break-word)
 * breaks the word between two letters. Here each such column is widened to its longest word, taking
 * the room from columns that have more than they need for their own longest word. Tables where every
 * word already fits are not touched. When the table has too little room in total, the columns that
 * still fall short get hyphens:auto (a hyphenated break) and break-word stays as the last resort.
 * A word is what Chrome's own line breaking keeps on one line (min-content), except a fill-in blank
 * (a run of underscores), which may break anywhere.
 */

const DATA_TABLE = 'table:not(.om-print-shell):not(.om-cover-frame)';
/** Rounding slack (px) so a word measured at its exact width still fits. */
const SLACK = 1;

export type ColumnFitInput = {
  /** Current column widths (px, border box). */
  widths: number[];
  /** Width (px) of the longest word in each column, 0 for an empty column. */
  word: number[];
  /** Room (px) a cell's text has in each column: column width less padding and borders. */
  room: number[];
};

/**
 * New column widths (px), or null when every longest word already fits. Columns short of their
 * longest word grow by the shortfall; the room comes from the other columns in proportion to what
 * they have beyond their own longest word, so no column drops below its own longest word.
 * When the table has too little room in total, the columns with the smallest shortfall are fitted
 * first so as many columns as possible fit their longest word, and the rest share what is left;
 * `short` lists the columns that still fall short.
 */
export function planColumnFit(input: ColumnFitInput): { widths: number[]; short: number[] } | null {
  const { widths, word, room } = input;
  const need = widths.map((_, i) => Math.max(0, word[i] + SLACK - room[i]));
  const deficit = need.reduce((a, b) => a + b, 0);
  if (deficit <= 0) return null;
  const spare = widths.map((_, i) => (need[i] > 0 ? 0 : Math.max(0, room[i] - word[i] - SLACK)));
  const spareTotal = spare.reduce((a, b) => a + b, 0);
  const lacking = need.flatMap((d, i) => (d > 0 ? [i] : []));
  if (spareTotal <= 0) return { widths: widths.slice(), short: lacking };
  const give = Math.min(deficit, spareTotal);
  const grow: number[] = widths.map(() => 0);
  let left = give;
  const short: number[] = [];
  lacking
    .slice()
    .sort((a, b) => need[a] - need[b] || a - b)
    .forEach((i) => {
      if (need[i] <= left + 1e-9) {
        grow[i] = need[i];
        left -= need[i];
      } else short.push(i);
    });
  const shortNeed = short.reduce((a, i) => a + need[i], 0);
  short.forEach((i) => {
    grow[i] = (left * need[i]) / shortNeed;
  });
  const out = widths.map((w, i) => (need[i] > 0 ? w + grow[i] : w - (spare[i] / spareTotal) * give));
  return { widths: out, short: short.sort((a, b) => a - b) };
}

const PROBE = 'om-col-fit-probe';
/** Lines in the probe break only where Chrome's own line breaking allows, never inside a word. */
const PROBE_CSS =
  `.${PROBE} { position: absolute !important; visibility: hidden !important; left: 0 !important; top: 0 !important; ` +
  'width: min-content !important; height: auto !important; margin: 0 !important; padding: 0 !important; border: 0 !important; } ' +
  `.${PROBE}, .${PROBE} * { overflow-wrap: normal !important; word-wrap: normal !important; word-break: normal !important; ` +
  'hyphens: manual !important; -webkit-hyphens: manual !important; }';

/**
 * Width (px) of the longest piece of a cell's content that cannot break: the cell's content laid out
 * at its min-content width, inside the cell so it takes the cell's font, without break-word.
 */
function longestPieceWidth(cell: HTMLElement): number {
  if (!(cell.textContent || '').trim()) return 0;
  const probe = cell.ownerDocument.createElement('div');
  probe.className = PROBE;
  Array.from(cell.childNodes).forEach((n) => probe.appendChild(n.cloneNode(true)));
  // A fill-in blank (a run of underscores, such as __/__/___) is a line to write on, not a word:
  // it may break anywhere, so it never claims a column's width.
  const walker = cell.ownerDocument.createTreeWalker(probe, 4 /* NodeFilter.SHOW_TEXT */);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = n as Text;
    if (t.data.includes('_')) t.data = t.data.replace(/_/g, '_\u200b');
  }
  cell.appendChild(probe);
  const w = probe.getBoundingClientRect().width;
  probe.remove();
  return w;
}

/** Each body or header cell that sits in one column, with that column's index (merged rows, spans counted). */
function singleColumnCells(table: HTMLTableElement): { cell: HTMLTableCellElement; col: number }[] {
  const out: { cell: HTMLTableCellElement; col: number }[] = [];
  const taken: Record<string, true> = {};
  Array.from(table.rows).forEach((row, r) => {
    if (row.closest('table') !== table) return;
    let c = 0;
    Array.from(row.cells).forEach((cell) => {
      while (taken[`${r}:${c}`]) c += 1;
      const span = Math.max(1, cell.colSpan);
      const down = Math.max(1, cell.rowSpan);
      for (let dr = 0; dr < down; dr += 1) for (let dc = 0; dc < span; dc += 1) taken[`${r + dr}:${c + dc}`] = true;
      if (span === 1) out.push({ cell, col: c });
      c += span;
    });
  });
  return out;
}

function fitTable(table: HTMLTableElement): boolean {
  const cols = Array.from(table.querySelectorAll(':scope > colgroup > col')) as HTMLTableColElement[];
  if (cols.length < 2) return false;
  const win = table.ownerDocument.defaultView!;
  const n = cols.length;
  const widths: number[] = Array(n).fill(0);
  const word: number[] = Array(n).fill(0);
  const room: number[] = Array(n).fill(Infinity);
  const cellsByCol: HTMLTableCellElement[][] = Array.from({ length: n }, () => []);
  singleColumnCells(table).forEach(({ cell, col }) => {
    if (col >= n) return;
    const cs = win.getComputedStyle(cell);
    const w = cell.getBoundingClientRect().width;
    const pad = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    widths[col] = Math.max(widths[col], w);
    room[col] = Math.min(room[col], cell.clientWidth - pad);
    word[col] = Math.max(word[col], longestPieceWidth(cell));
    cellsByCol[col].push(cell);
  });
  if (widths.some((w) => !(w > 0)) || room.some((r) => !Number.isFinite(r))) return false;
  const plan = planColumnFit({ widths, word, room });
  if (!plan) return false;
  if (plan.widths.some((w, i) => Math.abs(w - widths[i]) > 0.05)) {
    const total = plan.widths.reduce((a, b) => a + b, 0) || 1;
    plan.widths.forEach((w, i) => {
      cols[i].style.width = `${Math.round((w / total) * 100000) / 1000}%`;
    });
  }
  plan.short.forEach((i) =>
    cellsByCol[i].forEach((cell) => {
      cell.style.setProperty('hyphens', 'auto', 'important');
      cell.style.setProperty('-webkit-hyphens', 'auto', 'important');
    }),
  );
  table.setAttribute('data-om-col-fit', plan.short.length ? 'short' : '1');
  return true;
}

/**
 * Widens print table columns to their longest word, measured at the printed width of the page each
 * table lands on (the landscape page inside a landscape section). Run on the print DOM after the
 * print shells are built and the text is final, before anything measures row heights or pages.
 * Returns the tables changed.
 */
export function fitPrintTableColumns(root: HTMLElement): HTMLTableElement[] {
  const tables = Array.from(root.querySelectorAll(DATA_TABLE)) as HTMLTableElement[];
  if (!tables.length) return [];
  const doc = root.ownerDocument;
  const cache: Record<string, PrintPageBox> = {};
  const byWidth = new Map<number, HTMLTableElement[]>();
  tables.forEach((t) => {
    const w = printPageBoxOf(t, cache).width;
    byWidth.set(w, [...(byWidth.get(w) || []), t]);
  });
  const changed: HTMLTableElement[] = [];
  const restore = printMediaOn(doc);
  try {
    byWidth.forEach((group, pageWidth) => {
      // Printed width, set from a sheet so the root's own style attribute is never written.
      const width = doc.createElement('style');
      width.textContent = `#${root.id || 'om-root'} { width: ${pageWidth}px !important; max-width: none !important; } ${PROBE_CSS}`;
      (doc.head || doc.documentElement).appendChild(width);
      try {
        group.forEach((t) => {
          if (fitTable(t)) changed.push(t);
        });
      } finally {
        width.remove();
      }
    });
  } finally {
    restore();
  }
  return changed;
}
