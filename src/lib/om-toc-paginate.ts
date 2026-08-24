/**
 * Measurement helper kept for later Windows-host pagination.
 * Do NOT call this from exportOmPdf: offsetHeight in the print popup
 * is not letter-page geometry, so it inflated TOC to ~4 pages and
 * stamped Section 1 as page 7 on a 28-page book.
 */

export function applyMeasuredTocPages(_doc: Document): Record<string, number> {
  return {};
}
