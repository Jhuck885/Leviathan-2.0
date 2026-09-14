import type { FixedSection, OmTemplateBundle, SectionGroup, TocEntry } from './om-template';
import { isWspDocType } from './om-template-wsp';
import { brandedWspTemplate } from './om-template-wsp-brand';

function sessionProjectType(): string {
  if (typeof window === 'undefined') return '';
  try {
    const raw = JSON.parse(localStorage.getItem('mci_om_context') || '{}');
    return String(raw.projectType || '');
  } catch {
    return '';
  }
}

function sessionIsWrittenSpec(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = JSON.parse(localStorage.getItem('mci_om_context') || '{}');
    if (isWspDocType(String(raw.docType || ''))) return true;
    const num = String(raw.documentNumber || raw.num || '');
    return /(?:-|\u2013|\u2014)WSP(?:-|\u2013|\u2014)/i.test(num);
  } catch {
    return false;
  }
}

export function introductionOnlyBundle(brand: 'wet' | 'flowtronex'): OmTemplateBundle {
  if (sessionIsWrittenSpec()) {
    return brandedWspTemplate(sessionProjectType() || (brand === 'wet' ? 'TRT' : 'PS'));
  }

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
