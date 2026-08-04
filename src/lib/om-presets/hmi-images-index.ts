/**
 * HMI Section 3.5 image paths (same-origin under public/om-presets/hmi/).
 *
 * Expected files:
 *   table-note.jpg          — note / legend (shown first)
 *   hmi-image-01.jpg … N    — one screenshot per screen entry (order = number)
 *
 * Fallbacks also tried: hmi-page-XX.jpg (legacy plate names).
 */

export const HMI_TABLE_NOTE_SRC = '/om-presets/hmi/table-note.jpg';

/** Screen screenshot by 1-based index (pairs with HMI_ENTRIES order). */
export function hmiImageSrc(index1Based: number): string {
  const n = String(index1Based).padStart(2, '0');
  return `/om-presets/hmi/hmi-image-${n}.jpg`;
}

/** Legacy plate path (optional). */
export function hmiPageSrc(page: number): string {
  const n = String(page).padStart(2, '0');
  return `/om-presets/hmi/hmi-page-${n}.jpg`;
}

/** @deprecated use hmiImageSrc — kept so old imports still resolve */
export const HMI_PAGE_DATA_URLS: Record<number, string> = Object.fromEntries(
  Array.from({ length: 98 }, (_, i) => [i + 1, hmiImageSrc(i + 1)])
);
