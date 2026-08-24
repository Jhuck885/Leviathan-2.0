/**
 * WET (MCI–TRT) O&M section template — typical RO + Chemical Injection + Turbo Booster.
 */

import type { TocEntry, FixedSection, SectionGroup } from './om-template';

export const WET_MAJOR_SECTION_COUNT = 11;

export const WET_MAJOR_TITLES: Record<number, string> = {
  1: 'Introduction',
  2: 'System Description',
  3: 'Installation',
  4: 'Operation',
  5: 'General Maintenance',
  6: 'Troubleshooting Guide',
  7: 'Pump and Motors',
  8: 'Mechanical Components',
  9: 'Electrical Components',
  10: 'Instrumentation',
  11: 'Mechanical and Electrical Drawings',
};

export const WET_PARENT_HEADINGS: Record<string, string> = {
  '1.3': 'Safety Information',
  '2.1': 'System Components',
  '2.2': 'Auxiliary Components',
  '3.6': 'Installing Filter Material and RO Membranes',
  '4.1': 'RO Control Panel Components',
  '4.2': 'Start-Up and Shut Down',
  '5.10': 'Preservation',
};

/**
 * TOC pages = print model for the generated body (not the PLAYA sample book):
 * p1 cover, p2 revision, p3–p4 TOC, p5 Section 1. Packs 7+ print X.
 */
