import type { DocumentRegisterEntry } from '@/domain/types';
import { formatRevisionTag } from '@/domain/document-number';

// UTF-8 byte order mark. Excel only reads a CSV as UTF-8 when it starts with
// this, otherwise en dashes in document numbers (MCI–TRT-…) show as mojibake.
export const UTF8_BOM = '\uFEFF';

export function buildRegisterCsv(register: DocumentRegisterEntry[]): string {
  const headers = [
    'Document Number',
    'Status',
    'Project Type',
    'Project Number',
    'Client',
    'Description',
    'Category',
    'Doc Type',
    'Revision',
    'Created By',
    'Created',
  ];
  const rows = register.map((r) => [
    r.documentNumber,
    r.status,
    r.projectType,
    r.projectNumber,
    r.client,
    r.description,
    { eng: 'Engineering', proc: 'Procedure', om: 'O&M' }[r.category] || r.category,
    `${r.docType} - ${r.docTypeName}`,
    formatRevisionTag(r.revision),
    r.createdBy || '',
    r.createdAt,
  ]);
  let csv = headers.join(',') + '\n';
  rows.forEach((row) => {
    csv += row.map((cell) => `"${String(cell || '').replace(/"/g, '""')}"`).join(',') + '\n';
  });
  return csv;
}

export function registerCsvBlob(register: DocumentRegisterEntry[]): Blob {
  return new Blob([UTF8_BOM + buildRegisterCsv(register)], { type: 'text/csv;charset=utf-8' });
}
