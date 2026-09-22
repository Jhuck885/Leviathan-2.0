/**
 * Official CP VMS OMM go-by.
 * Verbiage: src/lib/om-presets/cp-vms-go-by.json (hand this file a new snapshot to reissue).
 * Structure stays here. Job number is NOT painted onto the next project.
 * Duplicate custom sections from builder exports are not part of the go-by.
 */

import type { FixedSection, OmTemplateBundle, SectionGroup, TocEntry } from './om-template';
import goBy from './om-presets/cp-vms-go-by.json';

export const CP_VMS_FIELDS: Record<string, string> = { ...goBy.fields };

export const CP_VMS_MAJOR_TITLES: Record<number, string> = {
  1: 'Introduction',
  2: 'System Description',
  3: 'Signal Chain Overview',
  4: 'COMPONENTS',
  5: 'Sensor Placement (per Pump Assembly)',
  6: 'Y-Path Utilization',
  7: 'Shop Assembly Procedures',
  8: 'Component Cut/Datasheets',
};

export const CP_VMS_TOC: readonly TocEntry[] = [
  { num: '1', title: 'Introduction', level: 1, page: 4 },
  { num: '1.1', title: 'Purpose', level: 2, page: 4 },
  { num: '1.1.1', title: 'Safety Information', level: 3, page: 4 },
  { num: '1.1.2', title: 'Safety & Information Notifications', level: 3, page: 4 },
  { num: '1.1.3', title: 'Required Safety Apparel', level: 3, page: 4 },
  { num: '1.1.4', title: 'Chemical Safety', level: 3, page: 4 },
  { num: '2', title: 'System Description', level: 1, page: 5 },
  { num: '2.1', title: 'Submersible Pumps', level: 2, page: 5 },
  { num: '2.2', title: 'Sensor Orientation', level: 2, page: 5 },
  { num: '2.3', title: 'Equipment Placement', level: 2, page: 5 },
  { num: '2.4', title: 'Data Flowpath (overview)', level: 2, page: 5 },
  { num: '3', title: 'Signal Chain Overview', level: 1, page: 6 },
  { num: '3.1', title: 'EtherNet/IP - Daisy-Chained', level: 2, page: 6 },
  { num: '3.2', title: 'IoT - Individual', level: 2, page: 6 },
  { num: '3.2.1', title: 'Panel Entry - One Ethernet Wall Passage', level: 3, page: 6 },
  { num: '3.3', title: 'Power Distribution', level: 2, page: 6 },
  { num: '4', title: 'COMPONENTS', level: 1, page: 7 },
  { num: '5', title: 'Sensor Placement (per Pump Assembly)', level: 1, page: 8 },
  { num: '5.1', title: 'Sensor Orientation', level: 2, page: 8 },
  { num: '6', title: 'Y-Path Utilization', level: 1, page: 9 },
  { num: '6.1', title: 'The Two Y-Path Branches', level: 2, page: 9 },
  { num: '6.2', title: 'Y-Path Use on Pump Assembly', level: 2, page: 9 },
  { num: '7', title: 'Shop Assembly Procedures', level: 1, page: 10 },
  { num: '7.1', title: 'Procedure 1: Locate, Prepare, and Seat E30475', level: 2, page: 10 },
  { num: '8', title: 'Component Cut/Datasheets', level: 1, page: 11 },
];

