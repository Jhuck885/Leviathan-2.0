/**
 * MCI–PS Written Specs (WSP).
 * Source: MCI Endurance PS Written Specs Template Rev. D
 * Brand = Flowtronex.
 */

import type { FixedSection, OmTemplateBundle, SectionGroup, TocEntry } from './om-template';
import { WSP_ENDURANCE_FIELDS } from './om-presets/wsp-endurance-verbiage';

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
  { num: '1.01', title: 'Manufacturer', level: 2, page: 3 },
  { num: '1.02', title: 'Related Sections', level: 2, page: 3 },
  { num: '1.03', title: 'References', level: 2, page: 3 },
  { num: '1.04', title: 'Submittal Data Required', level: 2, page: 3 },
  { num: '1.05', title: 'Sequence of Operation (PLC)', level: 2, page: 3 },
  { num: '1.06', title: 'Codes', level: 2, page: 3 },
  { num: '2', title: 'Pumps and Motors', level: 1, page: 3 },
  { num: '2.01', title: 'Quality Assurance', level: 2, page: 3 },
  { num: '2.02', title: 'Vertical Turbine Pumps', level: 2, page: 3 },
  { num: '2.02b', title: 'Vertical Turbine Pumps *All Stainless Steel*', level: 2, page: 3 },
  { num: '2.02c', title: 'Vertical Multistage Pumps', level: 2, page: 3 },
  { num: '2.02d', title: 'End-Suction Pumps *Grundfos*', level: 2, page: 3 },
  { num: '2.02e', title: 'End-Suction Pumps *Cornell*', level: 2, page: 3 },
  { num: '2.02f', title: 'Submersible Wastewater Pumps *SE/SL Grundfos*', level: 2, page: 3 },
  { num: '2.03', title: 'Performance', level: 2, page: 3 },
  { num: '2.04', title: 'Pressure Sustaining Pump', level: 2, page: 3 },
  { num: '2.04b', title: 'Pressure Sustaining Pump *VMS*', level: 2, page: 3 },
  { num: '2.05', title: 'Motor Space Heater', level: 2, page: 3 },
  { num: '3', title: 'VALVES', level: 1, page: 3 },
  { num: '3.01', title: 'Pump Isolation Valves', level: 2, page: 3 },
  { num: '3.02', title: 'Pump Check Valve', level: 2, page: 3 },
  { num: '3.03', title: 'Station Isolation Valve', level: 2, page: 3 },
  { num: '3.04', title: 'Pressure Relief Valve', level: 2, page: 3 },
  { num: '3.05', title: 'Bladder Tank', level: 2, page: 3 },
  { num: '3.06', title: 'Dismantling Joints *Optional*', level: 2, page: 3 },
  { num: '4', title: 'SKID AND PIPING', level: 1, page: 3 },
  { num: '4.01', title: 'Skid', level: 2, page: 3 },
  { num: '4.01b', title: 'Skid *Aluminum Skid*', level: 2, page: 3 },
  { num: '4.02', title: 'Fusion Bonded FDA Lined Piping', level: 2, page: 3 },
  { num: '4.03', title: 'Coatings', level: 2, page: 3 },
  { num: '4.03b', title: 'Coatings *Aluminum Skid*', level: 2, page: 3 },
  { num: '4.04', title: 'Piping Support', level: 2, page: 3 },
  { num: '4.04b', title: 'Transition Piping *Optional*', level: 2, page: 3 },
  { num: '5', title: 'Instrumentation', level: 1, page: 3 },
  { num: '5.01', title: 'Pressure Gauge', level: 2, page: 3 },
  { num: '5.02', title: 'Pressure Transducer', level: 2, page: 3 },
  { num: '5.03', title: 'Paddlewheel Flow Sensor', level: 2, page: 3 },
  { num: '5.03b', title: 'Magnetic Flowmeter', level: 2, page: 3 },
  { num: '5.03c', title: 'Siemens - Magnetic Flowmeter', level: 2, page: 3 },
  { num: '5.04', title: 'Water pH Analyzer System *Optional*', level: 2, page: 3 },
  { num: '5.05', title: 'Water Conductivity Analyzer System *Optional*', level: 2, page: 3 },
  { num: '5.06', title: 'Standard Duty Vacuum Reprime System *Only for smaller lifts*', level: 2, page: 3 },
  { num: '5.07', title: 'Heavy Duty Vacuum Reprime System *For larger lift systems*', level: 2, page: 3 },
  { num: '6', title: 'Filtration', level: 1, page: 3 },
  { num: '6.01', title: 'Suction Scanner Filter (Select material option below)', level: 2, page: 3 },
  { num: '6.02', title: 'Brush Filter *Optional*', level: 2, page: 3 },
  { num: '6.02b', title: 'Auto-Flushing Wye Strainer *Optional*', level: 2, page: 3 },
  { num: '6.03', title: 'Lake Screen *Optional*', level: 2, page: 3 },
  { num: '6.03b', title: 'Self-Cleaning Automatic Lake Screen *Optional*', level: 2, page: 3 },
  { num: '6.04', title: 'Inlet Piping and Filtration *Optional*', level: 2, page: 3 },
  { num: '6.05', title: 'H-Style Basket Strainer *Optional*', level: 2, page: 3 },
  { num: '8', title: 'Hardware', level: 1, page: 3 },
  { num: '9', title: 'Control and Power', level: 1, page: 3 },
  { num: '9.01', title: 'Scope', level: 2, page: 3 },
  { num: '9.02', title: 'Control System', level: 2, page: 3 },
  { num: '9.03', title: 'Construction', level: 2, page: 3 },
  { num: '9.04', title: 'Surge Arrestor', level: 2, page: 3 },
  { num: '9.05', title: 'Main Service Disconnect', level: 2, page: 3 },
  { num: '9.06', title: 'Phase Monitor', level: 2, page: 3 },
  { num: '9.07', title: 'Short Circuit protection', level: 2, page: 3 },
  { num: '9.08', title: 'Variable Speed Drive', level: 2, page: 3 },
  { num: '9.09', title: 'Control Power Transformer', level: 2, page: 3 },
  { num: '9.10', title: 'Programmable Logic Controller', level: 2, page: 3 },
  { num: '9.11', title: 'Color Touchscreen', level: 2, page: 3 },
  { num: '9.12', title: 'Control System Configuration', level: 2, page: 3 },
  { num: '9.13', title: 'Operation Setup', level: 2, page: 3 },
  { num: '9.14', title: 'Maintenance', level: 2, page: 3 },
  { num: '9.15', title: 'Operation', level: 2, page: 3 },
  { num: '9.16', title: 'Remote Cellular Connection', level: 2, page: 3 },
  { num: '9.17', title: 'Lightning Protection System *Optional*', level: 2, page: 3 },
  { num: '9.18', title: 'Arc-Flash Detection Disconnect System *Optional*', level: 2, page: 3 },
  { num: '9.19', title: 'Motor Vibration Monitoring System *Optional*', level: 2, page: 3 },
  { num: '9.20', title: 'Control Panel Thermal Monitoring System *Optional*', level: 2, page: 3 },
  { num: '9.21', title: 'Motors Continuous Thermal Monitoring System *Optional*', level: 2, page: 3 },
  { num: '9.22', title: 'Station Continuous Video and Audio Monitoring System *Optional*', level: 2, page: 3 },
  { num: '9.23', title: 'Power Monitoring System *Optional*', level: 2, page: 3 },
  { num: '9.23b', title: 'E300 Electronic Overload Relay *Optional*', level: 2, page: 3 },
  { num: '10', title: 'Auxiliary Equipment', level: 1, page: 3 },
  { num: '10.01', title: 'Power Pack *Optional*', level: 2, page: 3 },
  { num: '10.02', title: 'Power Conditioner *Optional*', level: 2, page: 3 },
  { num: '11', title: 'Site Ready Pump Station Shelter', level: 1, page: 3 },
  { num: '11.01', title: 'Construction', level: 2, page: 3 },
  { num: '11.02', title: 'Climate Control System', level: 2, page: 3 },
  { num: '11.03', title: 'Electrical System', level: 2, page: 3 },
  { num: '11.04', title: 'Structural Ratings *Options*', level: 2, page: 3 },
  { num: '11.05', title: 'Main Service Disconnect Safety Switch *Optional*', level: 2, page: 3 },
  { num: '12', title: 'Fertigation', level: 1, page: 3 },
  { num: '12.01', title: 'Fittings, Hoses, and Conduit', level: 2, page: 3 },
  { num: '12.01b', title: 'Fertigation Spool', level: 2, page: 3 },
  { num: '12.02', title: 'Control and Power', level: 2, page: 3 },
  { num: '12.03', title: 'Fertigation Tanks', level: 2, page: 3 },
  { num: '12.04', title: 'Fertigation Pump and Motor', level: 2, page: 3 },
  { num: '12.05', title: 'Valves, Tubing, and Fittings', level: 2, page: 3 },
  { num: '12.06', title: 'Nutrient Mixing System', level: 2, page: 3 },
  { num: '13', title: 'Warranty', level: 1, page: 3 },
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

export const WSP_FIELDS: Record<string, string> = { ...WSP_ENDURANCE_FIELDS };

export function wspEmptyFieldMap(): Record<string, string> {
  const m: Record<string, string> = {};
  WSP_FIXED.forEach(([id]) => {
    m[id] = '';
  });
  return m;
}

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
    emptyFieldMap: () => {
      const m = wspEmptyFieldMap();
      return { ...m, ...WSP_FIELDS };
    },
    isPackMajor: () => false,
  };
}
