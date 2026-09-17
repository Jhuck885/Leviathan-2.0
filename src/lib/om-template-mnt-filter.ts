/**
 * Official WET MNT go-by — MMF filter unload / load / classify.
 * Source snapshot: MCI–TRT-0000001–WET–FLTR TNK LDN–MNT–REV0.1
 * Baked 2026-09-17. Job number is NOT painted onto the next project.
 * Writers edit vessel size, bag counts, part numbers, and plant name.
 * Keep this file a real TS module with named exports — never replace with PLACEHOLDER.
 */

import type { FixedSection, OmTemplateBundle, SectionGroup, TocEntry } from './om-template';

export const MNT_FILTER_FIELDS: Record<string, string> = {
  s1: "This section covers initial media loading and later unload/reload of the two multimedia filter (MMF) tanks that pretreat feed water to the reverse osmosis (RO) system. Correct loading and a controlled first classification protect the plastic underdrain and hold filtrate solids within the range the downstream cartridge filters and RO membranes are designed to accept.\n\nA multimedia filter on this plant is a pressure vessel charged with support gravel and a single Turbidex filter layer. During service, raw water flows downward through the bed. Turbidex intercepts suspended solids. Graded gravel at the bottom is not a filtering layer. It shields the lower distributor and spreads backwash water so the bed lifts evenly.\n\nTurbidex does not re-stratify against a sand layer after backwash the way anthracite and sand do. Gravel must stay on the laterals, and Turbidex must stay above the gravel. That is why the media is loaded in a fixed order, under water, and never dumped dry onto a plastic lateral system.",
  s1_1: "This procedure covers unloading and loading of the two 42 in \u00d7 72 in multimedia filter vessels on the Viceroy Sugar Bay 175 gpm pretreatment pair. The beds are Turbidex over \u00bc \u00d7 \u215b support gravel on a plastic underdrain. They are not a sand/anthracite stack. Correct work protects the laterals, keeps the two vessels charged equally, and keeps fines and whole media out of the cartridge filters and the 80,000 GPD SWRO. The same load sequence is used for the first charge and for every reload after a dump.\n\nThis document gives the field crew a single, repeatable sequence to take a vessel apart, inspect the underdrain, put the specified media back in the specified order under water, and classify the bed to drain before the filter is returned to RO-feed service. Use Section 3 when media is coming out. Use Section 4 for both initial loading and reload. ",
  s1_2: "Two vessels share one system lot. Split the odd gravel bag. Do not put 10 bags in one tank and 9 in the other.",
  s2: "\u2022\tIsolate the vessel. Lock out the feed-pump VFD. Prove zero pressure at the gauges. The other tank stays isolated if you are on a common header.\n\u2022\tConfined-space, fall protection, and LOTO per site rules. Nobody stands in the manway over an uncovered hub.\n\u2022\tCount bags on the pad before the first bag goes in or the first scoop comes out. 19 gravel and 58 Turbidex for a full plant reload.\n\u2022\tHave a chute or bag sling. No free-fall onto plastic laterals (PCH5686).",
  s3: "Use this section when replacing media, inspecting laterals, or recovering a bed that will not classify. Skip to Section 4 for a first-time empty vessel.\n1.\tCLOSE all four butterflies on the vessel. OPEN the air/vacuum relief on that tank. DRAIN to a permitted waste. Do not drain to the cartridge filters.\n2.\tWhen the shell is empty and the 6 in flange is depressurized, BREAK the top flange. LIFT the stack diffuser (PCH5679). CAP or BAG the open nozzle if weather or grit can enter.\n3. REMOVE Turbidex first. Keep it out of the gravel if the support layer will be reused. Spent Turbidex is waste \u2014 DO NOT put it back.\n4.\tREMOVE gravel only if it is mixed with Turbidex, fouled, or you need the laterals bare. Reusable gravel is washed and set aside by bag count.\n5.\tWith the hub bare, LOOK at every arm. Baskets point down. Nothing proud, cracked, or rotated. PHOTOGRAPH the assembly. TIGHTEN loose laterals by hand plus snug - DO NOT wrench a plastic hub to death.\n6.\tIf a lateral is damaged, STOP. DO NOT reload. A broken arm dumps media to drain on the next backwash and short-circuits raw water in service.\n7.\tRINSE the shell walls. REMOVE spent fines from the flange face, studs, and gasket groove before the head goes on.",
  s4: "This is the only approved sequence. Water first. Gravel second. Turbidex last. Level each layer before the next bag is poured.",
  s4_1: "1. CONFIRM laterals are intact and pointing down.\n2.\tOPEN the air/vacuum relief on the vessel being filled.\n3.\tCRACK the inlet and fill until water covers the hub and arms by several inches. One-third full is enough. A closed relief on a 42 \u00d7 72 being filled from the 175 gpm pump will lift the top gasket or collapse a vacuum on drain-down.",
  s4_2: "4.\tPOUR PA8073 through a chute onto the water, not onto dry plastic. WALK the chute. DO NOT build one pile in the center.\n5.\tTank A: 9 whole bags plus half of bag 19 (weigh or mark the split). Tank B: 9 whole bags plus the other half. WRITE the split weight on the bag and in the log.\n6.\tDRAIN only enough to leave about 6 in of water over the gravel. LEVEL the gravel by hand or rake. When you are done you must not see laterals. If a lateral is proud of the gravel, add from the split bag or pull gravel from a high spot. DO NOT leave it in that condition. VERIFY proper leveling.",
  s4_3: "7.\tREFILL so water stands about 6 in above the gravel. DRY zeolite on dry stone breaks granules and drives dust into the slots.\n8.\tPOUR 29 bags of PHSTUR50. No free-fall. No tamping. LEVEL the surface.\n9.\tCHECK freeboard. EXPECT on the order of 24 in from the media surface to the outlet / top-head elevation after a 12 in gravel + 36 in Turbidex stack. If media is near the outlet, the bag count is wrong or the gravel is mounded. FIX it before the head goes on.\n10. MARK the media line on the sight spool. That mark is the loss gauge after classification and after years of service.\n11. FINISH both vessels through 4.3 before either vessel is pressured for backwash on a common header.",
  s5: "Required after the first charge and after every reload. Fines leave up-flow to drain. They do not leave through the cartridges.\n1.\tCLEAN the 6 in flange face. REINSTALL PCH5679 and a clean gasket. Cross-torque.\n2.\tFILL to the top with the air/vacuum relief open. CLOSE the access. LEAVE the relief in service.\n3.\tSOAK under water 12 hours minimum, 24 hours preferred. DRY zeolite floats and packs the backwash pipe. NO down-flow during the soak.\n4.\tCLASSIFY one vessel at a time. Idle tank: all four butterflies closed. Working tank: backwash supply and backwash drain only. Outlet to cartridges stays shut.\n5.\tPRESSURIZE slowly. PURGE air at the relief. Then RAISE flow until the bed lifts and rolls. Starting band on this 42 in vessel is on the order of 14\u201318 gpm/ft\u00b2 (about 135\u2013175 gpm) on the feed-pump VFD. DO NOT treat the 175 gpm service flow control as a backwash setpoint.\n6.\tWATCH the spool and the drain. Fines are expected. Whole granules are not - CUT FLOW, SETTLE, REDUCE RATE.\n7.\tWASH until the drain is substantially clear (often 10\u201320 min, sometimes two cycles). SETTLE at least 5 minutes between cycles. A short rinse to drain is allowed only after the drain is clear. NEVER rinse to the cartridges or the RO on the first classification.\n8.\tREPEAT on the second vessel. RECORD clean-bed differential pressure. That number is the future baseline.",
};

