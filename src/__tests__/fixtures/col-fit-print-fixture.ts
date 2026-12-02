/**
 * The 5.13 RO Cleaning Log Sheet table (a narrow first column of long labels, twelve blank date
 * columns) and a table whose words all fit, drawn by the app's own table renderer for the print
 * column-fit checks.
 */
import type { SectionTable } from '@/lib/om-media';

export const RO_LOG_LABELS = [
  'Stage/Pass Cleaned',
  'TDS of Permeate Before Cleaning',
  'Feed Pressure Before Cleaning',
  'Permeate Flow Before Cleaning',
  'Chemicals Used',
  'Concentration',
  'Qty Used',
  'Qty of Water Used',
  'Temperature of Solution',
  'Condition of Cleaning Spool(s) or hoses',
  'Biological (yes/no)',
  'Cleaned Fittings (yes/no)',
  'Recirculation time (Low Flow)',
  'Color of Solution During Recirculation',
  'pH of Solution After Recirculation',
  'Adjust pH (yes/no)',
  'Soak Time',
  'Flush Time',
  'Replaced Cleaning Spools and Fittings (yes/no)',
  'Open Reject Valve (yes/no)',
  'Permeate Flow After Cleaning',
  'Feed Pressure After Cleaning',
  'Interstage Pressure After Cleaning',
  'Reject Flow After Cleaning',
  'TDS of Permeate After Cleaning',
  'Operator Initials',
];

/** The RO Cleaning Log Sheet table as the WET book stores it (13 columns, 9.5% first column). */
export function roCleaningLogTable(): SectionTable {
  return {
    id: 'tbl_ro_cleaning_log',
    title: '',
    headers: ['Date: MM/DD/YEAR', ...Array(12).fill('__/__/___')],
    variant: 'grid',
    rows: RO_LOG_LABELS.map((l) => [l, ...Array(12).fill('')]),
    rowKinds: RO_LOG_LABELS.map(() => 'data'),
    colWidths: [9.5, ...Array(11).fill(7.5), 8],
  } as SectionTable;
}

/** A table every word of which fits its column: the column fit leaves it as it is. */
export function fittingTable(): SectionTable {
  return {
    id: 'tbl_fits',
    title: 'Table 1-1 - Equipment Data',
    headers: ['Item', 'Value', 'Notes'],
    rows: [
      ['Model', 'FX-200', 'Skid mounted'],
      ['Flow', '20 gpm', 'At 77 F'],
      ['Power', '480 V', 'Three phase'],
    ],
    rowKinds: ['data', 'data', 'data'],
    colWidths: [30, 30, 40],
  } as SectionTable;
}

/** A table with an unbreakable string (a part number) longer than the whole table has room for. */
export function partNumberTable(): SectionTable {
  const pn = 'PN-' + 'X'.repeat(160);
  return {
    id: 'tbl_part_number',
    title: '',
    headers: ['Part', 'Qty'],
    rows: [[pn.replace(/-/g, ''), '1']],
    rowKinds: ['data'],
    colWidths: [50, 50],
  } as SectionTable;
}
