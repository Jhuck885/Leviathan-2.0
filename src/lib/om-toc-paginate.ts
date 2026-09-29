/** Stamp TOC page numbers from the same page breaks Chrome uses. Cover is page 1. */

const PAGE_IN = 11;
const MARGIN_TOP_IN = 0.55;
const HEADER_PX = 52;
const SLACK_PX = 36;
const PAGE_PX = (PAGE_IN - MARGIN_TOP_IN - MARGIN_TOP_IN) * 96 - HEADER_PX;

function headingNum(text: string): string {
  const m = String(text || '')
    .trim()
    .match(/^Section\s+(\d+(?:\.\d+)*)\b/i);
  return m ? m[1] : '';
}

function pagesFor(height: number, capacity: number): number {
  if (height <= capacity + SLACK_PX) return 1;
  return 1 + pagesFor(height - capacity, capacity);
}

function stampHeadings(el: Element, page: number, byNum: Record<string, number>): void {
  const nodes: Element[] = [];
  if (/^H[2-4]$/.test(el.tagName)) nodes.push(el);
  nodes.push(...Array.from(el.querySelectorAll('h2.om-major-heading, h3.om-sub-heading, h4.om-sub-heading')));
  nodes.forEach((h) => {
    const num = headingNum(h.textContent || '');
    if (num && !byNum[num]) byNum[num] = page;
  });
}

function frontPages(doc: Document): number {
  const cover = doc.querySelector('.om-cover') ? 1 : 0;
  const rev = doc.querySelector('.om-revision') ? 1 : 0;
  const toc = doc.querySelector('.om-toc') as HTMLElement | null;
  const tocPages = toc ? pagesFor(Math.max(toc.scrollHeight || 0, toc.offsetHeight || 0), PAGE_PX) : 0;
  return cover + rev + tocPages;
}

function bodyUnits(doc: Document): HTMLElement[] {
  const root = doc.getElementById('om-root');
  if (!root) return [];
  const units: HTMLElement[] = [];
  Array.from(root.children).forEach((el) => {
    if (
      el.classList.contains('om-cover') ||
      el.classList.contains('om-revision') ||
      el.classList.contains('om-toc')
    ) {
      return;
    }
    if (el.classList.contains('om-print-shell')) {
      units.push(...(Array.from(el.querySelectorAll(':scope > tbody > tr')) as HTMLElement[]));
      return;
    }
    units.push(el as HTMLElement);
  });
  return units;
}

export function applyMeasuredTocPages(doc: Document): Record<string, number> {
  const root = doc.getElementById('om-root') as HTMLElement | null;
  if (root) {
    root.style.width = '7.5in';
    root.style.maxWidth = '7.5in';
    void root.offsetHeight;
  }

  const start = frontPages(doc) + 1;
  const byNum: Record<string, number> = {};
  const rows = bodyUnits(doc);

  let page = start;
  let used = 0;

  rows.forEach((row) => {
    const h = Math.max(row.getBoundingClientRect().height, row.offsetHeight);
    if (h < 2) return;
    const keep = row.classList.contains('om-shell-keep');
    const pack = row.classList.contains('om-pack-break') || !!row.querySelector('.om-pack-break');

    if (pack && used > 12) {
      page += 1;
      used = 0;
    } else if (keep && used > 16 && used + h > PAGE_PX + SLACK_PX) {
      page += 1;
      used = 0;
    }

    stampHeadings(row, page, byNum);

    if (h <= PAGE_PX - used + SLACK_PX) {
      used += h;
    } else {
      let left = h - Math.max(0, PAGE_PX - used);
      page += 1;
      while (left > PAGE_PX + SLACK_PX) {
        page += 1;
        left -= PAGE_PX;
      }
      used = Math.max(0, left);
    }
  });

  const lines = Array.from(doc.querySelectorAll('.om-toc .toc-line'));
  let last = start;
  lines.forEach((line) => {
    const numEl = line.querySelector('.toc-num');
    const pageEl = line.querySelector('.toc-page');
    if (!numEl || !pageEl) return;
    const num = (numEl.textContent || '').trim();
    if (!num) return;
    const measured = byNum[num];
    const pageNum = measured && measured > 0 ? measured : last;
    pageEl.textContent = String(pageNum);
    last = pageNum;
  });

  return byNum;
}
