import type { CustomSection } from '@/components/OmSectionInsert';
import type { FixedSection } from '@/lib/om-template';
import {
  type SectionOverrides,
  isHidden,
  resolveSectionTitle,
  resolveSectionNum,
} from '@/lib/om-section-overrides';
import type { SectionTextEntry } from '@/lib/om-section-text';
import { fieldIdFromSectionNum } from '@/lib/om-parent-body';

export function buildSectionTextEntries(opts: {
  fixed: FixedSection[];
  fields: Record<string, string>;
  customSections: Record<number, CustomSection[]>;
  sectionOverrides: SectionOverrides;
  parentHeadings?: Record<string, string>;
}): SectionTextEntry[] {
  const { fixed, fields, customSections, sectionOverrides } = opts;
  const list: SectionTextEntry[] = [];
  const seen = new Set<string>();

  fixed.forEach(([id, level, num, title]) => {
    if (level < 1 || level > 3) return;
    if (isHidden(id, sectionOverrides)) return;
    const resolvedNum = resolveSectionNum(id, num, sectionOverrides);
    const resolvedTitle = resolveSectionTitle(id, title, sectionOverrides);
    const major = parseInt(String(resolvedNum).split('.')[0], 10) || 1;
    seen.add(id);
    list.push({
      key: id,
      major,
      sectionNum: resolvedNum,
      title: resolvedTitle,
      level: level as 1 | 2 | 3,
      body: fields[id] || '',
    });
  });

  Object.entries(opts.parentHeadings || {}).forEach(([num, title]) => {
    const id = fieldIdFromSectionNum(num);
    if (seen.has(id)) return;
    if (isHidden(id, sectionOverrides)) return;
    const major = parseInt(String(num).split('.')[0], 10) || 1;
    list.push({
      key: id,
      major,
      sectionNum: num,
      title,
      level: 2,
      body: fields[id] || '',
    });
  });

  Object.values(customSections).forEach((arr) => {
    (arr || []).forEach((s) => {
      const major = parseInt(String(s.sectionNum).split('.')[0], 10) || 1;
      list.push({
        key: s.id,
        major,
        sectionNum: s.sectionNum,
        title: s.title || 'Untitled',
        level: s.level,
        body: s.content || '',
      });
    });
  });

  return list;
}
