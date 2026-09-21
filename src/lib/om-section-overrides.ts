/**
 * Per-draft overrides on the preset template.
 */

import type { FixedSection, TocEntry } from './om-template';
import {
  compareSectionNums,
  parentOf,
  parentSlotId,
} from './om-section-numbering';
import { assignFlowingTocPages } from './om-toc-flow';
import { sessionSkipsPsPacks } from './om-session-division';

export type SectionOverrides = {
  titles: Record<string, string>;
  hidden: string[];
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
    const dist = Math.abs(compareSectionNums(e.num, sectionNum));
    const beforeOrAt = compareSectionNums(e.num, sectionNum) <= 0;
    const score = beforeOrAt ? dist : dist + 1000;
    if (score < bestDist) {
      bestDist = score;
      best = e.page;
    }
  }
  if (best > 0) return best;
  for (const e of officialToc) {
    const em = parseInt(e.num.split('.')[0], 10);
    if (em < major && e.page > 0) best = Math.max(best, e.page);
  }
  return best;
}

function resolveParentNum(
  templateNum: string,
  fixed: FixedSection[],
  overrides: SectionOverrides
): string {
  const slotted = (overrides.numbers?.[parentSlotId(templateNum)] || '').trim();
  if (slotted) return slotted;

  const prefix = templateNum + '.';
  for (const [id, , tn] of fixed) {
    if (isHidden(id, overrides)) continue;
    if (tn !== templateNum && !tn.startsWith(prefix)) continue;
    const childDisp = resolveSectionNum(id, tn, overrides);
    if (tn.startsWith(prefix)) {
      const inferred = parentOf(childDisp);
      if (inferred) return inferred;
    }
    if (tn === templateNum) return childDisp;
  }
  return templateNum;
}

function tocFromLiveBook(
  customSections: Record<number, { sectionNum: string; title: string; level: 1 | 2 | 3 }[]>,
  isPackMajor: (m: number) => boolean
): TocEntry[] {
  const rows: TocEntry[] = [];
  const seen = new Set<string>();
  const majors = new Set<number>();

  Object.values(customSections || {}).forEach((list) => {
    (list || []).forEach((s) => {
      const num = String(s.sectionNum || '').trim();
      if (!num || seen.has(num)) return;
      seen.add(num);
      const lvl: 1 | 2 | 3 = s.level === 1 ? 1 : s.level === 3 ? 3 : 2;
      const maj = parseInt(num.split('.')[0], 10) || 0;
      if (maj) majors.add(maj);
      rows.push({ num, title: s.title || 'Untitled', level: lvl, page: 0 });
    });
  });

  majors.forEach((m) => {
    const id = String(m);
    if (seen.has(id)) return;
    seen.add(id);
    rows.push({
      num: id,
      title: m === 1 ? 'Introduction' : `Section ${m}`,
      level: 1,
      page: 0,
    });
  });

  rows.sort((a, b) => compareSectionNums(a.num, b.num));
  return assignFlowingTocPages(rows, isPackMajor);
}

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
  const customCount = Object.values(customSections || {}).reduce(
    (n, list) => n + (Array.isArray(list) ? list.length : 0),
    0
  );

  if (sessionSkipsPsPacks() && customCount > 0) {
    return tocFromLiveBook(customSections, () => false);
  }

  type Row = TocEntry & { major: number; source: 'fixed' | 'custom' | 'parent' };
  const rows: Row[] = [];

  const fixedByTemplateNum = numToFixedId(fixed);

  let packStart = 99;
  for (let m = 1; m <= 20; m++) {
    if (isPackMajor(m)) {
      packStart = m;
      break;
    }
  }

  const pageFor = (num: string, major: number, officialPage?: number) => {
    if (major >= packStart || isPackMajor(major)) return 0;
    if (officialPage && officialPage > 0) return officialPage;
    return pageHintForCustom(num, major, officialToc);
  };

  for (const entry of officialToc) {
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

    const num = id
      ? resolveSectionNum(id, entry.num, safe)
      : resolveParentNum(entry.num, fixed, safe);
    const title = id ? resolveSectionTitle(id, entry.title, safe) : entry.title;
    const major = parseInt(num.split('.')[0], 10) || parseInt(entry.num.split('.')[0], 10);

    rows.push({
      num,
      title,
      level: entry.level,
      page: pageFor(num, major, entry.page),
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
        page: pageFor(s.sectionNum, maj),
        major: maj,
        source: 'custom',
      });
    });
  });

  rows.sort((a, b) => {
    if (a.major !== b.major) return a.major - b.major;
    const c = compareSectionNums(a.num, b.num);
    if (c !== 0) return c;
    const rank = (s: Row['source']) => (s === 'parent' ? 0 : s === 'fixed' ? 1 : 2);
    return rank(a.source) - rank(b.source);
  });

  const seen = new Set<string>();
  const deduped: Row[] = [];
  for (const row of rows) {
    if (seen.has(row.num)) continue;
    seen.add(row.num);
    deduped.push(row);
  }

  const mapped = deduped.map(({ num, title, level, page }) => ({ num, title, level, page }));
  const customish = deduped.filter((r) => r.source === 'custom').length;
  if (customish >= 4 || (safe.hidden || []).length >= 20) {
    return assignFlowingTocPages(mapped, isPackMajor);
  }
  return mapped;
}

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
