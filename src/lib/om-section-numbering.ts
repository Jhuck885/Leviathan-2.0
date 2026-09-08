import type { CustomSection } from '@/components/OmSectionInsert';
import type { FixedSection } from './om-template';
import { nextVisibleMajor, readHiddenSectionIds } from './om-visible-majors';

export function parseSectionNum(s: string): number[] {
  return String(s || '')
    .split('.')
    .map((p) => parseInt(p, 10))
    .filter((n) => !Number.isNaN(n));
}

export function formatSectionNum(parts: number[]): string {
  return parts.join('.');
}

export function compareSectionNums(a: string, b: string): number {
  const pa = parseSectionNum(a);
  const pb = parseSectionNum(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const da = pa[i] ?? -1;
    const db = pb[i] ?? -1;
    if (da !== db) return da - db;
  }
  return 0;
}

/** Customs whose number sits after `afterNum` and before `beforeNum` (builder interleave). */
export function customsBetween(
  sections: CustomSection[],
  afterNum: string,
  beforeNum: string | null
): CustomSection[] {
  return sections
    .filter((s) => s.level !== 1)
    .filter((s) => {
      if (compareSectionNums(s.sectionNum, afterNum) <= 0) return false;
      if (beforeNum && compareSectionNums(s.sectionNum, beforeNum) >= 0) return false;
      return true;
    })
    .sort((a, b) => compareSectionNums(a.sectionNum, b.sectionNum));
}
