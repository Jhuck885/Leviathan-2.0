import type { FixedSection, OmTemplateBundle, SectionGroup, TocEntry } from './om-template';

export function introductionOnlyBundle(brand: 'wet' | 'flowtronex'): OmTemplateBundle {
  const officialToc: TocEntry[] = [{ num: '1', title: 'Introduction', level: 1, page: 5 }];
  const fixed: FixedSection[] = [['s1', 1, '1', 'Introduction']];
  const sectionGroups: SectionGroup[] = [{ major: 1, subs: [] }];
  return {
    brand,
    wetTemplateId: brand === 'wet' ? 'blank' : undefined,
    wetTemplateLabel: 'Blank Document',
    majorSectionCount: 1,
    majorTitles: { 1: 'Introduction' },
    parentHeadings: {},
    officialToc,
    fixed,
    sectionGroups,
    fixedNumsForMajor: (m) => (m === 1 ? ['1'] : []),
    emptyFieldMap: () => ({ s1: '' }),
    isPackMajor: () => false,
  };
}
