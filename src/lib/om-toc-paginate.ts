/**
 * Stamp TOC page numbers from the laid-out document, not the sample-template TOC.
 *
 * Print geometry (must match om-pdf-export @page):
 *   letter 11in, top+bottom margin 0.55in each → 9.9in usable.
 * Forced breaks: cover, revision, TOC, each .om-major-section.
 */

const PAGE_IN = 11;
const MARGIN_IN = 0.55;
const USABLE_IN = PAGE_IN - MARGIN_IN * 2;
const PX_PER_IN = 96;
const USABLE_PX = USABLE_IN * PX_PER_IN;

function pagesForHeight(px: number): number {
  if (!px || px < 8) return 1;
  return Math.max(1, Math.ceil(px / USABLE_PX));
}

function offsetWithin(el: HTMLElement, ancestor: HTMLElement): number {
  let y = 0;
  let n: HTMLElement | null = el;
  while (n && n !== ancestor) {
    y += n.offsetTop;
    n = n.offsetParent as HTMLElement | null;
  }
  return Math.max(0, y);
}

function sectionNumFromHeading(el: HTMLElement): string {
  const attr = (el.getAttribute('data-sec-num') || '').trim();
  if (attr) return attr;
  const text = (el.textContent || '').trim();
  const m = text.match(/^Section\s+(\d+(?:\.\d+)*)\b/i);
  return m ? m[1] : '';
}

/**
 * Walk the print document and write measured page numbers onto .toc-page cells.
 * Pack rows that already say X stay X.
 */
export function applyMeasuredTocPages(doc: Document): Record<string, number> {
  const pageMap: Record<string, number> = {};
  let page = 0;

  const consumeBlock = (el: HTMLElement | null, forceNewPage: boolean): number => {
    if (!el) return page;
    if (forceNewPage || page === 0) page += 1;
    const start = page;
    const extra = pagesForHeight(el.offsetHeight) - 1;
    page = start + extra;
    return start;
  };

  consumeBlock(doc.querySelector('.om-cover') as HTMLElement | null, true);
  consumeBlock(doc.querySelector('.om-revision') as HTMLElement | null, true);
  consumeBlock(doc.querySelector('.om-toc') as HTMLElement | null, true);

  const majors = Array.from(doc.querySelectorAll('.om-major-section')) as HTMLElement[];
  majors.forEach((sec) => {
    const start = consumeBlock(sec, true);
    const heads = Array.from(
      sec.querySelectorAll('h2.om-major-heading, h3.om-sub-heading, h4.om-sub-heading, [data-sec-num]')
    ) as HTMLElement[];
    heads.forEach((hd) => {
      const num = sectionNumFromHeading(hd);
      if (!num) return;
      const rel = offsetWithin(hd, sec);
      const local = Math.floor(rel / USABLE_PX);
      pageMap[num] = start + local;
    });
  });

  const lastPage = Math.max(page, 1);

  doc.querySelectorAll('.toc-line').forEach((line) => {
    const numEl = line.querySelector('.toc-num');
    const pageEl = line.querySelector('.toc-page');
    if (!numEl || !pageEl) return;
    const num = (numEl.textContent || '').trim();
    const current = (pageEl.textContent || '').trim();
    if (current === 'X') return;

    let p = pageMap[num];
    if (!p) {
      const parts = num.split('.');
      for (let i = parts.length - 1; i > 0; i--) {
        const parent = parts.slice(0, i).join('.');
        if (pageMap[parent]) {
          p = pageMap[parent];
          break;
        }
      }
    }
    if (p) pageEl.textContent = String(Math.min(p, lastPage));
  });

  return pageMap;
}
