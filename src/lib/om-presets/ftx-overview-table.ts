

import { type SectionTable, newTableId, equalColWidths } from '@/lib/om-media';


export const OVERVIEW_TABLE_ROWS: readonly string[] = [
  'Production Requirements',
  'Inlet Pressure',
  'Discharge Pressure',
  'Station Horse Power',
  'Main Disconnect',
  'Power Requirements',
  'Exhaust Fan Requirements',
  'Skid Frame',
  'Piping',
] as const;

export const OVERVIEW_TABLE_TITLE = 'Table 1-1 – Variable Speed Pump Station Overview';


export function createOverviewSpecsTable(
  initialSpecs?: Partial<Record<string, string>>
): SectionTable {
  const headers = ['System Design', 'Specifications'];
  const rows = OVERVIEW_TABLE_ROWS.map((label) => [
    label,
    (initialSpecs && initialSpecs[label]) || '',
  ]);
  return {
    id: newTableId(),
    title: OVERVIEW_TABLE_TITLE,
    headers,
    colWidths: equalColWidths(headers.length),
    rows,
  };
}