export const MNT_FILTER_MAJOR_TITLES: Record<number, string> = {
  1: 'Introduction',
  2: 'Prerequisites',
  3: 'Media Unloading',
  4: 'MEDIA LOADING',
  5: 'CLOSE, SOAK & CLASSIFY',
};

export const MNT_FILTER_TOC: readonly TocEntry[] = [
  { num: '1', title: 'Introduction', level: 1, page: 4 },
  { num: '1.1', title: 'Purpose', level: 2, page: 4 },
  { num: '1.2', title: 'Charge', level: 2, page: 4 },
  { num: '2', title: 'Prerequisites', level: 1, page: 5 },
  { num: '3', title: 'Media Unloading', level: 1, page: 5 },
  { num: '4', title: 'MEDIA LOADING', level: 1, page: 6 },
  { num: '4.1', title: 'WATER CUSHION', level: 2, page: 6 },
  { num: '4.2', title: 'GRAVEL INSTALL', level: 2, page: 6 },
  { num: '4.3', title: 'TURBIDEX INSTALL', level: 2, page: 7 },
  { num: '5', title: 'CLOSE, SOAK & CLASSIFY', level: 1, page: 7 },
];

export const MNT_FILTER_FIXED: FixedSection[] = [
  ['s1', 1, '1', 'Introduction'],
  ['s1_1', 2, '1.1', 'Purpose'],
  ['s1_2', 2, '1.2', 'Charge'],
  ['s2', 1, '2', 'Prerequisites'],
  ['s3', 1, '3', 'Media Unloading'],
  ['s4', 1, '4', 'MEDIA LOADING'],
  ['s4_1', 2, '4.1', 'WATER CUSHION'],
  ['s4_2', 2, '4.2', 'GRAVEL INSTALL'],
  ['s4_3', 2, '4.3', 'TURBIDEX INSTALL'],
  ['s5', 1, '5', 'CLOSE, SOAK & CLASSIFY'],
];

export const MNT_FILTER_GROUPS: SectionGroup[] = [
  {
    major: 1,
    subs: [
      { key: '1.1', label: '1.1 Purpose', fields: [['s1_1', '1.1 Purpose']] },
      { key: '1.2', label: '1.2 Charge', fields: [['s1_2', '1.2 Charge']] },
    ],
  },
  { major: 2, subs: [] },
  { major: 3, subs: [] },
  {
    major: 4,
    subs: [
      {
        key: '4',
        label: '4.1 – 4.3 Loading',
        fields: [
          ['s4_1', '4.1 WATER CUSHION'],
          ['s4_2', '4.2 GRAVEL INSTALL'],
          ['s4_3', '4.3 TURBIDEX INSTALL'],
        ],
      },
    ],
  },
  { major: 5, subs: [] },
];

export function mntFilterTemplate(): OmTemplateBundle {
  return {
    brand: 'wet',
    wetTemplateId: 'mmf-filter-maint',
    wetTemplateLabel: 'MMF Filter Tank Load',
    majorSectionCount: 5,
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
