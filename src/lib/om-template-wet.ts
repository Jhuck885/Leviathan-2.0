/**
 * WET (MCI–TRT) O&M section template — typical RO + Chemical Injection + Turbo Booster.
 *
 * Baseline structure taken from production manual:
 *   MCI–TRT-0000516–PLAYA 3–RO_CI_PP–OMM–REV0.1
 *
 * Narrative verbiage is standard; project tables (membrane counts, flows,
 * voltages, chem pump specs, etc.) stay writer-editable per job.
 *
 * Packs: Sections 7–11 (attachment indexes). Writers can +Add / rename / delete.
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

/** Parent-only headings (no body field) that still appear in TOC + body */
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
 * Official TOC — PLAYA 3 RO / Chem Inj / Turbo baseline.
 * Packs 7–11 print page "X" for Acrobat fill-in.
 */
export const WET_OFFICIAL_TOC: readonly TocEntry[] = [
  { num: '1', title: 'Introduction', level: 1, page: 5 },
  { num: '1.1', title: 'Purpose', level: 2, page: 5 },
  { num: '1.2', title: 'Disclaimer and Limitations', level: 2, page: 5 },
  { num: '1.3', title: 'Safety Information', level: 2, page: 5 },
  { num: '1.3.1', title: 'Safety Instructions', level: 3, page: 5 },
  { num: '1.3.2', title: 'Required Safety Apparel', level: 3, page: 5 },
  { num: '1.3.3', title: 'Coupling Guards Precautions', level: 3, page: 6 },
  { num: '1.3.4', title: 'Maintenance Safety', level: 3, page: 6 },
  { num: '1.3.5', title: 'Pressure Safety', level: 3, page: 6 },
  { num: '1.3.6', title: 'Electrical Safety', level: 3, page: 6 },
  { num: '1.3.7', title: 'Chemical Safety', level: 3, page: 6 },

  { num: '2', title: 'System Description', level: 1, page: 7 },
  { num: '2.1', title: 'System Components', level: 2, page: 7 },
  { num: '2.1.1', title: 'Structural Fabrication', level: 3, page: 7 },
  { num: '2.1.2', title: 'Piping', level: 3, page: 8 },
  { num: '2.1.3', title: 'Valves', level: 3, page: 8 },
  { num: '2.1.4', title: 'Prefiltration Cartridge Filters', level: 3, page: 8 },
  { num: '2.1.5', title: 'Reverse Osmosis Membranes', level: 3, page: 8 },
  { num: '2.1.6', title: 'Pressure Vessels', level: 3, page: 9 },
  { num: '2.1.7', title: 'RO High Pressure Pump', level: 3, page: 9 },
  { num: '2.1.8', title: 'Energy Recovery Turbocharger', level: 3, page: 10 },
  { num: '2.1.9', title: 'Chemical Injection Feed System(s)', level: 3, page: 10 },
  { num: '2.1.10', title: 'System Control Center', level: 3, page: 11 },
  { num: '2.2', title: 'Auxiliary Components', level: 2, page: 12 },
  { num: '2.2.1', title: 'Flush/CIP System', level: 3, page: 13 },

  { num: '3', title: 'Installation', level: 1, page: 14 },
  { num: '3.1', title: 'Receiving the RO System', level: 2, page: 14 },
  { num: '3.2', title: 'Temporary Storage', level: 2, page: 14 },
  { num: '3.3', title: 'RO System Installation', level: 2, page: 14 },
  { num: '3.4', title: 'RO Pipe Installation', level: 2, page: 14 },
  { num: '3.5', title: 'Electrical Wiring Connections', level: 2, page: 15 },
  { num: '3.6', title: 'Installing Filter Material and RO Membranes', level: 2, page: 15 },
  { num: '3.6.1', title: 'Installing Filter Material', level: 3, page: 15 },
  { num: '3.6.2', title: 'Installing Filter Media / RO Membranes', level: 3, page: 16 },
  { num: '3.6.3', title: 'Sanitation and De-Sanitation Procedures', level: 3, page: 0 },
  { num: '3.6.4', title: 'Loading the RO Membranes', level: 3, page: 0 },

  { num: '4', title: 'Operation', level: 1, page: 17 },
  { num: '4.1', title: 'RO Control Panel Components', level: 2, page: 17 },
  { num: '4.1.1', title: 'Conductivity Sensor and Transmitter', level: 3, page: 17 },
  { num: '4.1.2', title: 'HMI Touch Screen Interface', level: 3, page: 17 },
  { num: '4.1.3', title: 'System H-O-A', level: 3, page: 17 },
  { num: '4.1.4', title: 'Alarm Reset Push Button Switch', level: 3, page: 17 },
  { num: '4.1.5', title: 'Flush/Clean Pump M-O-A Switch', level: 3, page: 17 },
  { num: '4.1.6', title: 'Feed Pump M-O-A', level: 3, page: 17 },
  { num: '4.1.7', title: 'Emergency Stop Push Button Switch', level: 3, page: 17 },
  { num: '4.1.8', title: 'Safety Devices', level: 3, page: 18 },
  { num: '4.1.9', title: 'Automation', level: 3, page: 18 },
  { num: '4.2', title: 'Start-Up and Shut Down', level: 2, page: 18 },
  { num: '4.2.1', title: 'Modes of Operation', level: 3, page: 18 },
  { num: '4.2.2', title: 'Manual Start-Up', level: 3, page: 18 },
  { num: '4.2.3', title: 'Manual Shut Down', level: 3, page: 18 },
  { num: '4.2.4', title: 'Automatic Start-Up', level: 3, page: 18 },
  { num: '4.2.5', title: 'Automatic Shut Down', level: 3, page: 19 },
  { num: '4.3', title: 'The RO System PLC Alarms', level: 2, page: 19 },

  { num: '5', title: 'General Maintenance', level: 1, page: 20 },
  { num: '5.1', title: 'Sound and Visual Checks', level: 2, page: 20 },
  { num: '5.2', title: 'Control Panel Maintenance', level: 2, page: 20 },
  { num: '5.3', title: 'Preventative Maintenance', level: 2, page: 20 },
  { num: '5.4', title: 'Reverse Osmosis Membranes Maintenance', level: 2, page: 21 },
  { num: '5.5', title: 'Instrumentation and Sensors Maintenance', level: 2, page: 21 },
  { num: '5.6', title: 'Operator Log', level: 2, page: 21 },
  { num: '5.7', title: 'Cleaning RO Membranes', level: 2, page: 21 },
  { num: '5.8', title: 'Cleaning Process', level: 2, page: 22 },
  { num: '5.9', title: 'Disinfecting Process', level: 2, page: 23 },
  { num: '5.10', title: 'Preservation', level: 2, page: 24 },
  { num: '5.10.1', title: 'Preserving Individual Membranes', level: 3, page: 24 },
  { num: '5.10.2', title: 'Clean-In-Place (CIP)', level: 3, page: 24 },
  { num: '5.10.3', title: 'CIP Procedure', level: 3, page: 24 },
  { num: '5.11', title: 'Inspection Checklist', level: 2, page: 26 },
  { num: '5.12', title: 'RO Maintenance Schedule', level: 2, page: 27 },
  { num: '5.13', title: 'RO Cleaning Log Sheet', level: 2, page: 28 },

  { num: '6', title: 'Troubleshooting Guide', level: 1, page: 29 },
  { num: '6.1', title: 'Instrumentation', level: 2, page: 31 },
  { num: '6.2', title: 'O-Ring Leakage', level: 2, page: 31 },

  { num: '7', title: 'Pump and Motors', level: 1, page: 0 },
  { num: '8', title: 'Mechanical Components', level: 1, page: 0 },
  { num: '9', title: 'Electrical Components', level: 1, page: 0 },
  { num: '10', title: 'Instrumentation', level: 1, page: 0 },
  { num: '11', title: 'Mechanical and Electrical Drawings', level: 1, page: 0 },
] as const;

