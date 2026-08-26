import type { CustomSection } from '@/components/OmSectionInsert';
import type { FixedSection } from './om-template';
import {
  insertCustomAfter,
  parseSectionNum,
  type NumberOverrides,
} from './om-section-numbering';
import { nextVisibleMajor, readHiddenSectionIds } from './om-visible-majors';

export function insertCustomAfterVisible(opts: {
  major: number;
  contextNum: string;
  level: 1 | 2 | 3;
  title: string;
  content?: string;
  fixed: FixedSection[];
  customs: CustomSection[];
  numberOverrides: NumberOverrides;
  hiddenIds?: string[];
}) {
  const result = insertCustomAfter(opts);
  if (opts.level !== 1) return result;

  const hidden = opts.hiddenIds || readHiddenSectionIds();
  const extra: number[] = [];
  result.customs.forEach((s) => {
    if (s.id === result.customs.find((x) => x.sectionNum === result.newSectionNum)?.id) return;
    if (s.level === 1 || parseSectionNum(s.sectionNum).length === 1) {
      const p = parseSectionNum(s.sectionNum);
      if (p.length === 1) extra.push(p[0]);
    }
  });
  const base = parseSectionNum(opts.contextNum)[0] || opts.major;
  const next = nextVisibleMajor(opts.fixed, hidden, extra, base);
  if (String(next) === result.newSectionNum) return result;

  return {
    ...result,
    newSectionNum: String(next),
    customs: result.customs.map((s) =>
      s.sectionNum === result.newSectionNum ? { ...s, sectionNum: String(next) } : s
    ),
  };
}
