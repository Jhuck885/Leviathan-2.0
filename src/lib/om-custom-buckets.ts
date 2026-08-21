import type { CustomSection } from '@/components/OmSectionInsert';

/** First digit of a section number ("12.1" → 12). */
export function majorOfSectionNum(num: string, fallback: number): number {
  const n = parseInt(String(num || '').split('.')[0], 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/** Level 1 (or a whole-number section) that is its own major, not a child of another. */
export function isStandaloneMajorCustom(
  s: { level: 1 | 2 | 3; sectionNum: string },
  templateMajorCount: number
): boolean {
  const maj = majorOfSectionNum(s.sectionNum, 0);
  if (s.level === 1) return maj > 0;
  return String(s.sectionNum).indexOf('.') === -1 && maj > templateMajorCount;
}

/**
 * Re-home every custom under the major implied by its section number.
 * Fixes Level 1 "Section 12" being stored under Section 11.
 */
export function rebucketCustomSections(
  map: Record<number, CustomSection[]>
): Record<number, CustomSection[]> {
  const out: Record<number, CustomSection[]> = {};
  Object.entries(map || {}).forEach(([k, list]) => {
    const fallback = parseInt(k, 10) || 0;
    (list || []).forEach((s) => {
      const dest = majorOfSectionNum(s.sectionNum, fallback);
      if (!out[dest]) out[dest] = [];
      if (!out[dest].some((x) => x.id === s.id)) out[dest].push(s);
    });
  });
  return out;
}