export const WET_FIXED: FixedSection[] = [
  // —— 1 Introduction ——
  ['s1', 1, '1', 'Introduction'],
  ['s1_1', 2, '1.1', 'Purpose'],
  ['s1_2', 2, '1.2', 'Disclaimer and Limitations'],
  ['s1_3_1', 3, '1.3.1', 'Safety Instructions'],
  ['s1_3_2', 3, '1.3.2', 'Required Safety Apparel'],
  ['s1_3_3', 3, '1.3.3', 'Coupling Guards Precautions'],
  ['s1_3_4', 3, '1.3.4', 'Maintenance Safety'],
  ['s1_3_5', 3, '1.3.5', 'Pressure Safety'],
  ['s1_3_6', 3, '1.3.6', 'Electrical Safety'],
  ['s1_3_7', 3, '1.3.7', 'Chemical Safety'],

  // —— 2 System Description ——
  ['s2', 1, '2', 'System Description'],
  ['s2_1', 2, '2.1', 'System Components'],
  ['s2_1_1', 3, '2.1.1', 'Structural Fabrication'],
  ['s2_1_2', 3, '2.1.2', 'Piping'],
  ['s2_1_3', 3, '2.1.3', 'Valves'],
  ['s2_1_4', 3, '2.1.4', 'Prefiltration Cartridge Filters'],
  ['s2_1_5', 3, '2.1.5', 'Reverse Osmosis Membranes'],
  ['s2_1_6', 3, '2.1.6', 'Pressure Vessels'],
  ['s2_1_7', 3, '2.1.7', 'RO High Pressure Pump'],
  ['s2_1_8', 3, '2.1.8', 'Energy Recovery Turbocharger'],
  ['s2_1_9', 3, '2.1.9', 'Chemical Injection Feed System(s)'],
  ['s2_1_10', 3, '2.1.10', 'System Control Center'],
  ['s2_2', 2, '2.2', 'Auxiliary Components'],
  ['s2_2_1', 3, '2.2.1', 'Flush/CIP System'],

  // —— 3 Installation ——
  ['s3', 1, '3', 'Installation'],
  ['s3_1', 2, '3.1', 'Receiving the RO System'],
  ['s3_2', 2, '3.2', 'Temporary Storage'],
  ['s3_3', 2, '3.3', 'RO System Installation'],
  ['s3_4', 2, '3.4', 'RO Pipe Installation'],
  ['s3_5', 2, '3.5', 'Electrical Wiring Connections'],
  ['s3_6_1', 3, '3.6.1', 'Installing Filter Material'],
  ['s3_6_2', 3, '3.6.2', 'Installing Filter Media / RO Membranes'],
  ['s3_6_3', 3, '3.6.3', 'Sanitation and De-Sanitation Procedures'],
  ['s3_6_4', 3, '3.6.4', 'Loading the RO Membranes'],

  // —— 4 Operation ——
  ['s4', 1, '4', 'Operation'],
  ['s4_1_1', 3, '4.1.1', 'Conductivity Sensor and Transmitter'],
  ['s4_1_2', 3, '4.1.2', 'HMI Touch Screen Interface'],
  ['s4_1_3', 3, '4.1.3', 'System H-O-A'],
  ['s4_1_4', 3, '4.1.4', 'Alarm Reset Push Button Switch'],
  ['s4_1_5', 3, '4.1.5', 'Flush/Clean Pump M-O-A Switch'],
  ['s4_1_6', 3, '4.1.6', 'Feed Pump M-O-A'],
  ['s4_1_7', 3, '4.1.7', 'Emergency Stop Push Button Switch'],
  ['s4_1_8', 3, '4.1.8', 'Safety Devices'],
  ['s4_1_9', 3, '4.1.9', 'Automation'],
  ['s4_2_1', 3, '4.2.1', 'Modes of Operation'],
  ['s4_2_2', 3, '4.2.2', 'Manual Start-Up'],
  ['s4_2_3', 3, '4.2.3', 'Manual Shut Down'],
  ['s4_2_4', 3, '4.2.4', 'Automatic Start-Up'],
  ['s4_2_5', 3, '4.2.5', 'Automatic Shut Down'],
  ['s4_3', 2, '4.3', 'The RO System PLC Alarms'],

  // —— 5 General Maintenance ——
  ['s5', 1, '5', 'General Maintenance'],
  ['s5_1', 2, '5.1', 'Sound and Visual Checks'],
  ['s5_2', 2, '5.2', 'Control Panel Maintenance'],
  ['s5_3', 2, '5.3', 'Preventative Maintenance'],
  ['s5_4', 2, '5.4', 'Reverse Osmosis Membranes Maintenance'],
  ['s5_5', 2, '5.5', 'Instrumentation and Sensors Maintenance'],
  ['s5_6', 2, '5.6', 'Operator Log'],
  ['s5_7', 2, '5.7', 'Cleaning RO Membranes'],
  ['s5_8', 2, '5.8', 'Cleaning Process'],
  ['s5_9', 2, '5.9', 'Disinfecting Process'],
  ['s5_10_1', 3, '5.10.1', 'Preserving Individual Membranes'],
  ['s5_10_2', 3, '5.10.2', 'Clean-In-Place (CIP)'],
  ['s5_10_3', 3, '5.10.3', 'CIP Procedure'],
  ['s5_11', 2, '5.11', 'Inspection Checklist'],
  ['s5_12', 2, '5.12', 'RO Maintenance Schedule'],
  ['s5_13', 2, '5.13', 'RO Cleaning Log Sheet'],

  // —— 6 Troubleshooting Guide ——
  ['s6', 1, '6', 'Troubleshooting Guide'],
  ['s6_1', 2, '6.1', 'Instrumentation'],
  ['s6_2', 2, '6.2', 'O-Ring Leakage'],

  // —— 7–11 packs ——
  ['s7', 1, '7', 'Pump and Motors'],
  ['s8', 1, '8', 'Mechanical Components'],
  ['s9', 1, '9', 'Electrical Components'],
  ['s10', 1, '10', 'Instrumentation'],
  ['s11', 1, '11', 'Mechanical and Electrical Drawings'],
];

