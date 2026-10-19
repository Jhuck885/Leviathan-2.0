import { describe, expect, it } from 'vitest';
import { alignTableColumn, setTableCellAlign, syncedRowKinds, tableCellAlign, type SectionTable } from '@/lib/om-media';

/** The per-cell path the builder uses (setCellAlign calls setTableCellAlign), applied to each body cell in turn. */
const setCell = setTableCellAlign;
function oneByOne(t: SectionTable, ci: number, align: 'left' | 'center' | 'right'): SectionTable {
  const kinds = syncedRowKinds(t);
  return t.rows.reduce((acc, _, r) => (kinds[r] === 'header' || kinds[r] === 'title' ? acc : setCell(acc, r, ci, align)), t);
}

const base: SectionTable = {
  id: 't',
  title: 'T',
  headers: ['A', 'B', 'C'],
  colWidths: [34, 33, 33],
  rows: [['Proc', '', ''], ['a', 'b', 'c'], ['d', 'e', 'f'], ['Title', '', ''], ['g', 'h', 'i']],
  rowKinds: ['header', 'data', 'data', 'title', 'data'],
  variant: 'grid',
} as SectionTable;

describe('alignTableColumn', () => {
  it.each(['left', 'center', 'right'] as const)('matches aligning each body cell one by one (%s)', (a) => {
    for (const ci of [0, 1, 2]) {
      expect(alignTableColumn(base, ci, a)).toEqual(oneByOne(base, ci, a));
      const mixed = setCell(setCell(base, 2, 0, 'right'), 4, 2, 'center');
      expect(alignTableColumn(mixed, ci, a)).toEqual(oneByOne(mixed, ci, a));
    }
  });

  it('left on an all-left table stores nothing, like the per-cell path', () => {
    expect(alignTableColumn(base, 1, 'left').cellAlign).toBeUndefined();
    expect(JSON.stringify(alignTableColumn(base, 1, 'left'))).toBe(JSON.stringify(oneByOne(base, 1, 'left')));
  });
});

describe('setTableCellAlign', () => {
  it('sets one cell and keeps the rest', () => {
    const t = setTableCellAlign(base, 1, 2, 'right');
    expect(tableCellAlign(t, 1, 2)).toBe('right');
    expect(tableCellAlign(t, 1, 1)).toBe('left');
    expect(tableCellAlign(t, 2, 2)).toBe('left');
  });

  it('stores nothing when every cell ends up left', () => {
    const t = setTableCellAlign(setTableCellAlign(base, 1, 0, 'center'), 1, 0, 'left');
    expect(t.cellAlign).toBeUndefined();
  });

  it('leaves the table as is for a row that does not exist', () => {
    expect(setTableCellAlign(base, 9, 0, 'center')).toBe(base);
  });
});
