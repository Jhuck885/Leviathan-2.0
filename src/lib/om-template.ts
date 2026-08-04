/**
 * Flowtronex standard O&M section template.
 * Shared by builder UI and document HTML generator.
 *
 * FIXED entry: [fieldId, headingLevel, sectionNum, title]
 *   level 1 = major section body only (6–11)
 *   level 2 = X.Y
 *   level 3 = X.Y.Z
 *
 * Official TOC (locked):
 * 1 Introduction
 * 1.1 Purpose … 1.7.2 Exclusions
 * 2 Installation … 2.6 Electrical Connections
 * 3 Operation and Alarms … 3.5 HMI Touch Screen Interface
 * 4 Maintenance … 4.7 Filter Backwash Cleaning Process (Manual)
 * 5 Troubleshooting / 5.1 Trouble Shooting Guide
 * 6–10 component/drawing majors
 * 11 APPENDIX
 */

export const MAJOR_SECTION_COUNT = 11;

export const MAJOR_TITLES: Record<number, string> = {
  1: 'Introduction',
  2: 'Installation',
  3: 'Operation and Alarms',
  4: 'Maintenance',
  5: 'Troubleshooting',
  6: 'Pumps and Motors',
  7: 'Mechanical Components',
  8: 'Electrical Components',
  9: 'Instrumentation Components',
  10: 'Mechanical and Electrical Drawings',
  11: 'APPENDIX',
};

/** Parent-only headings (no body field) that still appear in TOC + body */
export const PARENT_HEADINGS: Record<string, string> = {
  '1.3': 'Safety Information',
  '1.7': 'Warranty and Limitations',
};

export type FixedSection = [string, number, string, string];

export const FIXED: FixedSection[] = [
  // —— 1 Introduction ——
  ['s1_1', 2, '1.1', 'Purpose'],
  ['s1_2', 2, '1.2', 'Disclaimer'],
  ['s1_3_1', 3, '1.3.1', 'Safety Apparel'],
  ['s1_3_2', 3, '1.3.2', 'Coupling Guard Precautions'],
  ['s1_3_3', 3, '1.3.3', 'Operation'],
  ['s1_3_4', 3, '1.3.4', 'Maintenance Safety'],
  ['s1_3_5', 3, '1.3.5', 'Pressure Safety'],
  ['s1_3_6', 3, '1.3.6', 'Electrical Safety'],
  ['s1_4', 2, '1.4', 'Overview'],
  ['s1_5', 2, '1.5', 'Receiving the Pump Station'],
  ['s1_6', 2, '1.6', 'Temporary Storage'],
  ['s1_7_1', 3, '1.7.1', 'Limitation of Liability'],
  ['s1_7_2', 3, '1.7.2', 'Exclusions'],
  // —— 2 Installation ——
  ['s2_1', 2, '2.1', 'Location'],
  ['s2_2', 2, '2.2', 'Foundation'],
  ['s2_3', 2, '2.3', 'Leveling the Pump Station'],
  ['s2_4', 2, '2.4', 'Pump and Pipe Installation'],
  ['s2_5', 2, '2.5', 'Vertical Turbine Installation'],
  ['s2_6', 2, '2.6', 'Electrical Connections'],
  // —— 3 Operation and Alarms ——
  ['s3_1', 2, '3.1', 'Start-Up'],
  ['s3_2', 2, '3.2', 'Door Switch Operation'],
  ['s3_3', 2, '3.3', 'Common Alarms'],
  ['s3_4', 2, '3.4', 'Typical Pump Sequencing'],
  ['s3_5', 2, '3.5', 'HMI Touch Screen Interface'],
  // —— 4 Maintenance ——
  ['s4_1', 2, '4.1', 'Control Panel'],
  ['s4_2', 2, '4.2', 'Motor Lubrication'],
  ['s4_3', 2, '4.3', 'Pump Packing Glands-Mechanical Seals'],
  ['s4_4', 2, '4.4', 'Sound and Visual Checks'],
  ['s4_5', 2, '4.5', 'Winterizing the Pump Station'],
  ['s4_6', 2, '4.6', 'Filter Backwash Cleaning Process (Automatic)'],
  ['s4_7', 2, '4.7', 'Filter Backwash Cleaning Process (Manual)'],
  // —— 5 Troubleshooting ——
  ['s5_1', 2, '5.1', 'Trouble Shooting Guide'],
  // —— 6–11 major body fields ——
  ['s6', 1, '6', 'Pumps and Motors'],
  ['s7', 1, '7', 'Mechanical Components'],
  ['s8', 1, '8', 'Electrical Components'],
  ['s9', 1, '9', 'Instrumentation Components'],
  ['s10', 1, '10', 'Mechanical and Electrical Drawings'],
  ['s11', 1, '11', 'APPENDIX'],
];

