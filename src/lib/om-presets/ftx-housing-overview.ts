/** Pump Station Housing Unit — Table 1-1 from MCI–PS-0001011 VSS. Specs stay project-dynamic. */

import { type SectionTable, newTableId, equalColWidths } from '@/lib/om-media';

export const HOUSING_OVERVIEW_ROWS: readonly string[] = [
  'Station Model No.',
  'Zone 1 Production',
  'Zone 2 Production',
  'Zone 1 & 2 Inlet Pressure(s)',
  'Zone 1 & 2 Booster Pressure(s)',
  'Zone 1 & 2 Discharge Pressure(s)',
  'Station Horsepower',
  'Power Requirements',
  'Exhaust Fan Requirements',
] as const;

export const HOUSING_OVERVIEW_TITLE = 'Table 1-1 – Pump Station Housing Unit Overview';

export function createHousingOverviewTable(
  initialSpecs?: Partial<Record<string, string>>
): SectionTable {
  const headers = ['System Design', 'Specifications'];
  const rows = HOUSING_OVERVIEW_ROWS.map((label) => [
    label,
    (initialSpecs && initialSpecs[label]) || '',
  ]);
  return {
    id: newTableId(),
    title: HOUSING_OVERVIEW_TITLE,
    headers,
    colWidths: equalColWidths(headers.length),
    rows,
  };
}
