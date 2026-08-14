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
 * Best page hint for a custom under a pre-pack major:
 * nearest official TOC page in the same major, else previous major's last page.
 */
function pageHintForCustom(
  sectionNum: string,
  major: number,
  officialToc: readonly TocEntry[]
): number {
  let best = 0;
  let bestDist = Infinity;
  for (const e of officialToc) {
    const em = parseInt(e.num.split('.')[0], 10);
    if (em !== major) continue;
    if (!e.page || e.page <= 0) continue;
    // Prefer same or earlier section number in this major
    const dist = Math.abs(
      compareSectionNums(e.num, sectionNum)
    );
    // Prefer entries that sort at or before the custom
    const beforeOrAt = compareSectionNums(e.num, sectionNum) <= 0;
    const score = beforeOrAt ? dist : dist + 1000;
    if (score < bestDist) {
      bestDist = score;
      best = e.page;
    }
  }
  if (best > 0) return best;
  // Fall back: last page from any earlier major
  for (const e of officialToc) {
    const em = parseInt(e.num.split('.')[0], 10);
    if (em < major && e.page > 0) best = Math.max(best, e.page);
  }
  return best;
}

/**
 * TOC built from fixed (with overrides) + customs.
 * Dedupes identical section numbers.
 * Customs under pre-pack majors get a page hint; pack majors stay page 0 → printed as X.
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

  // First pack major (WET 7 / FTX 6) — anything at or after is Acrobat territory
  let packStart = 99;
  for (let m = 1; m <= 20; m++) {
    if (isPackMajor(m)) {
      packStart = m;
      break;
    }
  }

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

    // Pack (and beyond): force page 0 so renderer prints X
    const page =
      major >= packStart || isPackMajor(major) ? 0 : entry.page > 0 ? entry.page : 0;

    rows.push({
      num,
      title,
      level: entry.level,
      page,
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

      let page = 0;
      if (maj >= packStart || isPackMajor(maj)) {
        page = 0; // X in Acrobat zone
      } else {
        page = pageHintForCustom(s.sectionNum, maj, officialToc);
      }

      rows.push({
        num: s.sectionNum,
        title: s.title,
        level: lvl,
        page,
        major: maj,
        source: 'custom',
      });
    });
  });

  rows.sort((a, b) => {
    if (a.major !== b.major) return a.major - b.major;
    const c = compareSectionNums(a.num, b.num);
    if (c !== 0) return c;
    if (a.source === 'custom' && b.source !== 'custom') return -1;
    if (b.source === 'custom' && a.source !== 'custom') return 1;
    return 0;
  });

  const seen = new Set<string>();
  const deduped: Row[] = [];
  for (const row of rows) {
    if (seen.has(row.num)) continue;
    seen.add(row.num);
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
