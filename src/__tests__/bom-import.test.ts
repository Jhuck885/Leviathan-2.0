import { describe, expect, it } from 'vitest';
import {
  BOM_MAX_ROWS,
  detectBomFileType,
  mapHeaders,
  normalizeProjectNumber,
  parseCsv,
  validateBomRows,
} from '@/lib/bom-import';

describe('parseCsv', () => {
  it('handles quotes, escaped quotes, commas, CRLF and a BOM', () => {
    const csv = '\uFEFFManufacturer,Part Number,Description,Qty\r\nABB,"ACS-880","Drive, 50 HP ""VFD""",2\r\n';
    expect(parseCsv(csv)).toEqual([
      ['Manufacturer', 'Part Number', 'Description', 'Qty'],
      ['ABB', 'ACS-880', 'Drive, 50 HP "VFD"', '2'],
    ]);
  });
});

describe('mapHeaders', () => {
  it('accepts common aliases in any order and reports missing required columns', () => {
    expect(mapHeaders(['Qty', 'MFR', 'Model #', 'Desc', 'Tag No.']).missing).toEqual([]);
    expect(mapHeaders(['Manufacturer', 'Description']).missing).toEqual(['partNumber', 'quantity']);
  });
});

describe('validateBomRows', () => {
  const header = ['Manufacturer', 'Part Number', 'Description', 'Quantity', 'Tag', 'Section'];

  it('returns trimmed components with row numbers, skipping blank lines', () => {
    const r = validateBomRows([header, [' ABB ', 'ACS880', 'VFD', '2', 'VFD-1', '4.2'], ['', '', '', ''], ['Grundfos', 'CR 10', 'Pump', 1, '', '']]);
    expect(r.errors).toEqual([]);
    expect(r.components).toEqual([
      { manufacturer: 'ABB', partNumber: 'ACS880', description: 'VFD', quantity: 2, tag: 'VFD-1', section: '4.2', rowNumber: 2 },
      { manufacturer: 'Grundfos', partNumber: 'CR 10', description: 'Pump', quantity: 1, tag: null, section: null, rowNumber: 4 },
    ]);
  });

  it('reports each invalid row with its row number', () => {
    const r = validateBomRows([header, ['', 'X', 'Y', '1'], ['A', 'B', 'C', '1.5'], ['A', 'B', 'C', '0'], ['A', 'B', 'C', 'two']]);
    expect(r.components).toEqual([]);
    expect(r.errors.map((e) => e.rowNumber)).toEqual([2, 3, 4, 5]);
    expect(r.errors[0].message).toMatch(/manufacturer is required/);
    expect(r.errors[1].message).toMatch(/whole number/);
    expect(r.errors[2].message).toMatch(/quantity must be 1/);
  });

  it('rejects files with missing columns, no rows, or too many rows', () => {
    expect(validateBomRows([['Manufacturer']]).errors[0].message).toMatch(/Missing required column/);
    expect(validateBomRows([]).errors[0].message).toMatch(/empty/);
    expect(validateBomRows([header]).errors[0].message).toMatch(/No component rows/);
    const many = Array.from({ length: BOM_MAX_ROWS + 1 }, () => ['A', 'B', 'C', '1']);
    expect(validateBomRows([header, ...many]).errors[0].message).toMatch(/Too many rows/);
  });

  it('accepts thousands separators and whole-number floats from spreadsheets', () => {
    const r = validateBomRows([header, ['A', 'B', 'C', '1,200'], ['A', 'B', 'C', 3]]);
    expect(r.components.map((c) => c.quantity)).toEqual([1200, 3]);
  });
});

describe('helpers', () => {
  it('validates project numbers and file types', () => {
    expect(normalizeProjectNumber(' 12345 ')).toBe('12345');
    expect(normalizeProjectNumber('../etc')).toBeNull();
    expect(normalizeProjectNumber('')).toBeNull();
    expect(detectBomFileType('List.XLSX')).toBe('xlsx');
    expect(detectBomFileType('list.csv')).toBe('csv');
    expect(detectBomFileType('list.xls')).toBeNull();
  });
});
