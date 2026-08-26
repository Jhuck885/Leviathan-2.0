/**
 * WET MNT — MMF Filter Maintenance Manual
 * Source: MCI–TRT-0000001–WET–MMF-FLTR MAINT–MNT–REVA
 */

import type { FixedSection, OmTemplateBundle, SectionGroup, TocEntry } from './om-template';

export const MNT_FILTER_FIELDS: Record<string, string> = {
  s1:
    'This appendix is a general field procedure for initial media loading, first classification backwash, and later media replacement of the existing multimedia filter (MMF) vessels that pretreat feedwater ahead of the cartridge filters and the Reverse Osmosis (RO) train. It is written for operators and commissioning technicians as a guide for initial loading and maintenance reloading of MMF media.',
  s2: '',
  s2_1:
    '• Eye protection, gloves, and a dust mask or half-face respirator while cutting bags. Dry Turbidex and gravel dust is a zeolite / silica nuisance dust.\n• Hearing protection if the feed pump is running.\n• Slip-resistant footwear. The pad will be wet and gravel covered.\n• Lock-out / tag-out of the pump and its VFD at the shared RO control panel before any person works over an open flange with the inlet valve capable of opening.\n• Keep chemical day-tanks and CIP closed. Do not load media in a chlorine or acid fume path — composite tank resin and EPDM gaskets are not conducive to that atmosphere.',
  s3:
    'Confirm the specified gravel support layers and Turbidex volume against the vessel data sheet before bags are opened. Do not mix lots. Record bag counts on the Field Record.',
  s4:
    'Stage at the tank: media bags, support gravel, clean buckets, knife, dustpan, shop vac, spare 6 in gasket, torque wrench, PPE from Section 2.1, and a water source for soak. Keep the pad clear of opened bags.',
  s5:
    'Before loading: isolate the vessel, lock out the feed pump, open and inspect the top flange and laterals, verify the underdrain is intact and free of debris, and photograph the empty vessel. Do not load if laterals are cracked or the liner is damaged.',
  s6:
    'Load support gravel in the specified layers. Level each layer before the next. Do not drop bags onto laterals. Record layer depths on the Field Record.',
  s7:
    'Load Turbidex to the specified bed depth. Cut bags over the manway. Do not walk the bed. Level the surface and record bag count and finished depth.',
  s8: '',
  s8_1:
    '1. Clean media granules off the 6 in flange face, studs, and gasket groove. A single granule on the gasket is a leak that will only appear after the first backwash pressurizes the head.\n2. Reinstall the stack diffuser and a new or verified gasket. Cross-torque the 6 in flange.\n3. Open the inlet and fill each vessel to the top. Close and secure the top access. Leave the air-relief valve in service.\n4. Walk every hand valve handle to the closed position except the path required to keep the vessels full. Confirm the RO inlet, cartridge-filter inlet, and CIP tie-ins are still isolated.',
  s8_2:
    '5. Allow the media to soak under water for a minimum of 12 hours, 24 hours preferred, before the first backwash. Filter media that is not saturated will float, leave the vessel, and pack the backwash header.\n6. Do not down-flow (service or rinse-to-RO) during the soak.',
  s8_3:
    '7. Set the idle vessel fully isolated (all butterflies closed).\n8. On the working vessel, line up backwash supply and backwash drain only. Service outlet to the cartridge filters stays closed.\n9. Crack the backwash supply so the vessel pressurizes slowly. Watch air-relief valves and the top head for leaks. Purge air. A slug of air on a bed will lift media into the backwash pipe.\n10. Raise flow only after air is gone. Classify at a rate that expands the Turbidex bed without carrying it out. Use the feed pump VFD; do not take the service flow control as a backwash setpoint without watching the sight spool.\n11. Watch the sight spool and the drain. You want the bed to lift, roll, and release brown / gray fines. You do not want a black or beige torrent of whole granules. If whole media is leaving, cut the flow immediately and let the bed settle.\n12. Backwash until the drain runs substantially clear, typically 10–20 minutes on a new charge, sometimes two cycles. After the first wash, close the supply and let the bed settle at least 5 minutes.\n13. Repeat the backwash / settle cycle until the drain is clear of fines. Only then is a short down-flow rinse to drain permitted. Never rinse to the cartridge filters or the RO on the first classification.\n14. Repeat the entire classification on the second vessel.\n\nCAUTION: Do not down-flow the filter to service, to the cartridge housings, or to the high-pressure pump until the backwash drain has run clear of media fines. If not done properly the symptom later is a vessel that builds differential pressure with a clean-looking sight-spool bed — the collection system is the restriction, not the media.',
  s9:
    'After both vessels classify clean: restore service valve lineup, confirm air-relief in service, record start-up differential, and return the train to the RO only after a short rinse-to-drain if specified. Update the Field Record.',
  s10: '',
  s10_1:
    '• Each shift: vessel isolation lineup, air-relief hiss on fill, leak check at the flanges and in nest.\n• Daily: MMF differential versus the Section 9 baseline. A slow rise is normal fouling; a step change is a valve mis-stroke or a collapsed lateral.\n• Each backwash: watch the sight spool. The bed must lift and resettle flat. A bed that will not lift is either under-flowed or cemented. A bed that disappears from the spool is going to drain.\n• Weekly: 55 µm disc strainer differential and disc condition. That strainer is the last protection for these laterals against shells and grit.\n• After any event that drains a vessel (maintenance, hurricane prep, long shutdown): refill from the bottom, soak, and backwash to drain before returning to the RO. A drained filter media bed put straight into service will dump fines into the cartridges.',
  s11:
    'Record date, vessel ID, bag counts, layer depths, soak start/stop, backwash duration, drain clarity, start-up differential, and technician name. Keep the sheet with the project O&M.',
};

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
  { num: '5', title: 'Pre-loading Inspection', level: 1, page: 5 },
  { num: '6', title: 'Gravel Loading', level: 1, page: 6 },
  { num: '7', title: 'Turbidex Loading', level: 1, page: 6 },
  { num: '8', title: 'Close-out, Soak, and First Classification Backwash', level: 1, page: 6 },
  { num: '8.1', title: 'Mechanical Close-out', level: 2, page: 6 },
  { num: '8.2', title: 'Soak', level: 2, page: 7 },
  { num: '8.3', title: 'First Classification Backwash - One Vessel at a Time', level: 2, page: 7 },
  { num: '9', title: 'Return to Service', level: 1, page: 8 },
  { num: '10', title: 'In-service Inspection', level: 1, page: 8 },
  { num: '10.1', title: 'Routine', level: 2, page: 8 },
  { num: '11', title: 'Field Record', level: 1, page: 9 },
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
    emptyFieldMap: () => ({ ...MNT_FILTER_FIELDS }),
    isPackMajor: () => false,
  };
}
