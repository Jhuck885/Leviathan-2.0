import type { FixedSection } from '@/lib/om-template';
import { depthOf, parentOf } from '@/lib/om-section-numbering';


export function fieldIdFromSectionNum(num: string): string {
  return 's' + String(num || '').replace(/\./g, '_');
}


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


export function impliedParentNum(templateNum: string, fixed: FixedSection[]): string | null {
  const parent = parentOf(templateNum);
  if (depthOf(parent) < 2) return null;
  if (fixed.some(([, , num]) => num === parent)) return null;
  return parent;
}
