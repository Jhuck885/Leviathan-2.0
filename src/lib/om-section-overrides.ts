/**
 * Per-draft overrides on the preset template.
 *
 * Preset TOC (OFFICIAL_TOC / FIXED) stays the baseline.
 * Writers can rename/hide fixed sections and insert customs in-place
 * (following numbers shift via `numbers`).
 */

import type { FixedSection, TocEntry } from './om-template';
import { compareSectionNums } from './om-section-numbering';

export type SectionOverrides = {
  /** field id → custom title */
  titles: Record<string, string>;
  /** field ids removed from this draft */
  hidden: string[];
  /** field id → display section number after insert-shifts */
  numbers: Record<string, string>;
};

export function emptySectionOverrides(): SectionOverrides {
  return { titles: {}, hidden: [], numbers: {} };
}

export function normalizeSectionOverrides(raw: unknown): SectionOverrides {
  if (!raw || typeof raw !== 'object') return emptySectionOverrides();
  const o = raw as Record<string, unknown>;
  const titles: Record<string, string> = {};
  if (o.titles && typeof o.titles === 'object') {
    Object.entries(o.titles as Record<string, unknown>).forEach(([k, v]) => {
      if (typeof v === 'string' && v.trim()) titles[k] = v.trim();
    });
  }
  const numbers: Record<string, string> = {};
  if (o.numbers && typeof o.numbers === 'object') {
    Object.entries(o.numbers as Record<string, unknown>).forEach(([k, v]) => {
      if (typeof v === 'string' && v.trim()) numbers[k] = v.trim();
    });
  }
  const hidden = Array.isArray(o.hidden)
    ? o.hidden.map((x) => String(x)).filter(Boolean)
    : [];
  return { titles, hidden, numbers };
}

export function isHidden(id: string, overrides: SectionOverrides): boolean {
  return overrides.hidden.includes(id);
}

export function resolveSectionTitle(
  id: string,
  defaultTitle: string,
  overrides: SectionOverrides
): string {
  const t = (overrides.titles[id] || '').trim();
  return t || defaultTitle;
}

export function resolveSectionNum(
  id: string,
  templateNum: string,
  overrides: SectionOverrides
): string {
  const n = (overrides.numbers[id] || '').trim();
  return n || templateNum;
}

export function numToFixedId(fixed: FixedSection[]): Record<string, string> {
  const m: Record<string, string> = {};
  fixed.forEach(([id, , num]) => {
    m[num] = id;
  });
  return m;
}

/**
 * TOC: fixed (with number/title overrides) + customs, sorted by section number
 * within each major so an insert after 4.1.5 appears as 4.1.6 in place.
 */
export function buildEffectiveToc(
  officialToc: readonly TocEntry[],
  fixed: FixedSection[],
  overrides: SectionOverrides,
  customSections: Record<
    number,
    { sectionNum: string; title: string; level: 2 | 3 }[]
  >,
  isPackMajor: (m: number) => boolean
): TocEntry[] {
  type Row = TocEntry & { major: number };
  const rows: Row[] = [];

  // Fixed / official entries with resolved numbers
  const fixedByTemplateNum = numToFixedId(fixed);

  for (const entry of officialToc) {
    const major = parseInt(entry.num.split('.')[0], 10);
    const id = fixedByTemplateNum[entry.num];

    if (id && isHidden(id, overrides)) continue;

    if (!id && entry.level === 2) {
      const prefix = entry.num + '.';
      const childIds = fixed
        .filter(([, , num]) => num.startsWith(prefix))
        .map(([cid]) => cid);
      if (childIds.length && childIds.every((cid) => isHidden(cid, overrides))) {
        continue;
      }
    }

    const num = id ? resolveSectionNum(id, entry.num, overrides) : entry.num;
    const title = id
      ? resolveSectionTitle(id, entry.title, overrides)
      : entry.title;

    rows.push({
      num,
      title,
      level: entry.level,
      page: isPackMajor(major) ? 0 : entry.page,
      major,
    });
  }

  // Customs interleaved by number
  Object.entries(customSections).forEach(([majStr, list]) => {
    const major = parseInt(majStr, 10);
    (list || []).forEach((s) => {
      rows.push({
        num: s.sectionNum,
        title: s.title,
        level: s.level === 3 ? 3 : 2,
        page: 0,
        major,
      });
    });
  });

  rows.sort((a, b) => {
    if (a.major !== b.major) return a.major - b.major;
    return compareSectionNums(a.num, b.num);
  });

  return rows.map(({ num, title, level, page }) => ({ num, title, level, page }));
}

/** Fixed list with hidden removed; titles + numbers resolved. */
export function applyFixedOverrides(
  fixed: FixedSection[],
  overrides: SectionOverrides
): FixedSection[] {
  return fixed
    .filter(([id]) => !isHidden(id, overrides))
    .map(([id, level, num, title]) => [
      id,
      level,
      resolveSectionNum(id, num, overrides),
      resolveSectionTitle(id, title, overrides),
    ]);
}
