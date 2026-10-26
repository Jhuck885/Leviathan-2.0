import { bareRevision } from '@/domain/document-number';
import { IFA_REVISIONS, IFR_REVISIONS } from '@/domain/config/taxonomies';

const ORDER: readonly string[] = ['0', ...IFR_REVISIONS, ...IFA_REVISIONS];

/** Place in the revision scheme (0, then 0.1–0.5, then A–E), or null for anything else. */
export function revisionRank(rev: string | null | undefined): number | null {
  const i = ORDER.indexOf(bareRevision(String(rev || '')).toUpperCase());
  return i < 0 ? null : i;
}

/** True when `next` comes after `current`. Revisions outside the scheme are not judged here. */
export function isLaterRevision(next: string, current: string | null | undefined): boolean {
  const a = revisionRank(next);
  const b = revisionRank(current);
  return a === null || b === null || a > b;
}
