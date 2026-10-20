import type { CustomSection } from '@/components/OmSectionInsert';
import type { FixedSection, SectionLevel } from './om-template';
import {
  deleteCustomAndResequence,
  insertCustomAfter,
  type NumberOverrides,
} from './om-section-numbering';

export function changeCustomLevel(opts: {
  id: string;
  nextLevel: SectionLevel;
  major: number;
  fixed: FixedSection[];
  customs: CustomSection[];
  numberOverrides: NumberOverrides;
  hiddenIds?: string[];
}): { customs: CustomSection[]; numberOverrides: NumberOverrides } | null {
  const target = opts.customs.find((s) => s.id === opts.id);
  if (!target) return null;
  if (target.level === opts.nextLevel) {
    return { customs: opts.customs, numberOverrides: opts.numberOverrides };
  }

  const afterRemove = deleteCustomAndResequence({
    major: opts.major,
    idToDelete: opts.id,
    fixed: opts.fixed,
    customs: opts.customs,
    numberOverrides: opts.numberOverrides,
    hiddenIds: opts.hiddenIds,
  });

  const inserted = insertCustomAfter({
    major: opts.major,
    contextNum: target.sectionNum,
    level: opts.nextLevel,
    title: target.title,
    content: target.content,
    fixed: opts.fixed,
    customs: afterRemove.customs,
    numberOverrides: afterRemove.numberOverrides,
    hiddenIds: opts.hiddenIds,
  });

  const created = inserted.customs.find(
    (s) => !afterRemove.customs.some((x) => x.id === s.id)
  );
  if (!created) return inserted;

  return {
    customs: inserted.customs.map((s) => (s.id === created.id ? { ...s, id: target.id } : s)),
    numberOverrides: inserted.numberOverrides,
  };
}
