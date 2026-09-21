/**
 * Official CP Internal VMS OMM go-by.
 * Source: MCI–CP-000001–INTERNAL–VMS–OMM–REV0.1
 * Snapshot exported 2026-09-21T13:04:40Z. Job number is NOT painted onto the next project.
 */

import type { FixedSection, OmTemplateBundle, SectionGroup, TocEntry } from './om-template';

export const CP_VMS_FIELDS: Record<string, string> = {
  s1:
    'MCI installs an IFM VVB306 vibration-monitoring system on pumps to track machine health condition and predict remaining life. It is used on both pump stations and WET projects. In a pump station it is applied to the main, jockey and auxiliary pumps; in a WET project it is applied to each pump the same way according to the power.\n',
  s1_1:
    'This document describes the standard vibration-monitoring assembly we install on pump stations and WET projects using the IFM VVB306 vibration sensor. It shows every hardware component in the signal chain and the power distribution, then explains the IFM Y-path and how we apply it: one or two sensors on the motor (depending on pump power) and one on the pump.',
  s2:
    "The AL1326 IO-Link master(s), the AL3050 Ethernet switch and the Banner power distribution unit are all mounted together on the outside of the electrical enclosure. Sensors connect to their master locally over IO-Link (EVC342). Every master's network ports then feed into the AL3050 switch, and just one Ethernet cable makes the final run into the panel.",
  s2_1:
    'Submersible pumps do not receive sensors — the submerged pump/motor itself is never fitted with a VVB306. Sensors are only installed on the equipment mounted on top of the skid, using the same power-based rule above.',
  s2_2:
    "The VVB306 is a triaxial sensor, so its rotational orientation matters — mount every sensor in the same orientation shown in the reference photos in Part B (Section 4), so the X/Y/Z axes line up the same way on every machine. On every mounting, vertical or horizontal, the sensor's Z-axis should point in the radial direction of the component — perpendicular to the shaft centerline, pointing outward.",
  s2_3:
    "The AL1326 IO-Link master(s), the AL3050 Ethernet switch and the Banner power distribution unit are all mounted together on the outside of the electrical enclosure — not inside the panel. Only two cables cross into the panel itself, each through its own wall passage:\n\u25cf\tData: AL1326's EtherNet/IP port daisy-chains to the next master; the last master in the chain sends one cable into the AL3050 switch (using the EVC918). Each master's IoT port connects individually into the same switch (also EVC918). From the AL3050 switch, one EVC917 cable enters the panel through the Phoenix Contact 1424326 wall passage; inside the panel, EVC932 continues from the wall passage to the panel's Ethernet switch.\n\u25cf\tPower: the Banner power distribution unit feeds the master(s) and the AL3050 switch with short cordsets (817593), and is itself fed from inside the panel through the IFM E73008 wall passage (813878) — the only other cable crossing the panel wall. Inside the panel, 819466 is used to connect the wall passage to the power supply.",
  s2_4:
    'Sensors → AL1326 master(s) → AL3050 switch → Phoenix Contact wall passage → panel Ethernet switch. See Part B, Section 2 for the full data and power diagrams.',
  s3: '',
  s3_1:
    "Where there is more than one AL1326 on the skid, their EtherNet/IP ports daisy-chain from one master to the next; only the last master in the chain sends a single EVC918 cable on to the AL3050 switch. With only one master, that master's EtherNet/IP port simply connects straight to the switch - there is nothing to chain.",
  s3_2:
    "Each master's IoT port connects on its own EVC918 cable directly into the AL3050 switch - {b}{i}these are never daisy-chained{/i}{/b}.",
  s3_2_1:
    "The AL3050 switch's single uplink cable (EVC917) connects to a Phoenix Contact 1424326 wall passage. Inside the panel, an EVC932 cable continues from the wall passage to the panel's Ethernet switch. This is the only network path that crosses the panel wall.",
  s3_3:
    "A Banner power distribution unit (PDU), mounted alongside the master(s) and switch on the enclosure body, supplies 24 V DC to every AL1326 master and to the AL3050 switch over short cordsets. The PDU itself is fed from the panel's existing 24 V DC supply through the second (power) wall passage.\n\u25cf\t{b}PDU to device{/b}: Banner 817593 cordset, one per AL1326 master and one for the AL3050 switch.\n\u25cf\t{b}PDU to wall passage{/b}: Banner 813878 cordset, connecting the PDU to the IFM E73008 power wall passage.\n\u25cf\t{b}Wall passage to supply{/b}: Banner 819466 cordset, connecting the E73008 wall passage to the panel's 24 V DC supply, inside the panel.",
  s4: '',
  s5:
    'The number of sensors depends on the pump type and motor power (see the Quick Reference table in Part A). Below 5 HP, no sensors are installed. Vertical Turbine assemblies always use one more sensor than a Surface pump at the same power tier. The arrangement is the same on every pump — main, jockey and auxiliary in pump stations, and each pump in WET projects:\n\u25cf\tVertical Turbine, 20 HP and above — two sensors on the motor (non-drive end and drive end) plus one on the pump side housing.\n\u25cf\tVertical Turbine, 5–15 HP — one sensor on the motor (drive end) plus one on the pump side housing.\n\u25cf\tSurface, 20 HP and above — one sensor on the motor (drive end) plus one on the pump side housing.\n\u25cf\tSurface, 5–15 HP — one sensor on the motor (drive end) only.\n\u25cf\tBelow 5 HP (any pump type) — no sensors installed.\n\u25cf\tSubmersible pumps — no sensors on the submerged pump/motor; sensors go only on the skid-top equipment, sized by the same rule.',
  s5_1:
    "The VVB306 is a triaxial sensor: it measures on three axes at once, so the sensor's rotational orientation on the machine determines which axis reads radial, axial and tangential vibration. Mount every sensor in the same orientation shown in the field photos below - consistent orientation across every installation keeps the readings comparable and keeps the ML model's axis assumptions valid. On every mounting, whether the pump is vertical or horizontal, the sensor's Z-axis should point in the radial direction of the component - perpendicular to the shaft centerline, pointing outward.",
};

