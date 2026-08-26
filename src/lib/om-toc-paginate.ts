/** Stamp TOC pages from heading positions. Body starts at page 4. */

const BODY_START = 4;
const CONTENT_IN = 11 - 0.55 - 0.55;
const PAGE_PX = CONTENT_IN * 96;

function headingNum(text: string): string {
  const m = String(text || '').trim().match(/^Section\s+(\d+(?:\.\d+)*)\b/i);
  return m ? m[1] : '';
}

export function applyMeasuredTocPages(doc: Document): Record<string, number> {
  const headings = Array.from(
    doc.querySelectorAll('h2.om-major-heading, h3.om-sub-heading, h4.om-sub-heading')
  ) as HTMLElement[];

  const origin = headings[0]?.offsetTop || 0;
  const byNum: Record<string, number> = {};
  let maxPage = BODY_START;
  headings.forEach((h) => {
    const num = headingNum(h.textContent || '');
    if (!num) return;
    const y = Math.max(0, h.offsetTop - origin);
    const page = BODY_START + Math.floor(y / PAGE_PX);
    byNum[num] = page;
    if (page > maxPage) maxPage = page;
  });

  const lines = Array.from(doc.querySelectorAll('.om-toc .toc-line'));
  let last = BODY_START;
  lines.forEach((line) => {
    const numEl = line.querySelector('.toc-num');
    const pageEl = line.querySelector('.toc-page');
    if (!numEl || !pageEl) return;
    const num = (numEl.textContent || '').trim();
    if (!num) return;
    const measured = byNum[num];
    const page = measured && measured > 0 ? Math.min(measured, maxPage) : last;
    pageEl.textContent = String(page);
    last = page;
  });

  return byNum;
}
