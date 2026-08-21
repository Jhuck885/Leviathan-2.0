/**
 * WET (MCI–TRT) pack attachment indexes — Sections 7–11.
 * Title is blank: the major heading is the only section title (same as Section 12).
 */

import { type SectionTable, newTableId } from '@/lib/om-media';

function attachmentIndex(documents: string[]): SectionTable {
  return {
    id: newTableId(),
    title: '',
    headers: ['Attachment / Document', 'Page'],
    colWidths: [88, 12],
    variant: 'toc',
    rows: documents.map((name) => [name, 'X']),
  };
}

export function createWetS7AttachmentIndex(): SectionTable {
  return attachmentIndex([
    'HIGH PRESSURE PUMP DATA',
    'HIGH PRESSURE PUMP O&M MANUAL',
    'MOTOR DATA SHEETS',
    'MOTOR O&M MANUAL',
    'ENERGY RECOVERY TURBOCHARGER DATA',
  ]);
}

export function createWetS8AttachmentIndex(): SectionTable {
  return attachmentIndex([
    'VALVES AND ACTUATORS',
    'CARTRIDGE / BAG FILTERS',
    'PRESSURE VESSELS',
    'PIPING COMPONENTS O&M',
  ]);
}

export function createWetS9AttachmentIndex(): SectionTable {
  return attachmentIndex([
    'ELECTRICAL ENCLOSURE',
    'CIRCUIT BREAKERS / DISCONNECTS',
    'VARIABLE FREQUENCY DRIVES',
    'PLC / CONTROL HARDWARE',
    'POWER SUPPLIES',
  ]);
}

export function createWetS10AttachmentIndex(): SectionTable {
  return attachmentIndex([
    'FLOW METERS',
    'PRESSURE TRANSMITTERS / GAUGES',
    'LEVEL INSTRUMENTS',
    'CONDUCTIVITY / WATER QUALITY SENSORS',
  ]);
}

export function createWetS11AttachmentIndex(): SectionTable {
  return attachmentIndex([
    'PROCESS / MECHANICAL DRAWINGS',
    'ELECTRICAL / CONTROL DRAWINGS',
    'P&ID',
  ]);
}

export function createAllWetAttachmentIndexes(): Record<string, SectionTable> {
  return {
    s7: createWetS7AttachmentIndex(),
    s8: createWetS8AttachmentIndex(),
    s9: createWetS9AttachmentIndex(),
    s10: createWetS10AttachmentIndex(),
    s11: createWetS11AttachmentIndex(),
  };
}
