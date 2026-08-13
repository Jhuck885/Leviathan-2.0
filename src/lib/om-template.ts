/**
 * O&M section templates by division.
 *
 * MCI–PS and MCI–TRT O&M → Flowtronex (Standard Turf MPC / Custom MPC)
 * WET system templates remain in om-template-wet.ts for future assignment.
 *
 * Use getOmTemplate(projectType, opts?) everywhere.
 *
 * Flowtronex packs 6–11: titles in TOC; body left blank for OEM PDF attachments.
 */

import {
  WET_MAJOR_SECTION_COUNT,
  WET_MAJOR_TITLES,
  WET_PARENT_HEADINGS,
  WET_OFFICIAL_TOC,
  WET_FIXED,
  WET_SECTION_GROUPS,
  wetFixedNumsForMajor,
  wetEmptyFieldMap,
  wetIsPackMajor,
} from './om-template-wet';
import {
  type WetTemplateId,
  DEFAULT_WET_TEMPLATE_ID,
  isWetTemplateId,
  wetEnergyRecoveryTitle,
  getWetTemplateMeta,
} from './om-wet-templates';
import {
  type PsTemplateId,
  DEFAULT_PS_TEMPLATE_ID,
  isPsTemplateId,
  getPsTemplateMeta,
} from './om-ps-templates';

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

export function majorBodyFieldId(major: number): string {
  return 's' + major;
}

export const PARENT_HEADINGS: Record<string, string> = {
  '1.3': 'Safety Information',
  '1.7': 'Warranty and Limitations',
};

export type TocEntry = { num: string; title: string; level: 1 | 2 | 3; page: number };

/** Official TOC — FTX Standard Turf MPC O&M Manual REVB */
export const OFFICIAL_TOC: readonly TocEntry[] = [
  { num: '1', title: 'Introduction', level: 1, page: 3 },
  { num: '1.1', title: 'Purpose', level: 2, page: 3 },
  { num: '1.2', title: 'Disclaimer', level: 2, page: 3 },
  { num: '1.3', title: 'Safety Information', level: 2, page: 3 },
  { num: '1.3.1', title: 'Safety Apparel', level: 3, page: 4 },
  { num: '1.3.2', title: 'Coupling Guard Precautions', level: 3, page: 4 },
  { num: '1.3.3', title: 'Operation', level: 3, page: 4 },
  { num: '1.3.4', title: 'Maintenance Safety', level: 3, page: 4 },
  { num: '1.3.5', title: 'Pressure Safety', level: 3, page: 4 },
  { num: '1.3.6', title: 'Electrical Safety', level: 3, page: 4 },
  { num: '1.4', title: 'Overview', level: 2, page: 5 },
  { num: '1.5', title: 'Receiving the Pump Station', level: 2, page: 5 },
  { num: '1.6', title: 'Temporary Storage', level: 2, page: 6 },
  { num: '1.7', title: 'Warranty and Limitations', level: 2, page: 7 },
  { num: '1.7.1', title: 'Limitation of Liability', level: 3, page: 7 },
  { num: '1.7.2', title: 'Exclusions', level: 3, page: 7 },
  { num: '2', title: 'Installation', level: 1, page: 8 },
  { num: '2.1', title: 'Location', level: 2, page: 8 },
  { num: '2.2', title: 'Foundation', level: 2, page: 8 },
  { num: '2.3', title: 'Leveling the Pump Station', level: 2, page: 8 },
  { num: '2.4', title: 'Pump and Pipe Installation', level: 2, page: 8 },
  { num: '2.5', title: 'Vertical Turbine Installation', level: 2, page: 8 },
  { num: '2.6', title: 'Electrical Connections', level: 2, page: 9 },
  { num: '3', title: 'Operation and Alarms', level: 1, page: 10 },
  { num: '3.1', title: 'Start-Up', level: 2, page: 10 },
  { num: '3.2', title: 'Door Switch Operation', level: 2, page: 12 },
  { num: '3.3', title: 'Common Alarms', level: 2, page: 13 },
  { num: '3.4', title: 'Typical Pump Sequencing', level: 2, page: 13 },
  { num: '3.5', title: 'HMI Touch Screen Interface', level: 2, page: 14 },
  { num: '4', title: 'Maintenance', level: 1, page: 45 },
  { num: '4.1', title: 'Control Panel', level: 2, page: 45 },
  { num: '4.2', title: 'Motor Lubrication', level: 2, page: 45 },
  { num: '4.3', title: 'Pump Packing Glands-Mechanical Seals', level: 2, page: 45 },
  { num: '4.4', title: 'Sound and Visual Checks', level: 2, page: 45 },
  { num: '4.5', title: 'Winterizing the Pump Station', level: 2, page: 45 },
  { num: '4.6', title: 'Filter Backwash Cleaning Process (Automatic)', level: 2, page: 47 },
  { num: '4.7', title: 'Filter Backwash Cleaning Process (Manual)', level: 2, page: 47 },
  { num: '5', title: 'Troubleshooting', level: 1, page: 48 },
  { num: '5.1', title: 'Trouble Shooting Guide', level: 2, page: 48 },
  { num: '6', title: 'Pumps and Motors', level: 1, page: 0 },
  { num: '7', title: 'Mechanical Components', level: 1, page: 0 },
  { num: '8', title: 'Electrical Components', level: 1, page: 0 },
  { num: '9', title: 'Instrumentation Components', level: 1, page: 0 },
  { num: '10', title: 'Mechanical and Electrical Drawings', level: 1, page: 0 },
  { num: '11', title: 'APPENDIX', level: 1, page: 0 },
] as const;

