/**
 * Blank / Word-style O&M: cover + revision + TOC that grows as sections are added.
 * Branding follows project type (PS = Flowtronex, TRT = WET).
 */

import type { FixedSection, OmTemplateBundle, SectionGroup, TocEntry } from './om-template';

export const BLANK_FIXED: FixedSection[] = [['s1', 1, '1', 'Untitled']];

export const BLANK_TOC: TocEntry[] = [{ num: '1', title: 'Untitled', level: 1, page: 5 }];

export const BLANK_SECTION_GROUPS: SectionGroup[] = [
  { major: 1, subs: [] },
];

export function blankOmTemplate(projectType?: string): OmTemplateBundle {
  const isWet = (projectType || '').toUpperCase() === 'TRT';
  return {
    brand: isWet ? 'wet' : 'flowtronex',
    wetTemplateLabel: 'Blank document',
    majorSectionCount: 1,
    majorTitles: { 1: 'Untitled' },
    parentHeadings: {},
    officialToc: BLANK_TOC,
    fixed: BLANK_FIXED,
    sectionGroups: BLANK_SECTION_GROUPS,
    fixedNumsForMajor: (major) => (major === 1 ? ['1'] : []),
    emptyFieldMap: () => ({ s1: '' }),
    isPackMajor: () => false,
  };
}
