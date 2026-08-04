/**
 * Section 1.4 — Table 1-1 Variable Speed Pump Station Overview
 * Row labels are fixed (Flowtronex standard). Specification cells are project-dynamic.
 */

import { type SectionTable, newTableId, equalColWidths } from '@/lib/om-media';

/** Fixed left-column labels for Table 1-1 */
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

/**
 * Seed an editable overview specs table for Section 1.4.
 * Specs column starts blank (or with soft placeholders) for project fill-in.
 */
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
