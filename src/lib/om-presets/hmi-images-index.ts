/**
 * HMI Section 3.5 image paths (public/om-presets/hmi/).
 *
 * Uploaded set (98 files):
 *   table-note.jpg
 *   hmi-page-01.jpg … hmi-page-97.jpg
 */

export const HMI_TABLE_NOTE_SRC = '/om-presets/hmi/table-note.jpg';

/** Screen screenshot by 1-based index (hmi-page-01 pairs with first entry). */
export function hmiImageSrc(index1Based: number): string {
  const n = String(index1Based).padStart(2, '0');
  return `/om-presets/hmi/hmi-page-${n}.jpg`;
}

/** Alias used by older plate helpers */
export function hmiPageSrc(page: number): string {
  return hmiImageSrc(page);
}

/** @deprecated sequential map for any legacy callers */
export const HMI_PAGE_DATA_URLS: Record<number, string> = Object.fromEntries(
  Array.from({ length: 97 }, (_, i) => [i + 1, hmiImageSrc(i + 1)])
);
