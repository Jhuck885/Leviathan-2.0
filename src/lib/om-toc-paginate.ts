/** Stamp TOC pages by walking the print-shell rows the same way Chrome paginates. */

const PAGE_IN = 11;
const MARGIN_IN = 0.55;
const HEADER_PX = 52;
const PAGE_PX = (PAGE_IN - MARGIN_IN - MARGIN_IN) * 96 - HEADER_PX;

function headingNum(text: string): string {
  const m = String(text || '')
    .trim()
    .match(/^Section\s+(\d+(?:\.\d+)*)\b/i);
  return m ? m[1] : '';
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
  let tocPages = toc ? 1 : 0;
  if (toc) {
    const h = Math.max(toc.scrollHeight || 0, toc.offsetHeight || 0);
    tocPages = Math.max(1, Math.ceil(h / PAGE_PX));
  }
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
    root.style.width = '8.5in';
    root.style.maxWidth = '8.5in';
  }

  const start = frontPages(doc) + 1;
  const byNum: Record<string, number> = {};
  const rows = bodyUnits(doc);

  let page = start;
  let used = 0;

  rows.forEach((row) => {
    const h = Math.max(row.getBoundingClientRect().height, row.offsetHeight, 1);
    const keep = row.classList.contains('om-shell-keep');
    const pack = row.classList.contains('om-pack-break') || !!row.querySelector('.om-pack-break');

    if (pack && used > 12) {
      page += 1;
      used = 0;
    } else if (keep && used > 16 && used + h > PAGE_PX) {
      page += 1;
      used = 0;
    }

    stampHeadings(row, page, byNum);

    if (h <= PAGE_PX - used) {
      used += h;
      if (used >= PAGE_PX - 8) {
        page += 1;
        used = 0;
      }
    } else {
      let left = h - (PAGE_PX - used);
      page += 1;
      while (left > PAGE_PX) {
        page += 1;
        left -= PAGE_PX;
      }
      used = Math.max(0, left);
    }
  });

  if (!rows.length) {
    const headings = Array.from(
      doc.querySelectorAll('h2.om-major-heading, h3.om-sub-heading, h4.om-sub-heading')
    ) as HTMLElement[];
    const origin = headings[0]?.getBoundingClientRect().top || 0;
    headings.forEach((el) => {
      const num = headingNum(el.textContent || '');
      if (!num) return;
      const y = Math.max(0, el.getBoundingClientRect().top - origin);
      const p = start + Math.floor(y / PAGE_PX);
      if (!byNum[num]) byNum[num] = p;
    });
  }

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
    const fallback = pageEl.querySelector('.toc-fallback');
    if (fallback) fallback.textContent = String(pageNum);
    else if (!pageEl.querySelector('a')) pageEl.textContent = String(pageNum);
    last = pageNum;
  });

  return byNum;
}
