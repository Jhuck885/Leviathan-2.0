/**
 * WET (MCI–TRT) Sections 6–11 attachment indexes.
 * Same TOC dotted-leader pattern as Flowtronex; row titles start generic for
 * treatment (RO / UF / filtration) — replace with project-specific packs.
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

export function createWetS6AttachmentIndex(): SectionTable {
  return attachmentIndex('Section 6 — Attached Documentation', [
    'PROCESS PUMP DATA',
    'PROCESS PUMP O&M MANUAL',
    'MOTOR DATA SHEETS',
    'MOTOR O&M MANUAL',
  ]);
}

export function createWetS7AttachmentIndex(): SectionTable {
  return attachmentIndex('Section 7 — Attached Documentation', [
    'VALVES AND ACTUATORS',
    'STRAINERS / FILTERS',
    'PRESSURE RELIEF / SAFETY DEVICES',
    'PIPING COMPONENTS O&M',
  ]);
}

export function createWetS8AttachmentIndex(): SectionTable {
  return attachmentIndex('Section 8 — Attached Documentation', [
    'ELECTRICAL ENCLOSURE',
    'CIRCUIT BREAKERS / DISCONNECTS',
    'VARIABLE FREQUENCY DRIVES',
    'PLC / CONTROL HARDWARE',
    'POWER SUPPLIES',
  ]);
}

export function createWetS9AttachmentIndex(): SectionTable {
  return attachmentIndex('Section 9 — Attached Documentation', [
    'FLOW METERS',
    'PRESSURE TRANSMITTERS / GAUGES',
    'LEVEL INSTRUMENTS',
    'ANALYZERS / WATER QUALITY SENSORS',
  ]);
}

export function createWetS10AttachmentIndex(): SectionTable {
  return attachmentIndex('Section 10 — Attached Documentation', [
    'PROCESS / MECHANICAL DRAWINGS',
    'ELECTRICAL / CONTROL DRAWINGS',
    'P&ID',
  ]);
}

export function createWetS11AttachmentIndex(): SectionTable {
  return attachmentIndex('Section 11 — Appendix', [
    'Appendix A: Vendor Data',
    'Appendix B: Certificates',
    'Appendix C: Spare Parts',
  ]);
}

export function createAllWetAttachmentIndexes(): Record<string, SectionTable> {
  return {
    s6: createWetS6AttachmentIndex(),
    s7: createWetS7AttachmentIndex(),
    s8: createWetS8AttachmentIndex(),
    s9: createWetS9AttachmentIndex(),
    s10: createWetS10AttachmentIndex(),
    s11: createWetS11AttachmentIndex(),
  };
}
