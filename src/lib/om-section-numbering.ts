import type { CustomSection } from '@/components/OmSectionInsert';

/** Parse "1.2.7" → [1, 2, 7] */
export function parseSectionNum(s: string): number[] {
  return s
    .split('.')
    .map((p) => parseInt(p, 10))
    .filter((n) => !isNaN(n));
}

/** Highest second digit under major from a list of section numbers */
export function maxSecondDigit(major: number, nums: string[]): number {
  let max = 0;
  nums.forEach((n) => {
    const p = parseSectionNum(n);
    if (p.length >= 2 && p[0] === major) {
      max = Math.max(max, p[1]);
    }
  });
  return max;
}

/** Highest third digit under major.second from a list of section numbers */
export function maxThirdDigit(major: number, second: number, nums: string[]): number {
  let max = 0;
  nums.forEach((n) => {
    const p = parseSectionNum(n);
    if (p.length >= 3 && p[0] === major && p[1] === second) {
      max = Math.max(max, p[2]);
    }
  });
  return max;
}

/**
 * Renumber custom sections after a delete.
 * Starts past the fixed template numbers, preserves order and level (2 vs 3).
 */
export function renumberCustomSections(
  major: number,
  fixedNums: string[],
  customs: CustomSection[]
): CustomSection[] {
  let nextSecond = maxSecondDigit(major, fixedNums);
  let parentSecond = nextSecond;
  let nextThird = parentSecond > 0 ? maxThirdDigit(major, parentSecond, fixedNums) : 0;

  return customs.map((s) => {
    if (s.level === 2) {
      nextSecond += 1;
      parentSecond = nextSecond;
      nextThird = 0;
      return { ...s, sectionNum: `${major}.${nextSecond}` };
    }
    // level 3 — under current parent (last fixed or last custom 2-level)
    if (parentSecond === 0) {
      // No parent yet; create major.1 as implicit parent context
      nextSecond = 1;
      parentSecond = 1;
      nextThird = 0;
    }
    nextThird += 1;
    return { ...s, sectionNum: `${major}.${parentSecond}.${nextThird}` };
  });
}

/**
 * Remove a custom section. If it is 2-level, also remove its 3-level children.
 * Then renumber remaining customs for that major.
 */
export function deleteAndRenumber(
  major: number,
  fixedNums: string[],
  customs: CustomSection[],
  idToDelete: string
): CustomSection[] {
  const target = customs.find((s) => s.id === idToDelete);
  if (!target) return customs;

  let remaining = customs.filter((s) => s.id !== idToDelete);

  // Deleting a 2-level section also drops its 3-level children
  if (target.level === 2) {
    const prefix = target.sectionNum + '.';
    remaining = remaining.filter((s) => !s.sectionNum.startsWith(prefix));
  }

  return renumberCustomSections(major, fixedNums, remaining);
}