export type FixedSection = [string, number, string, string];

export const FIXED: FixedSection[] = [
  ['s1', 1, '1', 'Introduction'],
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
  ['s2', 1, '2', 'Installation'],
  ['s2_1', 2, '2.1', 'Location'],
  ['s2_2', 2, '2.2', 'Foundation'],
  ['s2_3', 2, '2.3', 'Leveling the Pump Station'],
  ['s2_4', 2, '2.4', 'Pump and Pipe Installation'],
  ['s2_5', 2, '2.5', 'Vertical Turbine Installation'],
  ['s2_6', 2, '2.6', 'Electrical Connections'],
  ['s3', 1, '3', 'Operation and Alarms'],
  ['s3_1', 2, '3.1', 'Start-Up'],
  ['s3_2', 2, '3.2', 'Door Switch Operation'],
  ['s3_3', 2, '3.3', 'Common Alarms'],
  ['s3_4', 2, '3.4', 'Typical Pump Sequencing'],
  ['s3_5', 2, '3.5', 'HMI Touch Screen Interface'],
  ['s4', 1, '4', 'Maintenance'],
  ['s4_1', 2, '4.1', 'Control Panel'],
  ['s4_2', 2, '4.2', 'Motor Lubrication'],
  ['s4_3', 2, '4.3', 'Pump Packing Glands-Mechanical Seals'],
  ['s4_4', 2, '4.4', 'Sound and Visual Checks'],
  ['s4_5', 2, '4.5', 'Winterizing the Pump Station'],
  ['s4_6', 2, '4.6', 'Filter Backwash Cleaning Process (Automatic)'],
  ['s4_7', 2, '4.7', 'Filter Backwash Cleaning Process (Manual)'],
  ['s5', 1, '5', 'Troubleshooting'],
  ['s5_1', 2, '5.1', 'Trouble Shooting Guide'],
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

export function isPackMajor(major: number, projectType?: string): boolean {
  // Flowtronex packs 6–11 for PS and TRT O&M
  void projectType;
  return major >= 6 && major <= 11;
}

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

export type OmTemplateBundle = {
  brand: 'flowtronex' | 'wet';
  wetTemplateId?: WetTemplateId;
  wetTemplateLabel?: string;
  psTemplateId?: PsTemplateId;
  psTemplateLabel?: string;
  majorSectionCount: number;
  majorTitles: Record<number, string>;
  parentHeadings: Record<string, string>;
  officialToc: readonly TocEntry[];
  fixed: FixedSection[];
  sectionGroups: SectionGroup[];
  fixedNumsForMajor: (major: number) => string[];
  emptyFieldMap: () => Record<string, string>;
  isPackMajor: (major: number) => boolean;
};

function buildFtxBundle(psTemplateId: PsTemplateId): OmTemplateBundle {
  const meta = getPsTemplateMeta(psTemplateId);
  return {
    brand: 'flowtronex',
    psTemplateId,
    psTemplateLabel: meta?.label,
    majorSectionCount: MAJOR_SECTION_COUNT,
    majorTitles: MAJOR_TITLES,
    parentHeadings: PARENT_HEADINGS,
    officialToc: OFFICIAL_TOC,
    fixed: FIXED,
    sectionGroups: SECTION_GROUPS,
    fixedNumsForMajor,
    emptyFieldMap,
    isPackMajor: (m) => m >= 6 && m <= 11,
  };
}

/** Kept for future WET assignment — not used for TRT O&M path currently. */
function buildWetBundle(wetTemplateId: WetTemplateId): OmTemplateBundle {
  const erTitle = wetEnergyRecoveryTitle(wetTemplateId);
  const meta = getWetTemplateMeta(wetTemplateId);

  const fixed: FixedSection[] = WET_FIXED.map(([id, level, num, title]) => {
    if (id === 's2_1_8') return [id, level, num, erTitle];
    return [id, level, num, title];
  });

  const officialToc = WET_OFFICIAL_TOC.map((e) => {
    if (e.num === '2.1.8') return { ...e, title: erTitle };
    return e;
  });

  const sectionGroups: SectionGroup[] = WET_SECTION_GROUPS.map((g) => ({
    major: g.major,
    subs: g.subs.map((sub) => ({
      key: sub.key,
      label: sub.label,
      fields: sub.fields.map(([id, label]): [string, string] =>
        id === 's2_1_8' ? [id, `2.1.8 ${erTitle}`] : [id, label]
      ),
    })),
  }));

  return {
    brand: 'wet',
    wetTemplateId,
    wetTemplateLabel: meta?.label,
    majorSectionCount: WET_MAJOR_SECTION_COUNT,
    majorTitles: WET_MAJOR_TITLES,
    parentHeadings: WET_PARENT_HEADINGS,
    officialToc,
    fixed,
    sectionGroups,
    fixedNumsForMajor: wetFixedNumsForMajor,
    emptyFieldMap: wetEmptyFieldMap,
    isPackMajor: wetIsPackMajor,
  };
}

export type GetOmTemplateOpts = {
  wetTemplateId?: string | null;
  psTemplateId?: string | null;
};

/**
 * Resolve O&M skeleton.
 * PS + TRT → Flowtronex (Standard Turf / Custom MPC).
 * Explicit wetTemplateId still builds WET if forced (legacy / future).
 */
export function getOmTemplate(
  projectType?: string,
  opts?: GetOmTemplateOpts | string | null
): OmTemplateBundle {
  const t = (projectType || '').toUpperCase();

  // Legacy escape hatch: force WET only when wetTemplateId is explicitly provided
  // and caller is not on the Flowtronex TRT/PS path with a PS template selected.
  const explicitWet =
    typeof opts === 'object' &&
    opts !== null &&
    isWetTemplateId(opts.wetTemplateId) &&
    !isPsTemplateId(opts.psTemplateId);

  if (explicitWet && t !== 'PS' && t !== 'TRT') {
    return buildWetBundle(opts!.wetTemplateId as WetTemplateId);
  }

  // PS and TRT O&M use Flowtronex templates
  const psRaw =
    typeof opts === 'object' && opts !== null
      ? opts.psTemplateId
      : typeof opts === 'string'
        ? opts
        : null;
  const psId: PsTemplateId = isPsTemplateId(psRaw)
    ? psRaw
    : DEFAULT_PS_TEMPLATE_ID;
  return buildFtxBundle(psId);
}
