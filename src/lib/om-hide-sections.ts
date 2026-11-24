import type { FixedSection } from './om-template';
import { majorBodyFieldId } from './om-template';


export function idsForMajor(fixed: FixedSection[], major: number): string[] {
  const prefix = String(major) + '.';
  const ids = fixed
    .filter(([, , num]) => num === String(major) || num.startsWith(prefix))
    .map(([id]) => id);
  const body = majorBodyFieldId(major);
  if (!ids.includes(body)) ids.push(body);
  return ids;
}


export function idsForAllSections(fixed: FixedSection[], majorCount: number): string[] {
  const ids: string[] = [];
  const last = Math.max(1, majorCount || 1);
  for (let n = 1; n <= last; n++) ids.push(...idsForMajor(fixed, n));
  return Array.from(new Set(ids));
}

export function idsExceptIntroduction(fixed: FixedSection[]): string[] {
  return fixed.filter(([id]) => id !== 's1').map(([id]) => id);
}

export function mergeHidden(current: string[], add: string[]): string[] {
  return Array.from(new Set([...(current || []), ...add]));
}

/**
 * Ids to hide when the user deletes a section.
 * A synthetic parent heading (canvas id s1_7 or slot parent:1.7, with kids s1_7_1 / s1_7_2
 * and no fixed row of its own) also hides its template descendants. Custom sections are
 * not included — a moved/copied section with the same title keeps its own id.
 * A real fixed leaf (s1_7_1) hides only itself.
 */
export function idsForSectionHide(fixed: FixedSection[], id: string): string[] {
  const ids = new Set<string>([id]);
  const templateNum = templateNumForParentHide(fixed, id);
  if (!templateNum) return [id];
  ids.add('parent:' + templateNum);
  ids.add('s' + templateNum.replace(/\./g, '_'));
  const prefix = templateNum + '.';
  for (const [fid, , num] of fixed) {
    if (num === templateNum || num.startsWith(prefix)) ids.add(fid);
  }
  return Array.from(ids);
}

function templateNumForParentHide(fixed: FixedSection[], id: string): string | null {
  if (id.startsWith('parent:')) return id.slice('parent:'.length);
  if (!id.startsWith('s')) return null;
  if (fixed.some(([fid]) => fid === id)) return null;
  const num = id.slice(1).replace(/_/g, '.');
  if (!/^\d+(\.\d+)+$/.test(num)) return null;
  const prefix = num + '.';
  return fixed.some(([, , n]) => n === num || n.startsWith(prefix)) ? num : null;
}

/** True when the subgroup's parent heading was deleted (either canvas id or parent slot). */
export function isHiddenParentGroup(key: string, hidden: string[] | undefined | null): boolean {
  const k = String(key || '').trim();
  if (!k || !Array.isArray(hidden)) return false;
  return hidden.includes('parent:' + k) || hidden.includes('s' + k.replace(/\./g, '_'));
}

/**
 * How many template subsections go with a template major when it is deleted (those still in the book).
 * Custom sections filed under that major are not counted: deleting the major hides template sections
 * only, and the custom ones stay in the book and in print (renumbered under the major's number).
 */
export function majorSubsectionCount(fixed: FixedSection[], major: number, overrides: { hidden?: string[] } | null | undefined): number {
  const hidden = new Set(overrides?.hidden || []);
  const prefix = String(major) + '.';
  return fixed.filter(([id, , num]) => num.startsWith(prefix) && !hidden.has(id)).length;
}
