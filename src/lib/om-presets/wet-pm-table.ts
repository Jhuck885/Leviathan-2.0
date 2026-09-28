/**
 * Official Table 5-1 for the one WET O&M (MMF+RO+PX+CIP).
 * Seeded on section 5.3. Not used by the filter-tank maintenance procedure.
 */

import { type SectionTable, newTableId, equalColWidths } from '@/lib/om-media';

export function createWetPreventiveMaintenanceTable(): SectionTable {
  const headers = ['Component', 'Preventive Maintenance Activity', 'Remarks'];
  return {
    id: newTableId(),
    title: 'Table 5-1 – Preventive Maintenance',
    headers,
    colWidths: equalColWidths(headers.length),
    rows: [
      [
        'RO Membranes',
        'Check if the membranes feed pressure increases by 20 PSI.\nCheck if salt content increases in the product water.\nCheck if the differential pressure (\u0394P) increases by 10 PSI.',
        'Clean or replace the RO membranes. For more information, see Section 5.4. For OEM information, refer to Section 8.',
      ],
      ['Pumps', 'Check the mechanical seals for leaks', 'Replace seal if leaking'],
      ['', 'Check grease levels (if applicable)', 'Refill as needed'],
      ['', 'Check oil level', 'Adjust tension'],
      ['', 'Check packing leakage', 'Adjust or replace'],
      ['', 'Check for vibration', 'Adjust alignment'],
      ['', 'Check dampeners pressure', 'Adjust or replace'],
      [
        'Pre-Filters',
        'Check if \u0394P drops.',
        'Open filter housing and inspect cartridges for damage or blockage.',
      ],
      [
        '',
        'Check the \u0394P between the filter inlet and outlet pressure reaches 10 PSI.',
        'Replace the filters. Replace the cartridges with the same ratings specified in Section 2.1.4.\nReplace the cartridges 4 times per year, regardless of pressure drops, to minimize bacterial growth.',
      ],
      [
        'Pressure Vessels',
        'Check the pressure vessel head assemblies for leakage.',
        'Replace the pressure vessel head seals if leaking occurs.',
      ],
      [
        'Chemical Injection',
        'Visually check the tank levels.',
        'Refill tank. Adjust speed or stroke of the feed pump.',
      ],
      [
        'Instruments',
        'Wipe down\nVisual inspect\nCheck for leaks\nZero and span\nClean',
        'Maintain data history log for each instrument. Keep consumables and spares in stock.',
      ],
    ],
  };
}
