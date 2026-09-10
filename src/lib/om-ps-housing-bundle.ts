/** Pump Station Housing Unit = Carta PS TOC without turf-only HMI / filter-backwash rows. */

import {
  FTX_HOUSING_SKIP,
  OFFICIAL_TOC,
  FIXED,
  SECTION_GROUPS,
  MAJOR_SECTION_COUNT,
  MAJOR_TITLES,
  PARENT_HEADINGS,
  fixedNumsForMajor,
  emptyFieldMap,
  type OmTemplateBundle,
} from './om-template';

export const HOUSING_SKIP = new Set(['3.5', '4.6', '4.7']);

export function housingOmBundle(): OmTemplateBundle {
  return {
    brand: 'flowtronex',
    majorSectionCount: MAJOR_SECTION_COUNT,
    majorTitles: MAJOR_TITLES,
    parentHeadings: PARENT_HEADINGS,
    officialToc: OFFICIAL_TOC.filter((e) => !HOUSING_SKIP.has(e.num)),
    fixed: FIXED.filter(([, , num]) => !HOUSING_SKIP.has(num)),
    sectionGroups: SECTION_GROUPS.map((g) => ({
      major: g.major,
      subs: g.subs.map((sub) => ({
        key: sub.key,
        label: sub.label,
        fields: sub.fields.filter(([id]) => id !== 's3_5' && id !== 's4_6' && id !== 's4_7'),
      })),
    })),
    fixedNumsForMajor,
    emptyFieldMap,
    isPackMajor: (m) => m >= 6 && m <= 11,
  };
}
