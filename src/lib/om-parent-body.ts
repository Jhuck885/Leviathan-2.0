import type { FixedSection } from '@/lib/om-template';
import { depthOf, parentOf } from '@/lib/om-section-numbering';

/** 1.3 → s1_3, 5.10 → s5_10 */
export function fieldIdFromSectionNum(num: string): string {
  return 's' + String(num || '').replace(/\./g, '_');
}

/** True when the accordion key is a real section number with no matching fixed field. */
export function groupNeedsParentBody(
  groupKey: string,
  childFieldIds: string[],
  fixed: FixedSection[]
): boolean {
  const key = String(groupKey || '').trim();
  if (!/^\d+\.\d+/.test(key)) return false;
  const hit = fixed.some(([, , num]) => num === key);
  if (hit) return false;
  const want = fieldIdFromSectionNum(key);
  if (childFieldIds.includes(want)) return false;
  return true;
}

/** 5.10.1 → 5.10 when 5.10 is only a heading, not its own field. */
export function impliedParentNum(templateNum: string, fixed: FixedSection[]): string | null {
  const parent = parentOf(templateNum);
  if (depthOf(parent) < 2) return null;
  if (fixed.some(([, , num]) => num === parent)) return null;
  return parent;
}