export function fixedNumsForMajor(major: number): string[] {
  return FIXED.filter(([, , num]) => num === String(major) || num.startsWith(major + '.'))
    .map(([, , num]) => num);
}

export function emptyFieldMap(): Record<string, string> {
  const m: Record<string, string> = {};
  FIXED.forEach(([id]) => {
    m[id] = '';
  });
  return m;
}

/** UI accordion groups for the builder form */
export type SectionGroup = {
  major: number;
  subs: { key: string; label: string; fields: [string, string][] }[];
};

export const SECTION_GROUPS: SectionGroup[] = [
  {
    major: 1,
    subs: [
      { key: '1.1', label: '1.1 Purpose', fields: [['s1_1', '1.1 Purpose']] },
      { key: '1.2', label: '1.2 Disclaimer', fields: [['s1_2', '1.2 Disclaimer']] },
      {
        key: '1.3',
        label: '1.3 Safety Information',
        fields: [
          ['s1_3_1', '1.3.1 Safety Apparel'],
          ['s1_3_2', '1.3.2 Coupling Guard Precautions'],
          ['s1_3_3', '1.3.3 Operation'],
          ['s1_3_4', '1.3.4 Maintenance Safety'],
          ['s1_3_5', '1.3.5 Pressure Safety'],
          ['s1_3_6', '1.3.6 Electrical Safety'],
        ],
      },
      { key: '1.4', label: '1.4 Overview', fields: [['s1_4', '1.4 Overview']] },
      {
        key: '1.5',
        label: '1.5 Receiving the Pump Station',
        fields: [['s1_5', '1.5 Receiving the Pump Station']],
      },
      {
        key: '1.6',
        label: '1.6 Temporary Storage',
        fields: [['s1_6', '1.6 Temporary Storage']],
      },
      {
        key: '1.7',
        label: '1.7 Warranty and Limitations',
        fields: [
          ['s1_7_1', '1.7.1 Limitation of Liability'],
          ['s1_7_2', '1.7.2 Exclusions'],
        ],
      },
    ],
  },
  {
    major: 2,
    subs: [
      {
        key: '2',
        label: '2.1 – 2.6 Installation',
        fields: [
          ['s2_1', '2.1 Location'],
          ['s2_2', '2.2 Foundation'],
          ['s2_3', '2.3 Leveling the Pump Station'],
          ['s2_4', '2.4 Pump and Pipe Installation'],
          ['s2_5', '2.5 Vertical Turbine Installation'],
          ['s2_6', '2.6 Electrical Connections'],
        ],
      },
    ],
  },
  {
    major: 3,
    subs: [
      {
        key: '3',
        label: '3.1 – 3.5 Operation and Alarms',
        fields: [
          ['s3_1', '3.1 Start-Up'],
          ['s3_2', '3.2 Door Switch Operation'],
          ['s3_3', '3.3 Common Alarms'],
          ['s3_4', '3.4 Typical Pump Sequencing'],
          ['s3_5', '3.5 HMI Touch Screen Interface'],
        ],
      },
    ],
  },
  {
    major: 4,
    subs: [
      {
        key: '4',
        label: '4.1 – 4.7 Maintenance',
        fields: [
          ['s4_1', '4.1 Control Panel'],
          ['s4_2', '4.2 Motor Lubrication'],
          ['s4_3', '4.3 Pump Packing Glands-Mechanical Seals'],
          ['s4_4', '4.4 Sound and Visual Checks'],
          ['s4_5', '4.5 Winterizing the Pump Station'],
          ['s4_6', '4.6 Filter Backwash Cleaning Process (Automatic)'],
          ['s4_7', '4.7 Filter Backwash Cleaning Process (Manual)'],
        ],
      },
    ],
  },
  {
    major: 5,
    subs: [
      {
        key: '5',
        label: '5.1 Trouble Shooting Guide',
        fields: [['s5_1', '5.1 Trouble Shooting Guide']],
      },
    ],
  },
  { major: 6, subs: [{ key: '6', label: '6 Pumps and Motors', fields: [['s6', 'Pumps and Motors']] }] },
  {
    major: 7,
    subs: [{ key: '7', label: '7 Mechanical Components', fields: [['s7', 'Mechanical Components']] }],
  },
  {
    major: 8,
    subs: [{ key: '8', label: '8 Electrical Components', fields: [['s8', 'Electrical Components']] }],
  },
  {
    major: 9,
    subs: [
      {
        key: '9',
        label: '9 Instrumentation Components',
        fields: [['s9', 'Instrumentation Components']],
      },
    ],
  },
  {
    major: 10,
    subs: [
      {
        key: '10',
        label: '10 Mechanical and Electrical Drawings',
        fields: [['s10', 'Mechanical and Electrical Drawings']],
      },
    ],
  },
  { major: 11, subs: [{ key: '11', label: '11 APPENDIX', fields: [['s11', 'APPENDIX']] }] },
];
