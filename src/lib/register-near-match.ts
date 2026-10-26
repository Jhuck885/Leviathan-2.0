import { parseDocumentNumber } from '@/domain/document-number';
import { isDocumentNumber } from './om-number-target';

/** The register fields the close-match lookup reads. */
export type NearMatchRow = {
  documentNumber: string;
  client?: string | null;
  description?: string | null;
  status?: string | null;
};

/** Most edits the typed project number may be from a register number's. The REV must match exactly. */
export const NEAR_MATCH_MAX_EDITS = 2;
/** Longest typed number the lookup reads. */
export const NEAR_MATCH_MAX_INPUT = 200;

/** Case, the kind of dash, and spacing do not count: upper case, hyphens, single spaces, none around dashes. */
export function normalizeNumberText(s: unknown): string {
  return String(s ?? '')
    .toUpperCase()
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/\s*-\s*/g, '-')
    .trim();
}

/** True when the input is worth a register lookup: MCI-<…>-REV<x>, any dash kind. */
export function looksLikeMciNumber(s: unknown): boolean {
  const n = normalizeNumberText(s);
  return n.length <= NEAR_MATCH_MAX_INPUT && /^MCI-[A-Z]{2,3}-.+-REV[0-9A-Z.]+$/.test(n);
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Levenshtein distance, stopping early once it passes `max`. */
export function editDistance(a: string, b: string, max = Infinity): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (cur[j] < best) best = cur[j];
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

/**
 * A register number the typed one is probably meant to be: same division, client and description
 * (exact, after normalizeNumberText), the same REV (a different REV is a different document), the
 * project number at most NEAR_MATCH_MAX_EDITS edits away, and the same doc type when the input has one. The typed number
 * may leave the doc type out. Returned in hyphen form so it passes checkNumberTarget; null when
 * nothing is close, or when the input already is that register number. A Current row wins a tie.
 */
export function closeRegisterMatch(typed: unknown, rows: readonly NearMatchRow[]): string | null {
  if (!looksLikeMciNumber(typed)) return null;
  const t = normalizeNumberText(typed);
  let best: { n: string; d: number; current: boolean } | null = null;
  for (const row of rows) {
    const stored = String(row?.documentNumber || '').trim();
    const client = normalizeNumberText(row?.client);
    const desc = normalizeNumberText(row?.description);
    if (!stored || !client || !desc) continue;
    const parsed = parseDocumentNumber(stored) || parseDocumentNumber(stored.replace(/[\u2013\u2014]/g, '-'));
    if (!parsed) continue;
    const m = t.match(
      new RegExp(`^MCI-${parsed.projectType}-([^-]+)-${escapeRe(client)}-${escapeRe(desc)}(?:-([A-Z]{2,4}))?-REV([0-9A-Z.]+)$`)
    );
    if (!m) continue;
    const [, project, docType, rev] = m;
    if (docType && docType !== parsed.docType.toUpperCase()) continue;
    if (rev !== normalizeNumberText(parsed.revision)) continue;
    const d = editDistance(project, normalizeNumberText(parsed.projectNumber), NEAR_MATCH_MAX_EDITS);
    if (d > NEAR_MATCH_MAX_EDITS) continue;
    // Typed exactly (doc type included): nothing to suggest.
    if (d === 0 && docType) continue;
    const candidate = stored.replace(/[\u2013\u2014]/g, '-');
    if (!isDocumentNumber(candidate)) continue;
    const current = String(row?.status || '') === 'Current';
    if (!best || d < best.d || (d === best.d && current && !best.current)) best = { n: candidate, d, current };
  }
  return best ? best.n : null;
}