export const CP_VMS_MAJOR_TITLES: Record<number, string> = {
  1: 'Introduction',
  2: 'System Description',
  3: 'Signal Chain Overview',
  4: 'COMPONENTS',
  5: 'Sensor Placement (per Pump Assembly)',
};

export const CP_VMS_TOC: readonly TocEntry[] = [
  { num: '1', title: 'Introduction', level: 1, page: 4 },
  { num: '1.1', title: 'Purpose', level: 2, page: 4 },
  { num: '2', title: 'System Description', level: 1, page: 5 },
  { num: '2.1', title: 'Submersible Pumps', level: 2, page: 5 },
  { num: '2.2', title: 'Sensor Orientation', level: 2, page: 5 },
  { num: '2.3', title: 'Equipment Placement', level: 2, page: 5 },
  { num: '2.4', title: 'Data Flowpath (overview)', level: 2, page: 6 },
  { num: '3', title: 'Signal Chain Overview', level: 1, page: 6 },
  { num: '3.1', title: 'EtherNet/IP - Daisy-Chained', level: 2, page: 6 },
  { num: '3.2', title: 'IoT - Individual', level: 2, page: 6 },
  { num: '3.2.1', title: 'Panel Entry - One Ethernet Wall Passage', level: 3, page: 6 },
  { num: '3.3', title: 'Power Distribution', level: 2, page: 7 },
  { num: '4', title: 'COMPONENTS', level: 1, page: 7 },
  { num: '5', title: 'Sensor Placement (per Pump Assembly)', level: 1, page: 8 },
  { num: '5.1', title: 'Sensor Orientation', level: 2, page: 8 },
];

export const CP_VMS_FIXED: FixedSection[] = [
  ['s1', 1, '1', 'Introduction'],
  ['s1_1', 2, '1.1', 'Purpose'],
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
];

export const CP_VMS_GROUPS: SectionGroup[] = [
  { major: 1, subs: [{ key: '1.1', label: '1.1 Purpose', fields: [['s1_1', '1.1 Purpose']] }] },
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
];

export function cpVmsOmTemplate(): OmTemplateBundle {
  return {
    brand: 'flowtronex',
    wetTemplateLabel: 'CP Internal VMS OMM',
    majorSectionCount: 5,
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
