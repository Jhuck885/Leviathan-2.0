import type { SectionTable } from './om-media';

/** A cell merged with the `rows - 1` cells below it in its column (vertical merge). */
export type TableMerge = { row: number; col: number; rows: number };

const key = (r: number, c: number) => `${r}:${c}`;

function isDataRow(tbl: SectionTable, r: number): boolean {
  const k = (tbl.rowKinds || [])[r];
  return k !== 'header' && k !== 'title';
}

/**
 * The table's merges that can print: inside the table, at least two rows, data rows only (a span
 * stops before a title or header row) and not overlapping an earlier merge.
 */
export function normalizedMerges(tbl: SectionTable): TableMerge[] {
  if (!Array.isArray(tbl.merges) || !tbl.merges.length) return [];
  const cols = Math.max(tbl.headers.length, 1);
  const taken = new Set<string>();
  const out: TableMerge[] = [];
  [...tbl.merges]
    .filter((m) => m && Number.isInteger(m.row) && Number.isInteger(m.col) && Number.isInteger(m.rows))
    .sort((a, b) => a.row - b.row || a.col - b.col)
    .forEach((m) => {
      if (m.row < 0 || m.col < 0 || m.col >= cols || m.row >= tbl.rows.length || !isDataRow(tbl, m.row)) return;
      let rows = 1;
      while (rows < m.rows && m.row + rows < tbl.rows.length && isDataRow(tbl, m.row + rows)) rows += 1;
      if (rows < 2) return;
      for (let r = m.row; r < m.row + rows; r += 1) if (taken.has(key(r, m.col))) return;
      for (let r = m.row; r < m.row + rows; r += 1) taken.add(key(r, m.col));
      out.push({ row: m.row, col: m.col, rows });
    });
  return out;
}

export type MergeLayout = {
  /** Row span of each merged cell, by "row:col". */
  span: Map<string, number>;
  /** Cells under a merged cell; they are not drawn. */
  covered: Set<string>;
};

/** Null when the table has no merges, so tables without them render exactly as before. */
export function tableMergeLayout(tbl: SectionTable): MergeLayout | null {
  const merges = normalizedMerges(tbl);
  if (!merges.length) return null;
  const span = new Map<string, number>();
  const covered = new Set<string>();
  merges.forEach((m) => {
    span.set(key(m.row, m.col), m.rows);
    for (let r = m.row + 1; r < m.row + m.rows; r += 1) covered.add(key(r, m.col));
  });
  return { span, covered };
}

function withMerges(tbl: SectionTable, merges: TableMerge[]): SectionTable {
  const next: SectionTable = { ...tbl };
  const kept = merges.filter((m) => m.rows >= 2).sort((a, b) => a.row - b.row || a.col - b.col);
  if (kept.length) next.merges = kept;
  else delete next.merges;
  return next;
}

/** The cell under a cell's span, when it is an empty data cell (or the empty top of another merge). */
function belowCell(tbl: SectionTable, r: number, c: number): { row: number; rows: number } | null {
  const layout = tableMergeLayout(tbl);
  if (layout?.covered.has(key(r, c)) || !isDataRow(tbl, r)) return null;
  const below = r + (layout?.span.get(key(r, c)) || 1);
  if (below >= tbl.rows.length || !isDataRow(tbl, below)) return null;
  if (((tbl.rows[below] || [])[c] || '').trim()) return null;
  return { row: below, rows: layout?.span.get(key(below, c)) || 1 };
}

export function canMergeDown(tbl: SectionTable, r: number, c: number): boolean {
  return !!belowCell(tbl, r, c);
}

/** Merge a cell with the empty cell below its span. */
export function mergeDown(tbl: SectionTable, r: number, c: number): SectionTable {
  const below = belowCell(tbl, r, c);
  if (!below) return tbl;
  const merges = normalizedMerges(tbl);
  const own = merges.find((m) => m.row === r && m.col === c)?.rows || 1;
  const rest = merges.filter((m) => !(m.col === c && (m.row === r || m.row === below.row)));
  return withMerges(tbl, [...rest, { row: r, col: c, rows: own + below.rows }]);
}

export function isMergedCell(tbl: SectionTable, r: number, c: number): boolean {
  return !!tableMergeLayout(tbl)?.span.has(key(r, c));
}

export function unmergeCell(tbl: SectionTable, r: number, c: number): SectionTable {
  if (!isMergedCell(tbl, r, c)) return tbl;
  return withMerges(tbl, normalizedMerges(tbl).filter((m) => !(m.row === r && m.col === c)));
}

/**
 * Before row `i` is deleted: a span over it gets one row shorter, and a merged cell on that row
 * hands its text and alignment to the row below, which becomes the top of the span. Merges are
 * returned in the row numbers after the delete; the caller removes the row.
 */
export function mergesForRowDelete(tbl: SectionTable, i: number): SectionTable {
  if (!tbl.merges) return tbl;
  const rows = tbl.rows.map((row) => row.slice());
  const align = tbl.cellAlign ? tbl.cellAlign.map((row) => (row || []).slice()) : undefined;
  const merges = normalizedMerges(tbl).map((m) => {
    if (i < m.row) return { ...m, row: m.row - 1 };
    if (i === m.row) {
      if (rows[i + 1]) {
        rows[i + 1][m.col] = (rows[i] || [])[m.col] || '';
        const a = align?.[i]?.[m.col];
        if (align && (a || align[i + 1]?.[m.col])) {
          align[i + 1] = align[i + 1] || [];
          align[i + 1][m.col] = a === 'center' || a === 'right' ? a : 'left';
        }
      }
      return { ...m, rows: m.rows - 1 };
    }
    if (i < m.row + m.rows) return { ...m, rows: m.rows - 1 };
    return m;
  });
  return withMerges({ ...tbl, rows, ...(align ? { cellAlign: align } : {}) }, merges);
}

/**
 * After rows `a` and `a + 1` swapped: inside one span the merged cell stays where it is (its column
 * is swapped back); a move across the edge of a span unmerges that span.
 */
export function mergesForRowSwap(tbl: SectionTable, a: number): SectionTable {
  if (!tbl.merges) return tbl;
  const b = a + 1;
  const rows = tbl.rows.map((row) => row.slice());
  const align = tbl.cellAlign ? tbl.cellAlign.map((row) => (row || []).slice()) : undefined;
  const inside = (m: TableMerge, r: number) => r >= m.row && r < m.row + m.rows;
  const merges = normalizedMerges(tbl).filter((m) => {
    const ia = inside(m, a);
    const ib = inside(m, b);
    if (ia && ib) {
      const t = rows[a][m.col];
      rows[a][m.col] = rows[b][m.col];
      rows[b][m.col] = t;
      if (align && align[a] && align[b]) {
        const x = align[a][m.col];
        align[a][m.col] = align[b][m.col];
        align[b][m.col] = x;
      }
      return true;
    }
    return !ia && !ib;
  });
  return withMerges({ ...tbl, rows, ...(align ? { cellAlign: align } : {}) }, merges);
}

/** After column `k` is deleted: its merges go, merges to its right move one column left. */
export function mergesForColumnDelete(tbl: SectionTable, k: number): SectionTable {
  if (!tbl.merges) return tbl;
  return withMerges(
    tbl,
    normalizedMerges(tbl)
      .filter((m) => m.col !== k)
      .map((m) => (m.col > k ? { ...m, col: m.col - 1 } : m))
  );
}
