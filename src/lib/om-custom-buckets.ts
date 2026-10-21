import type { CustomSection } from '@/components/OmSectionInsert';
import type { FixedSection, SectionLevel } from './om-template';

export function majorOfSectionNum(num: string, fallback: number): number {
  const n = parseInt(String(num || '').split('.')[0], 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}


export function isSoloPage(s: {
  page?: boolean;
  sectionNum?: string;
  insertAfter?: string;
  id?: string;
}): boolean {
  if (s.page) return true;
  if (String(s.insertAfter || '') === 'front') return true;
  if (String(s.id || '').startsWith('pg')) return true;
  const num = String(s.sectionNum || '');
  return num === '0' || num === '0.0';
}

export function isStandaloneMajorCustom(
  s: { level: SectionLevel; sectionNum: string },
  templateMajorCount: number
): boolean {
  const maj = majorOfSectionNum(s.sectionNum, 0);
  if (s.level === 1) return maj > 0;
  return String(s.sectionNum).indexOf('.') === -1 && maj > templateMajorCount;
}


export function collapseSkippedPackMajors(
  map: Record<number, CustomSection[]>
): Record<number, CustomSection[]> {
  return map;
}

export function rebucketCustomSections(
  map: Record<number, CustomSection[]>
): Record<number, CustomSection[]> {
  const out: Record<number, CustomSection[]> = {};
  Object.entries(map || {}).forEach(([k, list]) => {
    const fallback = parseInt(k, 10) || 0;
    (list || []).forEach((s) => {
      const dest = isSoloPage(s) ? 0 : fallback;
      if (!out[dest]) out[dest] = [];
      if (!out[dest].some((x) => x.id === s.id)) out[dest].push(s);
    });
  });
  return collapseSkippedPackMajors(out);
}


export type CustomBucketLayout = {
  fixed: FixedSection[];
  numberOverrides?: Record<string, string>;
  hiddenIds?: string[];
  /** Numbers and hidden ids before the change; when given, pages keep the section they were placed at. */
  before?: { numberOverrides?: Record<string, string>; hiddenIds?: string[] };
};

/** Shown number of each section a page can be placed at (template majors excluded: pages there use the template number). */
function anchorNumbers(fixed: FixedSection[], customs: CustomSection[], numbers: Record<string, string>, hiddenIds: string[]) {
  const hidden = new Set(hiddenIds);
  const out = new Map<string, string>();
  fixed.forEach(([id, level, num]) => {
    if (level === 1 || hidden.has(id)) return;
    out.set(id, (numbers[id] || '').trim() || num);
  });
  customs.forEach((s) => {
    if (s.box || isSoloPage(s)) return;
    out.set(s.id, String(s.sectionNum || ''));
  });
  return out;
}

/**
 * A page's insertBefore / insertAfter names a shown section number. When sections renumber,
 * move it to the new number of the section that had the old one. A section that is gone keeps
 * the old number.
 */
export function followPageAnchors(
  prev: CustomSection[],
  next: CustomSection[],
  layout: CustomBucketLayout
): CustomSection[] {
  if (!layout.before) return next;
  const was = anchorNumbers(layout.fixed, prev, layout.before.numberOverrides || {}, layout.before.hiddenIds || []);
  const now = anchorNumbers(layout.fixed, next, layout.numberOverrides || {}, layout.hiddenIds || []);
  const idAt = new Map<string, string>();
  was.forEach((num, id) => {
    if (!idAt.has(num)) idAt.set(num, id);
  });
  const moved = (anchor: string | undefined) => {
    if (!anchor || anchor === 'front') return anchor;
    const id = idAt.get(anchor);
    return (id && now.get(id)) || anchor;
  };
  return next.map((s) => {
    if (!isSoloPage(s) || (!s.insertBefore && !s.insertAfter)) return s;
    const insertBefore = moved(s.insertBefore);
    const insertAfter = moved(s.insertAfter);
    if (insertBefore === s.insertBefore && insertAfter === s.insertAfter) return s;
    return { ...s, ...(s.insertBefore ? { insertBefore } : {}), ...(s.insertAfter ? { insertAfter } : {}) };
  });
}

/**
 * A custom's bucket is its template major: the builder canvas paints bucket n under
 * template major n, and print renders it in emitTemplateMajor(n). Its sectionNum
 * carries the shown major. The two differ when a major is hidden (template 3 shown
 * as 2) or the template skips a number (WSP Endurance has no 7, so 8 is shown as 7).
 * This moves each level-2/3 custom to the visible template major shown as its own
 * major; when no visible template major is shown as that number, it stays put.
 */
export function refileCustomBuckets(
  map: Record<number, CustomSection[]>,
  layout: CustomBucketLayout
): Record<number, CustomSection[]> {
  const hidden = new Set(layout.hiddenIds || []);
  const numbers = layout.numberOverrides || {};
  const byShown = new Map<number, number>();
  (layout.fixed || []).forEach(([id, level, num]) => {
    const tm = /^s(\d+)$/.exec(String(id));
    if (level !== 1 || !tm || hidden.has(id)) return;
    const shown = majorOfSectionNum((numbers[id] || '').trim() || num, 0);
    if (shown && !byShown.has(shown)) byShown.set(shown, parseInt(tm[1], 10));
  });
  // A custom major's own sections go with it, to the bucket it is filed in.
  Object.entries(map || {}).forEach(([k, list]) => {
    (list || []).forEach((s) => {
      if (s.level !== 1 || isSoloPage(s) || s.box) return;
      const shown = majorOfSectionNum(s.sectionNum, 0);
      if (shown && !byShown.has(shown)) byShown.set(shown, parseInt(k, 10) || 0);
    });
  });
  let moved = false;
  const next: Record<number, CustomSection[]> = {};
  Object.entries(map || {}).forEach(([k, list]) => {
    const bucket = parseInt(k, 10) || 0;
    if (!next[bucket]) next[bucket] = [];
    (list || []).forEach((s) => {
      let dest = bucket;
      if (!isSoloPage(s) && !s.box && s.level !== 1 && String(s.sectionNum || '').includes('.')) {
        const home = byShown.get(majorOfSectionNum(s.sectionNum, 0));
        if (home !== undefined) dest = home;
      }
      if (dest !== bucket) moved = true;
      if (!next[dest]) next[dest] = [];
      next[dest].push(s);
    });
  });
  return moved ? next : map;
}

export function zipCustomSections(
  prev: Record<number, CustomSection[]>,
  packed: CustomSection[],
  layout?: CustomBucketLayout
): Record<number, CustomSection[]> {
  const rows = layout ? followPageAnchors(Object.values(prev || {}).flat(), packed, layout) : packed;
  const byId = new Map(rows.map((s) => [s.id, s]));
  const next: Record<number, CustomSection[]> = {};
  Object.entries(prev || {}).forEach(([k, list]) => {
    const bucket = parseInt(k, 10) || 0;
    (list || []).forEach((s) => {
      const row = byId.get(s.id);
      if (!row) return;
      if (!next[bucket]) next[bucket] = [];
      next[bucket].push(row);
      byId.delete(s.id);
    });
  });
  byId.forEach((s) => {
    const dest = isSoloPage(s) ? 0 : majorOfSectionNum(s.sectionNum, 0);
    if (!next[dest]) next[dest] = [];
    next[dest].push(s);
  });
  return layout ? refileCustomBuckets(next, layout) : next;
}

function hiddenMajorSet(hiddenIds: string[] | undefined): Set<number> {
  const set = new Set<number>();
  (hiddenIds || []).forEach((id) => {
    const exact = /^s(\d+)$/.exec(String(id));
    if (exact) set.add(parseInt(exact[1], 10));
    const dotted = /^s(\d+)_/.exec(String(id));
    if (dotted) set.add(parseInt(dotted[1], 10));
  });
  return set;
}


/**
 * Custom-only majors the canvas paints after the visible template groups. Pass templateMajors (the
 * template's group majors) to also paint any bucket that has sections but no template group, e.g.
 * WSP Endurance key 7 (the template has no 7) holding a custom major 7 and its sections.
 */
export function standaloneCustomMajors(
  customSections: Record<number, CustomSection[]>,
  templateMajorCount: number,
  hiddenIds?: string[],
  templateMajors?: number[]
): number[] {
  const hiddenMajors = hiddenMajorSet(hiddenIds);
  const stripped = (hiddenIds || []).length >= 20 || hiddenMajors.size >= 8;
  const out = new Set<number>();
  const cap = templateMajorCount;

  Object.values(customSections || {}).forEach((list) => {
    (list || []).forEach((s) => {
      if (isSoloPage(s)) return;
      const standalone =
        s.level === 1 || String(s.sectionNum || '').indexOf('.') === -1;
      if (!standalone) return;
      const n = majorOfSectionNum(s.sectionNum, 0);
      if (n <= 1) return;
      if (n > cap) {
        out.add(n);
        return;
      }
      if (hiddenMajors.has(n) || stripped) out.add(n);
    });
  });

  Object.keys(customSections || {}).forEach((k) => {
    const n = parseInt(k, 10);
    if (!n || n <= 1) return;
    const list = customSections[n] || [];
    if (!list.some((s) => s.level === 1)) return;
    if (n > cap || hiddenMajors.has(n) || stripped) out.add(n);
  });

  if (templateMajors) {
    const groups = new Set(templateMajors);
    Object.entries(customSections || {}).forEach(([k, list]) => {
      const n = parseInt(k, 10);
      if (!n || n < 1 || groups.has(n)) return;
      if ((list || []).some((s) => !isSoloPage(s))) out.add(n);
    });
  }

  return [...out].sort((a, b) => a - b);
}

/** The custom-only majors OmBuilder hands the canvas (extraMajors). */
export function builderExtraMajors(
  customSections: Record<number, CustomSection[]>,
  tpl: { majorSectionCount: number; sectionGroups: { major: number }[] },
  hiddenIds?: string[]
): number[] {
  return standaloneCustomMajors(customSections, tpl.majorSectionCount, hiddenIds, tpl.sectionGroups.map((g) => g.major));
}

/** The majors the builder canvas paints, in order: visible template groups and custom-only majors. */
export function canvasMajors(
  groupMajors: number[],
  isHiddenMajor: (major: number) => boolean,
  extraMajors: number[]
): { major: number; customOnly: boolean }[] {
  const visible = groupMajors.filter((m) => !isHiddenMajor(m));
  const visibleSet = new Set(visible);
  return [
    ...visible.map((major) => ({ major, customOnly: false })),
    ...extraMajors.filter((m) => !visibleSet.has(m)).map((major) => ({ major, customOnly: true })),
  ].sort((a, b) => a.major - b.major);
}
