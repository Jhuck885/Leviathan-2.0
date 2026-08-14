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

export function isHidden(id: string, overrides?: SectionOverrides | null): boolean {
  const list = overrides?.hidden;
  if (!Array.isArray(list)) return false;
  return list.includes(id);
}

export function resolveSectionTitle(
  id: string,
  defaultTitle: string,
  overrides?: SectionOverrides | null
): string {
  const t = (overrides?.titles?.[id] || '').trim();
  return t || defaultTitle;
}

export function resolveSectionNum(
  id: string,
  templateNum: string,
  overrides?: SectionOverrides | null
): string {
  const n = (overrides?.numbers?.[id] || '').trim();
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
 * TOC built from fixed (with overrides) + customs.
 * Dedupes identical section numbers so a bad insert cannot print 4.1.9 twice.
 * Prefer custom over fixed when both claim the same number (insert is newer).
 */
export function buildEffectiveToc(
  officialToc: readonly TocEntry[],
  fixed: FixedSection[],
  overrides: SectionOverrides,
  customSections: Record<
    number,
    { sectionNum: string; title: string; level: 1 | 2 | 3 }[]
  >,
  isPackMajor: (m: number) => boolean
): TocEntry[] {
  const safe = normalizeSectionOverrides(overrides);
  type Row = TocEntry & { major: number; source: 'fixed' | 'custom' | 'parent' };
  const rows: Row[] = [];

  const fixedByTemplateNum = numToFixedId(fixed);

  for (const entry of officialToc) {
    const major = parseInt(entry.num.split('.')[0], 10);
    const id = fixedByTemplateNum[entry.num];

    if (id && isHidden(id, safe)) continue;

    if (!id && entry.level === 2) {
      const prefix = entry.num + '.';
      const childIds = fixed
        .filter(([, , num]) => num.startsWith(prefix))
        .map(([cid]) => cid);
      if (childIds.length && childIds.every((cid) => isHidden(cid, safe))) {
        continue;
      }
    }

    const num = id ? resolveSectionNum(id, entry.num, safe) : entry.num;
    const title = id ? resolveSectionTitle(id, entry.title, safe) : entry.title;

    rows.push({
      num,
      title,
      level: entry.level,
      page: isPackMajor(major) ? 0 : entry.page,
      major,
      source: id ? 'fixed' : 'parent',
    });
  }

  Object.entries(customSections || {}).forEach(([majStr, list]) => {
    const major = parseInt(majStr, 10);
    (list || []).forEach((s) => {
      const lvl: 1 | 2 | 3 = s.level === 1 ? 1 : s.level === 3 ? 3 : 2;
      const maj =
        lvl === 1
          ? parseInt(String(s.sectionNum).split('.')[0], 10) || major
          : major;
      rows.push({
        num: s.sectionNum,
        title: s.title,
        level: lvl,
        page: 0,
        major: maj,
        source: 'custom',
      });
    });
  });

  rows.sort((a, b) => {
    if (a.major !== b.major) return a.major - b.major;
    const c = compareSectionNums(a.num, b.num);
    if (c !== 0) return c;
    // Same number: custom wins over fixed (insert is intentional)
    if (a.source === 'custom' && b.source !== 'custom') return -1;
    if (b.source === 'custom' && a.source !== 'custom') return 1;
    return 0;
  });

  // Dedupe: one TOC line per section number (keep first after sort priority)
  const seen = new Set<string>();
  const deduped: Row[] = [];
  for (const row of rows) {
    const key = row.num;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(row);
  }

  return deduped.map(({ num, title, level, page }) => ({ num, title, level, page }));
}

/** Fixed list with hidden removed; titles + numbers resolved. */
export function applyFixedOverrides(
  fixed: FixedSection[],
  overrides?: SectionOverrides | null
): FixedSection[] {
  const safe = normalizeSectionOverrides(overrides);
  return fixed
    .filter(([id]) => !isHidden(id, safe))
    .map(([id, level, num, title]) => [
      id,
      level,
      resolveSectionNum(id, num, safe),
      resolveSectionTitle(id, title, safe),
    ]);
}
