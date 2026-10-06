import type { FixedSection } from './om-template';
import { majorBodyFieldId } from './om-template';

/** Field ids that belong to a major (s2, s2_1, …). */
export function idsForMajor(fixed: FixedSection[], major: number): string[] {
  const prefix = String(major) + '.';
  const ids = fixed
    .filter(([, , num]) => num === String(major) || num.startsWith(prefix))
    .map(([id]) => id);
  const body = majorBodyFieldId(major);
  if (!ids.includes(body)) ids.push(body);
  return ids;
}

/** Every preset section, including Section 1. Used to clear a document down to pages and text boxes. */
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