export const WET_OFFICIAL_TOC: readonly TocEntry[] = [
  { num: '1', title: 'Introduction', level: 1, page: 5 },
  { num: '1.1', title: 'Purpose', level: 2, page: 5 },
  { num: '1.2', title: 'Disclaimer and Limitations', level: 2, page: 5 },
  { num: '1.3', title: 'Safety Information', level: 2, page: 6 },
  { num: '1.3.1', title: 'Safety Instructions', level: 3, page: 6 },
  { num: '1.3.2', title: 'Required Safety Apparel', level: 3, page: 6 },
  { num: '1.3.3', title: 'Coupling Guards Precautions', level: 3, page: 7 },
  { num: '1.3.4', title: 'Maintenance Safety', level: 3, page: 7 },
  { num: '1.3.5', title: 'Pressure Safety', level: 3, page: 7 },
  { num: '1.3.6', title: 'Electrical Safety', level: 3, page: 8 },
  { num: '1.3.7', title: 'Chemical Safety', level: 3, page: 8 },

  { num: '2', title: 'System Description', level: 1, page: 9 },
  { num: '2.1', title: 'System Components', level: 2, page: 9 },
  { num: '2.1.1', title: 'Structural Fabrication', level: 3, page: 9 },
  { num: '2.1.2', title: 'Piping', level: 3, page: 10 },
  { num: '2.1.3', title: 'Valves', level: 3, page: 10 },
  { num: '2.1.4', title: 'Prefiltration Cartridge Filters', level: 3, page: 10 },
  { num: '2.1.5', title: 'Reverse Osmosis Membranes', level: 3, page: 10 },
  { num: '2.1.6', title: 'Pressure Vessels', level: 3, page: 10 },
  { num: '2.1.7', title: 'RO High Pressure Pump', level: 3, page: 11 },
  { num: '2.1.8', title: 'Energy Recovery Turbocharger', level: 3, page: 11 },
  { num: '2.1.9', title: 'Chemical Injection Feed System(s)', level: 3, page: 11 },
  { num: '2.1.10', title: 'System Control Center', level: 3, page: 12 },
  { num: '2.2', title: 'Auxiliary Components', level: 2, page: 12 },
  { num: '2.2.1', title: 'Flush/CIP System', level: 3, page: 12 },

  { num: '3', title: 'Installation', level: 1, page: 13 },
  { num: '3.1', title: 'Receiving the RO System', level: 2, page: 13 },
  { num: '3.2', title: 'Temporary Storage', level: 2, page: 13 },
  { num: '3.3', title: 'RO System Installation', level: 2, page: 13 },
  { num: '3.4', title: 'RO Pipe Installation', level: 2, page: 13 },
  { num: '3.5', title: 'Electrical Wiring Connections', level: 2, page: 13 },
  { num: '3.6', title: 'Installing Filter Material and RO Membranes', level: 2, page: 14 },
  { num: '3.6.1', title: 'Installing Filter Material', level: 3, page: 14 },
  { num: '3.6.2', title: 'Installing Filter Media / RO Membranes', level: 3, page: 14 },
  { num: '3.6.3', title: 'Sanitation and De-Sanitation Procedures', level: 3, page: 14 },
  { num: '3.6.4', title: 'Loading the RO Membranes', level: 3, page: 14 },

  { num: '4', title: 'Operation', level: 1, page: 15 },
  { num: '4.1', title: 'RO Control Panel Components', level: 2, page: 15 },
  { num: '4.1.1', title: 'Conductivity Sensor and Transmitter', level: 3, page: 15 },
  { num: '4.1.2', title: 'HMI Touch Screen Interface', level: 3, page: 15 },
  { num: '4.1.3', title: 'System H-O-A', level: 3, page: 15 },
  { num: '4.1.4', title: 'Alarm Reset Push Button Switch', level: 3, page: 15 },
  { num: '4.1.5', title: 'Flush/Clean Pump M-O-A Switch', level: 3, page: 15 },
  { num: '4.1.6', title: 'Feed Pump M-O-A', level: 3, page: 15 },
  { num: '4.1.7', title: 'Emergency Stop Push Button Switch', level: 3, page: 15 },
  { num: '4.1.8', title: 'Safety Devices', level: 3, page: 15 },
  { num: '4.1.9', title: 'Automation', level: 3, page: 15 },
  { num: '4.2', title: 'Start-Up and Shut Down', level: 2, page: 16 },
  { num: '4.2.1', title: 'Modes of Operation', level: 3, page: 16 },
  { num: '4.2.2', title: 'Manual Start-Up', level: 3, page: 16 },
  { num: '4.2.3', title: 'Manual Shut Down', level: 3, page: 16 },
  { num: '4.2.4', title: 'Automatic Start-Up', level: 3, page: 16 },
  { num: '4.2.5', title: 'Automatic Shut Down', level: 3, page: 16 },
  { num: '4.3', title: 'The RO System PLC Alarms', level: 2, page: 16 },

  { num: '5', title: 'General Maintenance', level: 1, page: 17 },
  { num: '5.1', title: 'Sound and Visual Checks', level: 2, page: 17 },
  { num: '5.2', title: 'Control Panel Maintenance', level: 2, page: 17 },
  { num: '5.3', title: 'Preventative Maintenance', level: 2, page: 17 },
  { num: '5.4', title: 'Reverse Osmosis Membranes Maintenance', level: 2, page: 17 },
  { num: '5.5', title: 'Instrumentation and Sensors Maintenance', level: 2, page: 17 },
  { num: '5.6', title: 'Operator Log', level: 2, page: 17 },
  { num: '5.7', title: 'Cleaning RO Membranes', level: 2, page: 18 },
  { num: '5.8', title: 'Cleaning Process', level: 2, page: 18 },
  { num: '5.9', title: 'Disinfecting Process', level: 2, page: 18 },
  { num: '5.10', title: 'Preservation', level: 2, page: 19 },
  { num: '5.10.1', title: 'Preserving Individual Membranes', level: 3, page: 19 },
  { num: '5.10.2', title: 'Clean-In-Place (CIP)', level: 3, page: 19 },
  { num: '5.10.3', title: 'CIP Procedure', level: 3, page: 19 },
  { num: '5.11', title: 'Inspection Checklist', level: 2, page: 19 },
  { num: '5.12', title: 'RO Maintenance Schedule', level: 2, page: 20 },
  { num: '5.13', title: 'RO Cleaning Log Sheet', level: 2, page: 20 },

  { num: '6', title: 'Troubleshooting Guide', level: 1, page: 22 },
  { num: '6.1', title: 'Instrumentation', level: 2, page: 22 },
  { num: '6.2', title: 'O-Ring Leakage', level: 2, page: 22 },

  { num: '7', title: 'Pump and Motors', level: 1, page: 0 },
  { num: '8', title: 'Mechanical Components', level: 1, page: 0 },
  { num: '9', title: 'Electrical Components', level: 1, page: 0 },
  { num: '10', title: 'Instrumentation', level: 1, page: 0 },
  { num: '11', title: 'Mechanical and Electrical Drawings', level: 1, page: 0 },
] as const;
