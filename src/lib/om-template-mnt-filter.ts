/**
 * WET MNT — MMF Filter Maintenance Manual
 * Source: MCI–TRT-0000001–WET–MMF-FLTR MAINT–MNT–REVA
 */

import type { FixedSection, OmTemplateBundle, SectionGroup, TocEntry } from './om-template';

export const MNT_FILTER_PURPOSE =
  'This appendix is a general field procedure for initial media loading, first classification backwash, and later media replacement of the existing multimedia filter (MMF) vessels that pretreat feedwater ahead of the cartridge filters and the Reverse Osmosis (RO) train. It is written for operators and commissioning technicians as a guide for initial loading and maintenance reloading of MMF media.';

export const MNT_FILTER_MAJOR_TITLES: Record<number, string> = {
  1: 'Purpose & Scope',
  2: 'Safety and Hold Points',
  3: 'Media Charge',
  4: 'Tools and Materials at Tank(s)',
  5: 'Pre-loading Inspection',
  6: 'Gravel Loading',
  7: 'Turbidex Loading',
  8: 'Close-out, Soak, and First Classification Backwash',
  9: 'Return to Service',
  10: 'In-service Inspection',
  11: 'Field Record',
};

export const MNT_FILTER_TOC: readonly TocEntry[] = [
  { num: '1', title: 'Purpose & Scope', level: 1, page: 4 },
  { num: '2', title: 'Safety and Hold Points', level: 1, page: 4 },
  { num: '2.1', title: 'Required PPE and Site Controls', level: 2, page: 4 },
  { num: '3', title: 'Media Charge', level: 1, page: 5 },
  { num: '4', title: 'Tools and Materials at Tank(s)', level: 1, page: 5 },
  { num: '5', title: 'Pre-loading Inspection', level: 1, page: 6 },
  { num: '6', title: 'Gravel Loading', level: 1, page: 6 },
  { num: '7', title: 'Turbidex Loading', level: 1, page: 7 },
  { num: '8', title: 'Close-out, Soak, and First Classification Backwash', level: 1, page: 7 },
  { num: '8.1', title: 'Mechanical Close-out', level: 2, page: 7 },
  { num: '8.2', title: 'Soak', level: 2, page: 8 },
  { num: '8.3', title: 'First Classification Backwash - One Vessel at a Time', level: 2, page: 8 },
  { num: '9', title: 'Return to Service', level: 1, page: 9 },
  { num: '10', title: 'In-service Inspection', level: 1, page: 9 },
  { num: '10.1', title: 'Routine', level: 2, page: 9 },
  { num: '11', title: 'Field Record', level: 1, page: 10 },
];

export const MNT_FILTER_FIXED: FixedSection[] = [
  ['s1', 1, '1', 'Purpose & Scope'],
  ['s2', 1, '2', 'Safety and Hold Points'],
  ['s2_1', 2, '2.1', 'Required PPE and Site Controls'],
  ['s3', 1, '3', 'Media Charge'],
  ['s4', 1, '4', 'Tools and Materials at Tank(s)'],
  ['s5', 1, '5', 'Pre-loading Inspection'],
  ['s6', 1, '6', 'Gravel Loading'],
  ['s7', 1, '7', 'Turbidex Loading'],
  ['s8', 1, '8', 'Close-out, Soak, and First Classification Backwash'],
  ['s8_1', 2, '8.1', 'Mechanical Close-out'],
  ['s8_2', 2, '8.2', 'Soak'],
  ['s8_3', 2, '8.3', 'First Classification Backwash - One Vessel at a Time'],
  ['s9', 1, '9', 'Return to Service'],
  ['s10', 1, '10', 'In-service Inspection'],
  ['s10_1', 2, '10.1', 'Routine'],
  ['s11', 1, '11', 'Field Record'],
];

export const MNT_FILTER_GROUPS: SectionGroup[] = [
  { major: 1, subs: [] },
  {
    major: 2,
    subs: [{ key: '2.1', label: '2.1 Required PPE and Site Controls', fields: [['s2_1', '2.1 Required PPE and Site Controls']] }],
  },
  { major: 3, subs: [] },
  { major: 4, subs: [] },
  { major: 5, subs: [] },
  { major: 6, subs: [] },
  { major: 7, subs: [] },
  {
    major: 8,
    subs: [
      {
        key: '8',
        label: '8.1 – 8.3 Close-out',
        fields: [
          ['s8_1', '8.1 Mechanical Close-out'],
          ['s8_2', '8.2 Soak'],
          ['s8_3', '8.3 First Classification Backwash - One Vessel at a Time'],
        ],
      },
    ],
  },
  { major: 9, subs: [] },
  {
    major: 10,
    subs: [{ key: '10.1', label: '10.1 Routine', fields: [['s10_1', '10.1 Routine']] }],
  },
  { major: 11, subs: [] },
];

export function mntFilterTemplate(): OmTemplateBundle {
  return {
    brand: 'wet',
    wetTemplateId: 'mmf-filter-maint',
    wetTemplateLabel: 'MMF Filter Maintenance Manual',
    majorSectionCount: 11,
    majorTitles: MNT_FILTER_MAJOR_TITLES,
    parentHeadings: {},
    officialToc: MNT_FILTER_TOC,
    fixed: MNT_FILTER_FIXED,
    sectionGroups: MNT_FILTER_GROUPS,
    fixedNumsForMajor: (major) =>
      MNT_FILTER_FIXED.filter(([, , num]) => num === String(major) || num.startsWith(major + '.')).map(
        ([, , num]) => num
      ),
    emptyFieldMap: () => {
      const m: Record<string, string> = {};
      MNT_FILTER_FIXED.forEach(([id]) => {
        m[id] = id === 's1' ? MNT_FILTER_PURPOSE : '';
      });
      return m;
    },
    isPackMajor: () => false,
  };
}
