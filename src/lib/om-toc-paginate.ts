/**
 * Stamp TOC page numbers from heading positions in the print popup.
 * Cover + revision + TOC occupy pages 1–3. Body starts at 4.
 * Pack / Acrobat rows that already say X are left alone.
 */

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
  if (!headings.length) return {};

  const origin = headings[0].offsetTop;
  const byNum: Record<string, number> = {};
  headings.forEach((h) => {
    const num = headingNum(h.textContent || '');
    if (!num) return;
    const y = Math.max(0, h.offsetTop - origin);
    byNum[num] = BODY_START + Math.floor(y / PAGE_PX);
  });

  const lines = Array.from(doc.querySelectorAll('.om-toc .toc-line'));
  lines.forEach((line) => {
    const numEl = line.querySelector('.toc-num');
    const pageEl = line.querySelector('.toc-page');
    if (!numEl || !pageEl) return;
    const num = (numEl.textContent || '').trim();
    const cur = (pageEl.textContent || '').trim();
    if (!num || cur === 'X') return;
    if (byNum[num]) pageEl.textContent = String(byNum[num]);
  });

  return byNum;
}
