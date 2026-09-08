/**
 * Sections 6–10 attachment indexes — printed FTX TOC (10 majors).
 * Page column is X for Acrobat after pack merge.
 * Title blank so the major heading is the only section title.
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

export function createS6AttachmentIndex(): SectionTable {
  return attachmentIndex([
    'SIMFLOW VERTICAL TURBINE PUMP',
    'VERTICAL HOLLOW SHAFT MOTOR DATA',
    'VERTICAL HOLLOW SHAFT O&M MANUAL',
    'GRUNDFOS 45S50-9 MOTOR DATA',
    'GRUNDFOS SUBMERSIBLE PUMP O&M MANUAL',
    'BALDOR MOTOR O&M MANUAL',
    'CORNELL PUMPS O&M MANUAL',
    'GRUNDFOS ES PUMPS O&M MANUAL',
    'GRUNDFOS VMS PUMPS O&M MANUAL',
  ]);
}

export function createS7AttachmentIndex(): SectionTable {
  return attachmentIndex([
    'UL LISTING SHEET',
    'ISO 9001 CERTIFICATE',
    'VICTAULIC TYPE BUTTERFLY VALVE',
    'VICTAULIC VALVE O&M',
    'PIPE COUPLING',
    'LUG TYPE BUTTERFLY VALVES',
    'WAFER CHECK VALVE',
    'WAFER CHECK VALVE INSTALLATION',
    'PRESSURE RELIEF VALVE',
    'PRESSURE RELIEF VALVE O&M MANUAL',
    'WYE STRAINER',
    'WYE STRAINER O&M MANUAL',
    'VAF FILTER O&M MANUAL',
  ]);
}

/** Printed TOC §8 — Electrical & Instrumentation combined. */
export function createS8AttachmentIndex(): SectionTable {
  return attachmentIndex([
    'ELECTRICAL ENCLOSURE',
    'SURGE PROTECTION MODULE',
    'MOLDED CASE CIRCUIT BREAKERS',
    'CONTROL TRANSFORMER',
    'VARIABLE FREQUENCY DRIVES',
    'MOTOR CONTACTORS',
    'OVERLOAD RELAY',
    '24 VDC POWER SUPPLY',
    'PROGRAMMABLE LOGIC CONTROLLER, PLC',
    'TOUCH SCREEN HMI DISPLAY PANEL',
    'PUMP SPEED POTENTIOMETER',
    'SWITCHES AND INDICATOR LAMPS',
    'MINIATURE RELAYS',
    'PRESSURE GAUGE',
    'PRESSURE TRANSDUCER',
    'LIQUID LEVEL CONTROLLER',
    'LIQUID LEVEL PROBE',
    'PADDLE TYPE FLOW SENSOR O&M MANUAL',
    'ELECTROMAGNETIC FLOW SENSOR',
    'P5W3B2FAAHINABEFADQA, FLOW METER, MAG - 10IN, PROMAG W 300 DATASHEET',
    'PPS404L300MCI, PRESSURE GAUGE, 4", 1/4" NPT, 0-300 PSI, DURACHOICE',
    'PPS404L60MCI, PRESSURE GAUGE, 4", 1/4" NPT, 0-60 PSI, DURACHOICE',
  ]);
}

export function createS9AttachmentIndex(): SectionTable {
  return attachmentIndex(['MECHANICAL DRAWINGS', 'ELECTRICAL DRAWINGS']);
}

export function createS10AttachmentIndex(): SectionTable {
  return attachmentIndex([
    'A. Fertigation O&M',
    'B. Vacuum Prime O&M',
    'C. US Motor Vert O&M',
    'D. WEG W22 Electric Motor O&M',
    'E. Ebara-End Suction-3U-IOM',
    'F. Ebara-Vertical Multistage-EVMSU IOM',
    'G. ABB ACQ550 User Manual',
    'H. Dan Foss VLT Aqua Drive O&M',
  ]);
}

/** @deprecated printed TOC ends at 10; kept so old drafts with s11 do not crash. */
export function createS11AttachmentIndex(): SectionTable {
  return createS10AttachmentIndex();
}

export function createAllAttachmentIndexes(): Record<string, SectionTable> {
  return {
    s6: createS6AttachmentIndex(),
    s7: createS7AttachmentIndex(),
    s8: createS8AttachmentIndex(),
    s9: createS9AttachmentIndex(),
    s10: createS10AttachmentIndex(),
  };
}