export function wetFixedNumsForMajor(major: number): string[] {
  return WET_FIXED.filter(([, , num]) => num === String(major) || num.startsWith(major + '.'))
    .map(([, , num]) => num);
}

export function wetEmptyFieldMap(): Record<string, string> {
  const m: Record<string, string> = {};
  WET_FIXED.forEach(([id]) => {
    m[id] = '';
  });
  return m;
}

/** True when major is a vendor/PDF pack section for WET (7–11). */
export function wetIsPackMajor(major: number): boolean {
  return major >= 7 && major <= 11;
}

export const WET_SECTION_GROUPS: SectionGroup[] = [
  {
    major: 1,
    subs: [
      { key: '1.1', label: '1.1 Purpose', fields: [['s1_1', '1.1 Purpose']] },
      {
        key: '1.2',
        label: '1.2 Disclaimer and Limitations',
        fields: [['s1_2', '1.2 Disclaimer and Limitations']],
      },
      {
        key: '1.3',
        label: '1.3 Safety Information',
        fields: [
          ['s1_3_1', '1.3.1 Safety Instructions'],
          ['s1_3_2', '1.3.2 Required Safety Apparel'],
          ['s1_3_3', '1.3.3 Coupling Guards Precautions'],
          ['s1_3_4', '1.3.4 Maintenance Safety'],
          ['s1_3_5', '1.3.5 Pressure Safety'],
          ['s1_3_6', '1.3.6 Electrical Safety'],
          ['s1_3_7', '1.3.7 Chemical Safety'],
        ],
      },
    ],
  },
  {
    major: 2,
    subs: [
      {
        key: '2.1',
        label: '2.1 System Components',
        fields: [
          ['s2_1', '2.1 System Components (intro)'],
          ['s2_1_1', '2.1.1 Structural Fabrication'],
          ['s2_1_2', '2.1.2 Piping'],
          ['s2_1_3', '2.1.3 Valves'],
          ['s2_1_4', '2.1.4 Prefiltration Cartridge Filters'],
          ['s2_1_5', '2.1.5 Reverse Osmosis Membranes'],
          ['s2_1_6', '2.1.6 Pressure Vessels'],
          ['s2_1_7', '2.1.7 RO High Pressure Pump'],
          ['s2_1_8', '2.1.8 Energy Recovery Turbocharger'],
          ['s2_1_9', '2.1.9 Chemical Injection Feed System(s)'],
          ['s2_1_10', '2.1.10 System Control Center'],
        ],
      },
      {
        key: '2.2',
        label: '2.2 Auxiliary Components',
        fields: [
          ['s2_2', '2.2 Auxiliary Components (intro)'],
          ['s2_2_1', '2.2.1 Flush/CIP System'],
        ],
      },
    ],
  },
  {
    major: 3,
    subs: [
      {
        key: '3',
        label: '3.1 – 3.6 Installation',
        fields: [
          ['s3_1', '3.1 Receiving the RO System'],
          ['s3_2', '3.2 Temporary Storage'],
          ['s3_3', '3.3 RO System Installation'],
          ['s3_4', '3.4 RO Pipe Installation'],
          ['s3_5', '3.5 Electrical Wiring Connections'],
          ['s3_6_1', '3.6.1 Installing Filter Material'],
          ['s3_6_2', '3.6.2 Installing Filter Media / RO Membranes'],
          ['s3_6_3', '3.6.3 Sanitation and De-Sanitation Procedures'],
          ['s3_6_4', '3.6.4 Loading the RO Membranes'],
        ],
      },
    ],
  },
  {
    major: 4,
    subs: [
      {
        key: '4.1',
        label: '4.1 RO Control Panel Components',
        fields: [
          ['s4_1_1', '4.1.1 Conductivity Sensor and Transmitter'],
          ['s4_1_2', '4.1.2 HMI Touch Screen Interface'],
          ['s4_1_3', '4.1.3 System H-O-A'],
          ['s4_1_4', '4.1.4 Alarm Reset Push Button Switch'],
          ['s4_1_5', '4.1.5 Flush/Clean Pump M-O-A Switch'],
          ['s4_1_6', '4.1.6 Feed Pump M-O-A'],
          ['s4_1_7', '4.1.7 Emergency Stop Push Button Switch'],
          ['s4_1_8', '4.1.8 Safety Devices'],
          ['s4_1_9', '4.1.9 Automation'],
        ],
      },
      {
        key: '4.2',
        label: '4.2 Start-Up and Shut Down',
        fields: [
          ['s4_2_1', '4.2.1 Modes of Operation'],
          ['s4_2_2', '4.2.2 Manual Start-Up'],
          ['s4_2_3', '4.2.3 Manual Shut Down'],
          ['s4_2_4', '4.2.4 Automatic Start-Up'],
          ['s4_2_5', '4.2.5 Automatic Shut Down'],
        ],
      },
      {
        key: '4.3',
        label: '4.3 PLC Alarms',
        fields: [['s4_3', '4.3 The RO System PLC Alarms']],
      },
    ],
  },
  {
    major: 5,
    subs: [
      {
        key: '5a',
        label: '5.1 – 5.6 Routine',
        fields: [
          ['s5_1', '5.1 Sound and Visual Checks'],
          ['s5_2', '5.2 Control Panel Maintenance'],
          ['s5_3', '5.3 Preventative Maintenance'],
          ['s5_4', '5.4 Reverse Osmosis Membranes Maintenance'],
          ['s5_5', '5.5 Instrumentation and Sensors Maintenance'],
          ['s5_6', '5.6 Operator Log'],
        ],
      },
      {
        key: '5b',
        label: '5.7 – 5.10 Cleaning / CIP / Preservation',
        fields: [
          ['s5_7', '5.7 Cleaning RO Membranes'],
          ['s5_8', '5.8 Cleaning Process'],
          ['s5_9', '5.9 Disinfecting Process'],
          ['s5_10_1', '5.10.1 Preserving Individual Membranes'],
          ['s5_10_2', '5.10.2 Clean-In-Place (CIP)'],
          ['s5_10_3', '5.10.3 CIP Procedure'],
        ],
      },
      {
        key: '5c',
        label: '5.11 – 5.13 Checklists / Logs',
        fields: [
          ['s5_11', '5.11 Inspection Checklist'],
          ['s5_12', '5.12 RO Maintenance Schedule'],
          ['s5_13', '5.13 RO Cleaning Log Sheet'],
        ],
      },
    ],
  },
  {
    major: 6,
    subs: [
      {
        key: '6',
        label: '6.1 – 6.2 Troubleshooting',
        fields: [
          ['s6_1', '6.1 Instrumentation'],
          ['s6_2', '6.2 O-Ring Leakage'],
        ],
      },
    ],
  },
  {
    major: 7,
    subs: [{ key: '7', label: '7 Pump and Motors', fields: [['s7', 'Pump and Motors']] }],
  },
  {
    major: 8,
    subs: [
      { key: '8', label: '8 Mechanical Components', fields: [['s8', 'Mechanical Components']] },
    ],
  },
  {
    major: 9,
    subs: [
      { key: '9', label: '9 Electrical Components', fields: [['s9', 'Electrical Components']] },
    ],
  },
  {
    major: 10,
    subs: [{ key: '10', label: '10 Instrumentation', fields: [['s10', 'Instrumentation']] }],
  },
  {
    major: 11,
    subs: [
      {
        key: '11',
        label: '11 Mechanical and Electrical Drawings',
        fields: [['s11', 'Mechanical and Electrical Drawings']],
      },
    ],
  },
];
