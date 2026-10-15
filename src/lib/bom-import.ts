/**
 * Component list (BOM) import: turns CSV/XLSX rows into validated component records.
 * Pure functions only, so they run in tests without a database.
 */

export const BOM_MAX_ROWS = 2000;
export const BOM_MAX_FILE_BYTES = 2 * 1024 * 1024;
export const BOM_MAX_QUANTITY = 1_000_000;
const MAX_TEXT = 500;

export type BomField = 'manufacturer' | 'partNumber' | 'description' | 'quantity' | 'tag' | 'section';

export interface BomComponent {
  manufacturer: string;
  partNumber: string;
  description: string;
  quantity: number;
  tag: string | null;
  section: string | null;
  /** 1-based row in the source sheet, header = row 1. */
  rowNumber: number;
}

export interface BomRowError {
  rowNumber: number;
  message: string;
}

export interface BomParseResult {
  components: BomComponent[];
  errors: BomRowError[];
}

const HEADER_ALIASES: Record<BomField, string[]> = {
  manufacturer: ['manufacturer', 'mfr', 'mfg', 'make', 'vendor', 'brand'],
  partNumber: ['partnumber', 'part', 'partno', 'pn', 'model', 'modelnumber', 'catalognumber', 'catalog', 'catno'],
  description: ['description', 'desc', 'item', 'itemdescription'],
  quantity: ['quantity', 'qty', 'count', 'qnty'],
  tag: ['tag', 'tagnumber', 'tagno', 'itemtag', 'designation'],
  section: ['section', 'omsection', 'specsection'],
};

const REQUIRED: BomField[] = ['manufacturer', 'partNumber', 'description', 'quantity'];

function headerKey(h: unknown): string {
  return String(h ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Map header cells to fields. Returns the column index per field, or the missing required fields. */
export function mapHeaders(header: unknown[]): { map: Partial<Record<BomField, number>>; missing: BomField[] } {
  const map: Partial<Record<BomField, number>> = {};
  header.forEach((cell, i) => {
    const key = headerKey(cell);
    for (const field of Object.keys(HEADER_ALIASES) as BomField[]) {
      if (map[field] === undefined && HEADER_ALIASES[field].includes(key)) map[field] = i;
    }
  });
  return { map, missing: REQUIRED.filter((f) => map[f] === undefined) };
}

/** Minimal RFC 4180 CSV parser: quoted fields, escaped quotes, CRLF/LF, optional BOM. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const s = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function text(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).trim();
}

function parseQuantity(v: unknown): number | null {
  const s = typeof v === 'number' ? String(v) : text(v).replace(/,/g, '');
  if (!/^\d+(\.0+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) ? n : null;
}

/** Validate sheet rows (first row = header) into components plus per-row errors. */
export function validateBomRows(rows: unknown[][]): BomParseResult {
  const errors: BomRowError[] = [];
  const components: BomComponent[] = [];
  if (!rows.length) return { components, errors: [{ rowNumber: 0, message: 'The file is empty.' }] };

  const { map, missing } = mapHeaders(rows[0]);
  if (missing.length) {
    return {
      components,
      errors: [{ rowNumber: 1, message: `Missing required column(s): ${missing.join(', ')}.` }],
    };
  }

  const dataRows = rows.length - 1;
  if (dataRows > BOM_MAX_ROWS) {
    return { components, errors: [{ rowNumber: 0, message: `Too many rows (${dataRows}); the limit is ${BOM_MAX_ROWS}.` }] };
  }

  const cell = (r: unknown[], f: BomField) => (map[f] === undefined ? undefined : r[map[f]!]);

  rows.slice(1).forEach((r, i) => {
    const rowNumber = i + 2;
    if (r.every((c) => text(c) === '')) return; // skip blank lines

    const manufacturer = text(cell(r, 'manufacturer'));
    const partNumber = text(cell(r, 'partNumber'));
    const description = text(cell(r, 'description'));
    const quantity = parseQuantity(cell(r, 'quantity'));
    const tag = text(cell(r, 'tag')) || null;
    const section = text(cell(r, 'section')) || null;

    const problems: string[] = [];
    if (!manufacturer) problems.push('manufacturer is required');
    if (!partNumber) problems.push('part number is required');
    if (!description) problems.push('description is required');
    if (quantity === null) problems.push('quantity must be a whole number');
    else if (quantity < 1 || quantity > BOM_MAX_QUANTITY) problems.push(`quantity must be 1–${BOM_MAX_QUANTITY}`);
    for (const [name, v] of [['manufacturer', manufacturer], ['part number', partNumber], ['description', description], ['tag', tag], ['section', section]] as const) {
      if (v && v.length > MAX_TEXT) problems.push(`${name} is longer than ${MAX_TEXT} characters`);
    }

    if (problems.length) errors.push({ rowNumber, message: problems.join('; ') });
    else components.push({ manufacturer, partNumber, description, quantity: quantity!, tag, section, rowNumber });
  });

  if (!components.length && !errors.length) errors.push({ rowNumber: 0, message: 'No component rows found.' });
  return { components, errors };
}

/** Project numbers as used in document numbers: letters, digits, dot, dash, underscore. */
export function normalizeProjectNumber(raw: unknown): string | null {
  const s = text(raw);
  return /^[A-Za-z0-9._-]{1,40}$/.test(s) ? s : null;
}

export function detectBomFileType(name: string): 'csv' | 'xlsx' | null {
  const n = name.toLowerCase();
  if (n.endsWith('.csv')) return 'csv';
  if (n.endsWith('.xlsx')) return 'xlsx';
  return null;
}
