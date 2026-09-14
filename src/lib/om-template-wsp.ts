/**
 * MCI–PS Written Specs (WSP).
 * Source: MCI Endurance PS Written Specs Template Rev. D
 * Brand = Flowtronex.
 */

import type { FixedSection, OmTemplateBundle, SectionGroup, TocEntry } from './om-template';

export function isWspDocType(docType?: string | null): boolean {
  const t = String(docType || '').toUpperCase();
  return t === 'WSP' || t === 'WS';
}

export const WSP_MAJOR_TITLES: Record<number, string> = {
  1: 'General',
  2: 'Pumps and Motors',
  3: 'VALVES',
  4: 'SKID AND PIPING',
  5: 'Instrumentation',
  6: 'Filtration',
  8: 'Hardware',
  9: 'Control and Power',
  10: 'Auxiliary Equipment',
  11: 'Site Ready Pump Station Shelter',
  12: 'Fertigation',
  13: 'Warranty',
};

export const WSP_TOC: readonly TocEntry[] = [
  { num: '1', title: 'General', level: 1, page: 3 },
  { num: '1.01', title: 'Manufacturer', level: 2, page: 4 },
  { num: '1.02', title: 'Related Sections', level: 2, page: 4 },
  { num: '1.03', title: 'References', level: 2, page: 4 },
  { num: '1.04', title: 'Submittal Data Required', level: 2, page: 4 },
  { num: '1.05', title: 'Sequence of Operation (PLC)', level: 2, page: 4 },
  { num: '1.06', title: 'Codes', level: 2, page: 4 },
  { num: '2', title: 'Pumps and Motors', level: 1, page: 5 },
  { num: '2.01', title: 'Quality Assurance', level: 2, page: 5 },
  { num: '2.02', title: 'Vertical Turbine Pumps', level: 2, page: 5 },
  { num: '2.02b', title: 'Vertical Turbine Pumps *All Stainless Steel*', level: 2, page: 5 },
  { num: '2.02c', title: 'Vertical Multistage Pumps', level: 2, page: 5 },
  { num: '2.02d', title: 'End-Suction Pumps *Grundfos*', level: 2, page: 5 },
  { num: '2.02e', title: 'End-Suction Pumps *Cornell*', level: 2, page: 5 },
  { num: '2.02f', title: 'Submersible Wastewater Pumps *SE/SL Grundfos*', level: 2, page: 5 },
  { num: '2.03', title: 'Performance', level: 2, page: 5 },
  { num: '2.04', title: 'Pressure Sustaining Pump', level: 2, page: 5 },
  { num: '2.04b', title: 'Pressure Sustaining Pump *VMS*', level: 2, page: 5 },
  { num: '2.05', title: 'Motor Space Heater', level: 2, page: 5 },
  { num: '3', title: 'VALVES', level: 1, page: 6 },
  { num: '3.01', title: 'Pump Isolation Valves', level: 2, page: 6 },
  { num: '3.02', title: 'Pump Check Valve', level: 2, page: 6 },
  { num: '3.03', title: 'Station Isolation Valve', level: 2, page: 6 },
  { num: '3.04', title: 'Pressure Relief Valve', level: 2, page: 6 },
  { num: '3.05', title: 'Bladder Tank', level: 2, page: 6 },
  { num: '3.06', title: 'Dismantling Joints *Optional*', level: 2, page: 6 },
  { num: '4', title: 'SKID AND PIPING', level: 1, page: 7 },
  { num: '4.01', title: 'Skid', level: 2, page: 7 },
  { num: '4.01b', title: 'Skid *Aluminum Skid*', level: 2, page: 7 },
  { num: '4.02', title: 'Fusion Bonded FDA Lined Piping', level: 2, page: 7 },
  { num: '4.03', title: 'Coatings', level: 2, page: 7 },
  { num: '4.03b', title: 'Coatings *Aluminum Skid*', level: 2, page: 7 },
  { num: '4.04', title: 'Piping Support', level: 2, page: 7 },
  { num: '4.04b', title: 'Transition Piping *Optional*', level: 2, page: 7 },
  { num: '5', title: 'Instrumentation', level: 1, page: 8 },
  { num: '5.01', title: 'Pressure Gauge', level: 2, page: 8 },
  { num: '5.02', title: 'Pressure Transducer', level: 2, page: 8 },
  { num: '5.03', title: 'Paddlewheel Flow Sensor', level: 2, page: 8 },
  { num: '5.03b', title: 'Magnetic Flowmeter', level: 2, page: 8 },
  { num: '6', title: 'Filtration', level: 1, page: 9 },
  { num: '8', title: 'Hardware', level: 1, page: 9 },
  { num: '9', title: 'Control and Power', level: 1, page: 10 },
  { num: '10', title: 'Auxiliary Equipment', level: 1, page: 11 },
  { num: '11', title: 'Site Ready Pump Station Shelter', level: 1, page: 11 },
  { num: '12', title: 'Fertigation', level: 1, page: 12 },
  { num: '13', title: 'Warranty', level: 1, page: 12 },
];

export const WSP_FIXED: FixedSection[] = WSP_TOC.map((e) => {
  const id =
    e.num.indexOf('.') === -1
      ? 's' + e.num.replace(/[^0-9a-z]/g, '')
      : 's' + e.num.replace('.', '_');
  const row: FixedSection = [id, e.level, e.num, e.title];
  return row;
});

export const WSP_GROUPS: SectionGroup[] = Object.keys(WSP_MAJOR_TITLES).map((k) => {
  const major = Number(k);
  const childFields: [string, string][] = WSP_FIXED.filter(([, , num]) =>
    String(num).startsWith(String(major) + '.')
  ).map(([id, , num, title]) => [id, `${num} ${title}`]);
  return {
    major,
    subs: childFields.length
      ? [{ key: String(major), label: WSP_MAJOR_TITLES[major], fields: childFields }]
      : [],
  };
});

export const WSP_FIELDS: Record<string, string> = Object.fromEntries(
  WSP_FIXED.map(([id]) => [
    id,
    id === 's1'
      ? 'To provide a single source responsibility for the manufacture, warranty, service, and operation of a prefabricated, skid mounted, fully automatic pumping system for non-potable water. The pumping system shall automatically maintain a constant discharge pressure regardless of varying flow demands within the station rating. The pumping system shall conform to the following specifications in all respects. This specification covers minimum requirements; however, it should not be construed as all inclusive.'
      : '',
  ])
);

export function wspWrittenSpecsTemplate(): OmTemplateBundle {
  return {
    brand: 'flowtronex',
    wetTemplateLabel: 'Written Specs — Endurance Go-By',
    majorSectionCount: 13,
    majorTitles: WSP_MAJOR_TITLES,
    parentHeadings: {},
    officialToc: WSP_TOC,
    fixed: WSP_FIXED,
    sectionGroups: WSP_GROUPS,
    fixedNumsForMajor: (major) =>
      WSP_FIXED.filter(([, , num]) => num === String(major) || num.startsWith(major + '.')).map(
        ([, , num]) => num
      ),
    emptyFieldMap: () => ({ ...WSP_FIELDS }),
    isPackMajor: () => false,
  };
}
