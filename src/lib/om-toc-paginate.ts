/** Stamp TOC pages from heading positions in the print document. */

const PAGE_IN = 11;
const MARGIN_IN = 0.55;
const HEADER_PX = 56;
const PAGE_PX = (PAGE_IN - MARGIN_IN - MARGIN_IN) * 96 - HEADER_PX;

function headingNum(text: string): string {
  const m = String(text || '')
    .trim()
    .match(/^Section\s+(\d+(?:\.\d+)*)\b/i);
  return m ? m[1] : '';
}

function yFrom(el: HTMLElement, root: HTMLElement): number {
  const a = el.getBoundingClientRect();
  const b = root.getBoundingClientRect();
  return a.top - b.top;
}

function pageCountOf(el: HTMLElement | null, minPages = 1): number {
  if (!el) return minPages;
  const h = Math.max(el.scrollHeight || 0, el.offsetHeight || 0);
  if (h <= 0) return minPages;
  return Math.max(minPages, Math.ceil(h / PAGE_PX));
}

export function applyMeasuredTocPages(doc: Document): Record<string, number> {
  const root = (doc.getElementById('om-root') as HTMLElement) || doc.body;
  const cover = doc.querySelector('.om-cover') as HTMLElement | null;
  const rev = doc.querySelector('.om-revision') as HTMLElement | null;
  const toc = doc.querySelector('.om-toc') as HTMLElement | null;
  const shell = doc.querySelector('table.om-print-shell') as HTMLElement | null;

  const coverPages = cover ? 1 : 0;
  const revPages = rev ? 1 : 0;
  const tocPages = pageCountOf(toc, toc ? 1 : 0);
  const bodyStart = Math.max(1, coverPages + revPages + tocPages + (shell || !cover ? 1 : 0) - (shell ? 0 : 0));
  const firstBodyPage = coverPages + revPages + tocPages + 1;

  const headings = Array.from(
    doc.querySelectorAll('h2.om-major-heading, h3.om-sub-heading, h4.om-sub-heading')
  ) as HTMLElement[];

  const originEl = shell || headings[0] || root;
  const origin = originEl ? originEl.getBoundingClientRect().top : 0;

  const byNum: Record<string, number> = {};
  headings.forEach((h) => {
    const num = headingNum(h.textContent || '');
    if (!num) return;
    const y = Math.max(0, h.getBoundingClientRect().top - origin);
    const page = firstBodyPage + Math.floor(y / PAGE_PX);
    if (!byNum[num] || page < byNum[num]) byNum[num] = page;
  });

  const lines = Array.from(doc.querySelectorAll('.om-toc .toc-line'));
  let last = firstBodyPage;
  lines.forEach((line) => {
    const numEl = line.querySelector('.toc-num');
    const pageEl = line.querySelector('.toc-page');
    if (!numEl || !pageEl) return;
    const num = (numEl.textContent || '').trim();
    if (!num) return;
    const existing = (pageEl.textContent || '').trim();
    if (existing === 'X') return;
    const measured = byNum[num];
    const page = measured && measured > 0 ? measured : last;
    pageEl.textContent = String(page);
    last = page;
  });

  return byNum;
}
