import { equalColWidths } from './om-media';

export const COL_WIDTH_MIN = 8;
export const COL_WIDTH_MAX = 92;
export const TABLE_WIDTH_MIN = 40;
export const TABLE_WIDTH_MAX = 100;

export function resolvedTableWidth(stored?: number): number {
  if (typeof stored !== 'number' || Number.isNaN(stored)) return 100;
  return Math.min(TABLE_WIDTH_MAX, Math.max(TABLE_WIDTH_MIN, Math.round(stored)));
}

export function resolvedColWidths(headers: string[], stored?: number[]): number[] {
  const n = headers.length;
  if (n <= 0) return [];
  if (stored && stored.length === n) {
    return normalizeColWidths(stored);
  }
  return equalColWidths(n);
}

export function normalizeColWidths(widths: number[]): number[] {
  const n = widths.length;
  if (n <= 0) return [];
  if (n === 1) return [100];
  const min = COL_WIDTH_MIN;
  const raw = widths.map((w) => {
    const n = typeof w === 'number' && !Number.isNaN(w) ? w : 0;
    return Math.max(min, n);
  });
  const sum = raw.reduce((a, b) => a + b, 0) || 1;
  const out = raw.map((w) => Math.round((w / sum) * 1000) / 10);
  const drift = Math.round((100 - out.reduce((a, b) => a + b, 0)) * 10) / 10;
  out[out.length - 1] = Math.round((out[out.length - 1] + drift) * 10) / 10;
  return out;
}

/** Set one column to pct. Other columns keep their relative share of the leftover. */
export function setColWidthAt(widths: number[], index: number, pct: number): number[] {
  const n = widths.length;
  if (n <= 0) return [];
  if (n === 1) return [100];
  if (index < 0 || index >= n) return normalizeColWidths(widths);

  const min = COL_WIDTH_MIN;
  const max = 100 - min * (n - 1);
  const target = Math.min(max, Math.max(min, Math.round(pct)));

  const others = widths.map((w, i) => (i === index ? 0 : Math.max(min, w)));
  const otherSum = others.reduce((a, b) => a + b, 0) || 1;
  const remain = 100 - target;

  const out = widths.map((_, i) => {
    if (i === index) return target;
    return Math.round((others[i] / otherSum) * remain * 10) / 10;
  });

  const drift = Math.round((100 - out.reduce((a, b) => a + b, 0)) * 10) / 10;
  const adjust = index === n - 1 ? 0 : n - 1;
  out[adjust] = Math.round((out[adjust] + drift) * 10) / 10;
  return out;
}
