import { describe, expect, it } from 'vitest';
import type { DocumentRegisterEntry } from '@/domain/types';
import { formatRevisionTag } from '@/domain/document-number';
import { buildRegisterCsv, registerCsvBlob } from '@/lib/register-csv';

function entry(over: Partial<DocumentRegisterEntry>): DocumentRegisterEntry {
  return {
    id: 'x',
    documentNumber: 'MCI–TRT-0000544-OMM-REV0',
    baseKey: 'k',
    projectType: 'TRT',
    projectTypeName: 'Treatment',
    projectNumber: '0000544',
    client: 'Acme "North", Inc',
    description: 'Line one, with comma',
    category: 'om',
    docType: 'OMM',
    docTypeName: 'O&M Manual',
    revision: '0',
    revisionType: 'IFC',
    revisionLabel: 'Rev 0',
    status: 'Current',
    supersededBy: null,
    createdBy: null,
    createdAt: '2026-10-22T15:00:00.000Z',
    updatedAt: '2026-10-22T15:00:00.000Z',
    ...over,
  } as DocumentRegisterEntry;
}

// Verbatim copy of the string build in DocumentNumberGenerator exportCSV() on main @5e593ca.
function mainCsv(register: DocumentRegisterEntry[]): string {
  const headers = [
    'Document Number', 'Status', 'Project Type', 'Project Number', 'Client', 'Description',
    'Category', 'Doc Type', 'Revision', 'Created By', 'Created',
  ];
  const rows = register.map((r) => [
    r.documentNumber, r.status, r.projectType, r.projectNumber, r.client, r.description,
    { eng: 'Engineering', proc: 'Procedure', om: 'O&M' }[r.category] || r.category,
    `${r.docType} - ${r.docTypeName}`, formatRevisionTag(r.revision), r.createdBy || '', r.createdAt,
  ]);
  let csv = headers.join(',') + '\n';
  rows.forEach((row) => {
    csv += row.map((cell) => `"${String(cell || '').replace(/"/g, '""')}"`).join(',') + '\n';
  });
  return csv;
}

const register = [
  entry({}),
  entry({ id: 'y', documentNumber: 'MCI-PS-9999997-FLX-OMM-REV0', category: 'eng', createdBy: 'a@b.c' }),
];

async function bytes(): Promise<Uint8Array> {
  return new Uint8Array(await registerCsvBlob(register).arrayBuffer());
}

describe('register CSV export (Excel UTF-8)', () => {
  it('starts with the UTF-8 BOM EF BB BF and declares utf-8', async () => {
    const b = await bytes();
    expect(Array.from(b.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    expect(registerCsvBlob(register).type).toBe('text/csv;charset=utf-8');
  });

  it('keeps the en dash (E2 80 93) and the hyphen (2D) in MCI–TRT-0000544', async () => {
    const b = await bytes();
    const want = Array.from(new TextEncoder().encode('MCI–TRT-0000544'));
    expect(want.slice(3, 6)).toEqual([0xe2, 0x80, 0x93]);
    expect(want[9]).toBe(0x2d);
    const hay = Array.from(b);
    const at = hay.findIndex((_, i) => want.every((v, j) => hay[i + j] === v));
    expect(at).toBeGreaterThan(3);
  });

  it('after the BOM, bytes equal the main string build (header, quoting, LF)', async () => {
    const b = await bytes();
    const main = new TextEncoder().encode(mainCsv(register));
    expect(Array.from(b.slice(3))).toEqual(Array.from(main));
    expect(buildRegisterCsv(register)).toBe(mainCsv(register));
    const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(b);
    expect(text.startsWith('\uFEFFDocument Number,Status,')).toBe(true);
    expect(text).toContain('"Acme ""North"", Inc"');
    expect(text.includes('\r')).toBe(false);
  });
});
