/** Sections 6–11 attachment indexes — Pump Station Housing Unit (VSS 0001011). */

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

export function createHousingAttachmentIndexes(): Record<string, SectionTable> {
  return {
    s6: attachmentIndex([
      'SIMFLOW VERTICAL TURBINE PUMP',
      'VERTICAL HOLLOW SHAFT MOTOR DATA',
      'VERTICAL HOLLOW SHAFT O&M MANUAL',
      'GRUNDFOS 45S50-9 MOTOR DATA',
      'GRUNDFOS SUBMERSIBLE PUMP O&M MANUAL',
      'BALDOR MOTOR O&M MANUAL',
      'CORNELL PUMPS O&M MANUAL',
      'GRUNDFOS ES PUMPS O&M MANUAL',
      'GRUNDFOS VMS PUMPS O&M MANUAL',
    ]),
    s7: attachmentIndex([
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
    ]),
    s8: attachmentIndex([
      'ELECTRICAL ENCLOSURE',
      'SURGE PROTECTION MODULE',
      'MOLDED CASE CIRCUIT BREAKERS',
      'CONTROL TRANSFORMER',
      'VARIABLE FREQUENCY DRIVES',
      'MOTOR CONTACTORS',
      'OVERLOAD RELAY',
      '24 VDC POWER SUPPLY',
      'PROGRAMMABLE LOGIC CONTROLLER, PLC',
      'PUMP SPEED POTENTIOMETER',
      'SWITCHES AND INDICATOR LAMPS',
      'MINIATURE RELAYS',
      'PRESSURE GAUGE',
      'PRESSURE TRANSDUCER',
      'LIQUID LEVEL CONTROLLER',
      'LIQUID LEVEL PROBE',
      'PADDLE TYPE FLOW SENSOR O&M MANUAL',
      'ELECTROMAGNETIC FLOW SENSOR',
    ]),
    s9: attachmentIndex([
      'P5W3B2FAAHINABEFADQA, FLOW METER, MAG - 10IN, PROMAG W 300 DATASHEET',
      'PPS404L300MCI, PRESSURE GAUGE, 4", 1/4" NPT, 0-300 PSI, DURACHOICE',
      'PPS404L60MCI, PRESSURE GAUGE, 4", 1/4" NPT, 0-60 PSI, DURACHOICE',
    ]),
    s10: attachmentIndex(['P&ID', 'MECHANICAL DRAWINGS', 'ELECTRICAL DRAWINGS']),
    s11: attachmentIndex(['Appendix A: Fertigation O&M', 'Appendix B: Vacuum Prime O&M']),
  };
}
