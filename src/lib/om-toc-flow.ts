import type { TocEntry } from './om-template';

/** Cover + revision + TOC occupy pages 1–3. Body starts at 4. */
const BODY_START = 4;

/**
 * When the writer stripped the go-by and built their own book (MNT, keep-intro,
 * lots of hidden presets), official PLH page numbers are meaningless.
 * Assign pages as a flowing Word doc: body starts at 4, new Level 1 only
 * bumps the page when we still force a pack break.
 */
export function shouldIgnoreOfficialPages(opts: {
  hiddenCount: number;
  docType?: string;
}): boolean {
  const dt = String(opts.docType || '').toUpperCase();
  if (dt === 'MNT' || dt === 'ENG' || dt === 'PRC') return true;
  return (opts.hiddenCount || 0) >= 20;
}

export function assignFlowingTocPages(
  entries: TocEntry[],
  isPackMajor: (m: number) => boolean
): TocEntry[] {
  let page = BODY_START;
  let lastMajor = 0;
  return entries.map((e) => {
    const major = parseInt(String(e.num).split('.')[0], 10) || 0;
    const pack = isPackMajor(major) || major >= 7;
    if (pack) {
      return { ...e, page: 0 };
    }
    if (e.level === 1 && lastMajor && major !== lastMajor) {
      page += 1;
    }
    lastMajor = major || lastMajor;
    return { ...e, page };
  });
}
