/**
 * Assign TOC page numbers from THIS document's print model.
 * Never use the sample-template (PLAYA / REVB) page column.
 *
 * Print model (matches om-pdf-export @page + breaks):
 *   p1 Cover | p2 Revision | p3+ TOC (36 lines / page) |
 *   each major section starts a new page |
 *   overflow inside a major from text + figures + tables.
 * Pack majors (WET 7+, PS 6+) stay page 0 → printed as X.
 */

import type { TocEntry } from './om-template';

const LINES_PER_TOC_PAGE = 36;
const CHARS_PER_BODY_PAGE = 2400;

export function stampLiveTocPages(
  entries: TocEntry[],
  isPackMajor: (major: number) => boolean,
  estimate: (sectionNum: string) => number
): TocEntry[] {
  if (!entries.length) return entries;

  let packStart = 99;
  for (let m = 1; m <= 30; m++) {
    if (isPackMajor(m)) {
      packStart = m;
      break;
    }
  }

  const tocPages = Math.max(1, Math.ceil(entries.length / LINES_PER_TOC_PAGE));
  // cover (1) + revision (2) + TOC starting at 3
  let nextPage = 2 + tocPages;

  let curMaj = -1;
  let majStart = nextPage;
  let used = 0;

  const flushMajor = () => {
    if (curMaj < 0) return;
    const pages = Math.max(1, Math.ceil(used));
    nextPage = majStart + pages;
  };

  return entries.map((e) => {
    const maj = parseInt(String(e.num).split('.')[0], 10) || 0;
    if (maj >= packStart || isPackMajor(maj)) {
      if (curMaj >= 0 && curMaj < packStart) {
        flushMajor();
        curMaj = -1;
      }
      return { ...e, page: 0 };
    }

    if (maj !== curMaj) {
      flushMajor();
      curMaj = maj;
      majStart = nextPage;
      used = 0.2;
    }

    const page = majStart + Math.floor(used);
    used += Math.max(0.07, estimate(e.num) || 0.07);
    return { ...e, page };
  });
}

/** Rough page-fraction for one TOC heading from body text + media counts. */
export function estimateSectionCost(opts: {
  chars: number;
  images?: number;
  tables?: number;
  alerts?: number;
  plates?: number;
}): number {
  const images = opts.images || 0;
  const tables = opts.tables || 0;
  const alerts = opts.alerts || 0;
  const plates = opts.plates || 0;
  return (
    0.08 +
    Math.max(0, opts.chars) / CHARS_PER_BODY_PAGE +
    images * 0.45 +
    tables * 0.4 +
    alerts * 0.12 +
    plates * 0.5
  );
}
