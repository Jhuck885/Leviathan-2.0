/**
 * Sections 6–11 attachment indexes — TOC-style title + dotted leaders + page.
 * Page column defaults to "X" for Acrobat Pro fill-in after PDF pack merge.
 * Rows are add/remove editable like a table.
 */

import { type SectionTable, newTableId } from '@/lib/om-media';

function attachmentIndex(title: string, documents: string[]): SectionTable {
  return {
    id: newTableId(),
    title,
    headers: ['Attachment / Document', 'Page'],
    colWidths: [88, 12],
    variant: 'toc',
    // X = placeholder until Acrobat pack merge assigns real page numbers
    rows: documents.map((name) => [name, 'X']),
  };
}

/** Section 6 — Pumps and Motors */
export function createS6AttachmentIndex(): SectionTable {
  return attachmentIndex('Section 6 — Attached Documentation', [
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

/** Section 7 — Mechanical Components */
export function createS7AttachmentIndex(): SectionTable {
  return attachmentIndex('Section 7 — Attached Documentation', [
    'UL LISTING SHEET',
    'ISO 9001 CERTIFICATE',
    'VICTALIC TYPE BUTTERFLY VALVE',
    'VICTALIC VALVE O&M',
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

/** Section 8 — Electrical Components */
export function createS8AttachmentIndex(): SectionTable {
  return attachmentIndex('Section 8 — Attached Documentation', [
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
  ]);
}

/** Section 9 — Instrumentation Components */
export function createS9AttachmentIndex(): SectionTable {
  return attachmentIndex('Section 9 — Attached Documentation', [
    'P5W3B2FAAHINABEFADQA, FLOW METER, MAG - 10IN, PROMAG W 300 DATASHEET',
    'PPS404L300MCI, PRESSURE GAUGE, 4", 1/4" NPT, 0-300 PSI, DURACHOICE',
    'PPS404L60MCI, PRESSURE GAUGE, 4", 1/4" NPT, 0-60 PSI, DURACHOICE',
  ]);
}

/** Section 10 — Mechanical and Electrical Drawings */
export function createS10AttachmentIndex(): SectionTable {
  return attachmentIndex('Section 10 — Attached Documentation', [
    'MECHANICAL DRAWINGS',
    'ELECTRICAL DRAWINGS',
  ]);
}

/** Section 11 — Appendix */
export function createS11AttachmentIndex(): SectionTable {
  return attachmentIndex('Section 11 — Appendix', [
    'Appendix A: Fertigation O&M',
    'Appendix B: Vacuum Prime O&M',
    'Appendix C: Placeholder IOM',
    'Appendix D: WEG W22 Electric Motor O&M',
    'Appendix E: Ebara End Suction 3U IOM',
    'Appendix F: Ebara Vertical Multistage EVMSU',
  ]);
}

/** All section 6–11 attachment indexes keyed by field id. */
export function createAllAttachmentIndexes(): Record<string, SectionTable> {
  return {
    s6: createS6AttachmentIndex(),
    s7: createS7AttachmentIndex(),
    s8: createS8AttachmentIndex(),
    s9: createS9AttachmentIndex(),
    s10: createS10AttachmentIndex(),
    s11: createS11AttachmentIndex(),
  };
}
