/**
 * FloBoy station types for document numbers.
 * Brand prefix FP + station code (e.g. CTX) are config, not hard-coded in UI/parsers.
 * More stations may be added later; Cortex is first (VERT 2026-10-28).
 */
export const FLOBOY_BRAND_PREFIX = 'FP' as const;

export interface FloBoyStation {
  /** Stable id for form state / APIs. */
  id: string;
  /** Generator label. */
  label: string;
  /** Station code in the number: FP-<code>-<doc#>-<docType>-REV… */
  code: string;
}

export const FLOBOY_STATIONS: readonly FloBoyStation[] = [
  { id: 'cortex', label: 'Cortex', code: 'CTX' },
] as const;

export function floboyStationById(id: string | null | undefined): FloBoyStation | undefined {
  const key = String(id || '').trim().toLowerCase();
  if (!key) return undefined;
  return FLOBOY_STATIONS.find((s) => s.id === key);
}

export function floboyStationByCode(code: string | null | undefined): FloBoyStation | undefined {
  const key = String(code || '').trim().toUpperCase();
  if (!key) return undefined;
  return FLOBOY_STATIONS.find((s) => s.code.toUpperCase() === key);
}

/** Alternation of station codes for regex builders (e.g. CTX). */
export function floboyStationCodesAlternation(): string {
  return FLOBOY_STATIONS.map((s) => s.code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
}