export const CP_VMS_FIXED: FixedSection[] = [
  ['s1', 1, '1', 'Introduction'],
  ['s1_1', 2, '1.1', 'Purpose'],
  ['s1_1_1', 3, '1.1.1', 'Safety Information'],
  ['s1_1_2', 3, '1.1.2', 'Safety & Information Notifications'],
  ['s1_1_3', 3, '1.1.3', 'Required Safety Apparel'],
  ['s1_1_4', 3, '1.1.4', 'Chemical Safety'],
  ['s2', 1, '2', 'System Description'],
  ['s2_1', 2, '2.1', 'Submersible Pumps'],
  ['s2_2', 2, '2.2', 'Sensor Orientation'],
  ['s2_3', 2, '2.3', 'Equipment Placement'],
  ['s2_4', 2, '2.4', 'Data Flowpath (overview)'],
  ['s3', 1, '3', 'Signal Chain Overview'],
  ['s3_1', 2, '3.1', 'EtherNet/IP - Daisy-Chained'],
  ['s3_2', 2, '3.2', 'IoT - Individual'],
  ['s3_2_1', 3, '3.2.1', 'Panel Entry - One Ethernet Wall Passage'],
  ['s3_3', 2, '3.3', 'Power Distribution'],
  ['s4', 1, '4', 'COMPONENTS'],
  ['s5', 1, '5', 'Sensor Placement (per Pump Assembly)'],
  ['s5_1', 2, '5.1', 'Sensor Orientation'],
  ['s6', 1, '6', 'Y-Path Utilization'],
  ['s6_1', 2, '6.1', 'The Two Y-Path Branches'],
  ['s6_2', 2, '6.2', 'Y-Path Use on Pump Assembly'],
  ['s7', 1, '7', 'Shop Assembly Procedures'],
  ['s7_1', 2, '7.1', 'Procedure 1: Locate, Prepare, and Seat E30475'],
  ['s8', 1, '8', 'Component Cut/Datasheets'],
];

export const CP_VMS_GROUPS: SectionGroup[] = [
  {
    major: 1,
    subs: [
      {
        key: '1.1',
        label: '1.1 Purpose + safety',
        fields: [
          ['s1_1', '1.1 Purpose'],
          ['s1_1_1', '1.1.1 Safety Information'],
          ['s1_1_2', '1.1.2 Safety & Information Notifications'],
          ['s1_1_3', '1.1.3 Required Safety Apparel'],
          ['s1_1_4', '1.1.4 Chemical Safety'],
        ],
      },
    ],
  },
  {
    major: 2,
    subs: [
      {
        key: '2',
        label: '2.1 – 2.4 System Description',
        fields: [
          ['s2_1', '2.1 Submersible Pumps'],
          ['s2_2', '2.2 Sensor Orientation'],
          ['s2_3', '2.3 Equipment Placement'],
          ['s2_4', '2.4 Data Flowpath (overview)'],
        ],
      },
    ],
  },
  {
    major: 3,
    subs: [
      {
        key: '3',
        label: '3.1 – 3.3 Signal Chain',
        fields: [
          ['s3_1', '3.1 EtherNet/IP - Daisy-Chained'],
          ['s3_2', '3.2 IoT - Individual'],
          ['s3_2_1', '3.2.1 Panel Entry - One Ethernet Wall Passage'],
          ['s3_3', '3.3 Power Distribution'],
        ],
      },
    ],
  },
  { major: 4, subs: [] },
  { major: 5, subs: [{ key: '5.1', label: '5.1 Sensor Orientation', fields: [['s5_1', '5.1 Sensor Orientation']] }] },
  {
    major: 6,
    subs: [
      {
        key: '6',
        label: '6.1 – 6.2 Y-Path',
        fields: [
          ['s6_1', '6.1 The Two Y-Path Branches'],
          ['s6_2', '6.2 Y-Path Use on Pump Assembly'],
        ],
      },
    ],
  },
  { major: 7, subs: [{ key: '7.1', label: '7.1 Procedure 1', fields: [['s7_1', '7.1 Procedure 1: Locate, Prepare, and Seat E30475']] }] },
  { major: 8, subs: [] },
];

export function cpVmsOmTemplate(): OmTemplateBundle {
  return {
    brand: 'flowtronex',
    wetTemplateLabel: 'CP Internal VMS OMM',
    majorSectionCount: 8,
    majorTitles: CP_VMS_MAJOR_TITLES,
    parentHeadings: {},
    officialToc: CP_VMS_TOC,
    fixed: CP_VMS_FIXED,
    sectionGroups: CP_VMS_GROUPS,
    fixedNumsForMajor: (major) =>
      CP_VMS_FIXED.filter(([, , num]) => num === String(major) || num.startsWith(major + '.')).map(
        ([, , num]) => num
      ),
    emptyFieldMap: () => ({ ...CP_VMS_FIELDS }),
    isPackMajor: () => false,
  };
}
