/**
 * Official CP VMS OMM go-by.
 * Source snapshot 2026-09-21T19:28:08Z (14,907 bytes).
 * Job number is NOT painted onto the next project.
 */

import type { FixedSection, OmTemplateBundle, SectionGroup, TocEntry } from './om-template';

export const CP_VMS_FIELDS: Record<string, string> = {
  s1:
    'MCI installs an IFM VVB306 vibration-monitoring system on pumps to track machine health condition and predict remaining life. It is used on both pump stations and WET projects. In a pump station it is applied to the main, jockey and auxiliary pumps; in a WET project it is applied to each pump the same way according to the power.\n',
  s1_1:
    'This document describes the standard vibration-monitoring assembly we install on pump stations and WET projects using the IFM VVB306 vibration sensor. It shows every hardware component in the signal chain and the power distribution, then explains the IFM Y-path and how we apply it: one or two sensors on the motor (depending on pump power) and one on the pump.',
  s1_1_1:
    'This manual contains proprietary information developed by MCI for the intended purpose of successfully installing and delivering a reliable, robust and secure Vibration Monitoring System. It may not be used for any other application without prior written consent from MCI. It is recommended that all personnel read and understand this manual before installing, operating, or maintaining the VMS. Failure to follow the instructions contained herein may void the equipment warranty.\nWhile every effort has been made to ensure accuracy, it is important to verify with your supervisor if there are any questions regarding the use of this manual.',
  s1_1_2: '',
  s1_1_3:
    'Ensure that you wear the following safety apparel:\n  •\tSafety glasses with side shields for every VMS step (alcohol wipe-down, ZJ4005 adhesive, enclosure work, and field install of VVB306).\n  •\tChemical-resistant gloves (nitrile or equivalent) when handling ZJ4005 (Loctite 330 + activator) or alcohol / cleansing wipes. Latex gloves are acceptable for wipe-down only.\n  •\tHeavy work gloves when handling enclosure hardware, wall passages (E73008, Phoenix 1424326), Banner 813370, AL1326, AL3050, and the ratchet strap.\n  •\tSteel-toed shoes when handling parts, tools, and enclosure modules.\n  •\tLong sleeves with no loose clothing and no jewelry when working at the pump or coupling.\n  •\tHearing protection and a hard hat when site HSSE requires them.\n  •\tElectrical PPE per the site 70E assessment if the control panel is not locked out. Warehouse and field electrical work assume the 24 V DC supply is locked out unless the job packet says otherwise.\n  •\tOther personal protective equipment named on the ZJ4005 / Loctite SDS for adhesive and activator.',
  s1_1_4:
    'Exposure to ZJ4005 (Loctite 330 + activator) and to alcohol / cleansing wipes is harmful. Adhesive on skin or in the eyes can cause injury.\nEnsure that you consider the following:\n• READ the ZJ4005 / Loctite SDS before opening the kit.\n• WEAR safety glasses with side shields and chemical-resistant gloves before handling ZJ4005 or solvent wipes.\n• USE ZJ4005 only on the prepared land for E30475. Keep adhesive out of the M5 thread, off the coupling, and off cable jackets.\n• DO NOT breathe activator fumes. Work with ventilation. Do not lean over the open bottle.\n• DO NOT use worn or unlabeled bottles. Cap ZJ4005 when the bond is done.\n• WIPE squeeze-out with the solvent named on the Loctite sheet. Keep solvent out of the E30475 M5 hole.\n• If adhesive or activator contacts skin, wipe it off and wash. If it contacts eyes, rinse and get medical help.',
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
  s6:
    'In a traditional setup, sensor data goes only to the PLC, which uses just the small share it needs for automation and control. The rest of the rich condition data is never used. The IFM Y-path fixes this: the AL1326 master splits the data into two independent streams so the control side and the analytics side each get what they need, at the same time, without competing.',
  s6_1:
    '\u25cf\tEtherNet/IP port → Ethernet switch → PLC / SCADA. The control & trending path. From here the data goes into Ignition Edge, which publishes it over MQTT to the cloud.\n\u25cf\tIoT port → Ethernet switch → ML model running on the HX310 edge PC. The analytics path: it carries the full condition data that feeds the machine-learning model for lifetime prediction.',
  s6_2:
    'The two or three VVB306 sensors per assembly (one or two on the motor by power, one on the pump) connect into the AL1326 master — one IO-Link port each. The master then splits the data across its two network ports, reaching the panel via the AL3050 switch and the Ethernet wall passage (see Section 2):\n\u25cf\tEtherNet/IP port → Ethernet switch → PLC / SCADA → Ignition Edge → MQTT → cloud.\n\u25cf\tIoT port → Ethernet switch → ML model on the HX310 edge PC → lifetime (RUL) prediction.',
  s7: '',
  s7_1: '',
  s8: '',
};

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
  { num: '6.1', title: 'The Twp Y-Path Branches', level: 2, page: 9 },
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
  ['s6_1', 2, '6.1', 'The Twp Y-Path Branches'],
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
          ['s6_1', '6.1 The Twp Y-Path Branches'],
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
