import type { CustomSection } from '@/components/OmSectionInsert';

export function majorOfSectionNum(num: string, fallback: number): number {
  const n = parseInt(String(num || '').split('.')[0], 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/** A page by itself. Not a numbered section. Survives a save that dropped the flag. */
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
  s: { level: 1 | 2 | 3; sectionNum: string },
  templateMajorCount: number
): boolean {
  const maj = majorOfSectionNum(s.sectionNum, 0);
  if (s.level === 1) return maj > 0;
  return String(s.sectionNum).indexOf('.') === -1 && maj > templateMajorCount;
}

/** Keep the section number the writer saved. Do not slide 12+ down onto 6, 7, or 8. */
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

/** Put renumbered sections back in the bucket they already lived in. */
export function zipCustomSections(
  prev: Record<number, CustomSection[]>,
  packed: CustomSection[]
): Record<number, CustomSection[]> {
  const byId = new Map(packed.map((s) => [s.id, s]));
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
  return next;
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
 * Custom Level 1 blocks that must render because their template major
 * is hidden/removed, or they sit past the template.
 */
export function standaloneCustomMajors(
  customSections: Record<number, CustomSection[]>,
  templateMajorCount: number,
  hiddenIds?: string[]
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

  return [...out].sort((a, b) => a - b);
}
