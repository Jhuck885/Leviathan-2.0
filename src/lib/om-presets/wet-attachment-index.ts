/**
 * WET (MCI–TRT) pack attachment indexes — Sections 7–11.
 * Section 6 is Troubleshooting (body), not a pack.
 * Same TOC dotted-leader pattern as Flowtronex; rows editable in builder.
 */

import { type SectionTable, newTableId } from '@/lib/om-media';

function attachmentIndex(title: string, documents: string[]): SectionTable {
  return {
    id: newTableId(),
    title,
    headers: ['Attachment / Document', 'Page'],
    colWidths: [88, 12],
    variant: 'toc',
    rows: documents.map((name) => [name, 'X']),
  };
}

export function createWetS7AttachmentIndex(): SectionTable {
  return attachmentIndex('Section 7 — Pump and Motors', [
    'HIGH PRESSURE PUMP DATA',
    'HIGH PRESSURE PUMP O&M MANUAL',
    'MOTOR DATA SHEETS',
    'MOTOR O&M MANUAL',
    'ENERGY RECOVERY TURBOCHARGER DATA',
  ]);
}

export function createWetS8AttachmentIndex(): SectionTable {
  return attachmentIndex('Section 8 — Mechanical Components', [
    'VALVES AND ACTUATORS',
    'CARTRIDGE / BAG FILTERS',
    'PRESSURE VESSELS',
    'PIPING COMPONENTS O&M',
  ]);
}

export function createWetS9AttachmentIndex(): SectionTable {
  return attachmentIndex('Section 9 — Electrical Components', [
    'ELECTRICAL ENCLOSURE',
    'CIRCUIT BREAKERS / DISCONNECTS',
    'VARIABLE FREQUENCY DRIVES',
    'PLC / CONTROL HARDWARE',
    'POWER SUPPLIES',
  ]);
}

export function createWetS10AttachmentIndex(): SectionTable {
  return attachmentIndex('Section 10 — Instrumentation', [
    'FLOW METERS',
    'PRESSURE TRANSMITTERS / GAUGES',
    'LEVEL INSTRUMENTS',
    'CONDUCTIVITY / WATER QUALITY SENSORS',
  ]);
}

export function createWetS11AttachmentIndex(): SectionTable {
  return attachmentIndex('Section 11 — Mechanical and Electrical Drawings', [
    'PROCESS / MECHANICAL DRAWINGS',
    'ELECTRICAL / CONTROL DRAWINGS',
    'P&ID',
  ]);
}

/** Field ids s7–s11 match WET_FIXED pack majors. */
export function createAllWetAttachmentIndexes(): Record<string, SectionTable> {
  return {
    s7: createWetS7AttachmentIndex(),
    s8: createWetS8AttachmentIndex(),
    s9: createWetS9AttachmentIndex(),
    s10: createWetS10AttachmentIndex(),
    s11: createWetS11AttachmentIndex(),
  };
}
