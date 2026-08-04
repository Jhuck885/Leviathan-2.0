/**
 * HMI plate image sources for Section 3.5.
 * Prefer same-origin files under public/om-presets/hmi/ for reliable PDF capture.
 * Optional absolute/data URLs can override a page entry.
 */

function platePath(page: number): string {
  return `/om-presets/hmi/hmi-page-${String(page).padStart(2, '0')}.jpg`;
}

export const HMI_PAGE_DATA_URLS: Record<number, string> = {
  1: platePath(1),
  2: platePath(2),
  3: platePath(3),
  4: platePath(4),
  5: platePath(5),
  6: platePath(6),
  7: platePath(7),
  8: platePath(8),
  9: platePath(9),
  10: platePath(10),
  11: platePath(11),
  12: platePath(12),
  13: platePath(13),
  14: platePath(14),
  15: platePath(15),
  16: platePath(16),
  17: platePath(17),
  18: platePath(18),
  19: platePath(19),
  20: platePath(20),
  21: platePath(21),
  22: platePath(22),
  23: platePath(23),
  24: platePath(24),
  25: platePath(25),
  26: platePath(26),
  27: platePath(27),
  28: platePath(28),
  29: platePath(29),
};
