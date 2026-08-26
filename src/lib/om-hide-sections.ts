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

/** Every preset field except Section 1 Introduction (s1). */
export function idsExceptIntroduction(fixed: FixedSection[]): string[] {
  return fixed.filter(([id]) => id !== 's1').map(([id]) => id);
}

export function mergeHidden(current: string[], add: string[]): string[] {
  return Array.from(new Set([...(current || []), ...add]));
}
