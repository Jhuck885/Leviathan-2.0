

import { compareSectionNums } from './om-section-numbering';
import type { MediaMap, SectionPdfAttachment } from './om-media';
import type { FixedSection } from './om-template';
import { isHidden, resolveSectionNum, type SectionOverrides } from './om-section-overrides';
import { measurePrintPages } from './om-print-pages';
import { OM_BODY_TYPO, OM_BODY_CSS_VAR, resolveBodyPx } from './om-body-typo';

const PAGE_H = Math.round((11 - 0.55 - 0.55) * 96);
const RUNNING_HEADER = 34 + 18;
const BODY_H = PAGE_H - RUNNING_HEADER;

/** TOC/body measure CSS. Body root tracks book size; hang/heading chrome stay fixed. */
export function measureCss(bodyFontSize?: number): string {
  const bodyPx = resolveBodyPx(bodyFontSize);
  return `
.om-toc-measuring {
  width: 7.5in !important;
  max-width: 7.5in !important;
  padding: 0 !important;
  box-sizing: border-box !important;
  font-family: "Century Gothic", CenturyGothic, sans-serif !important;
  font-size: ${bodyPx}px !important;
  line-height: ${OM_BODY_TYPO.lineHeight} !important;
}
.om-toc-measuring .om-body .om-page-header,
.om-toc-measuring .om-major-section > .om-page-header { display: none !important; }
.om-toc-measuring .om-pdf-pack-note { display: none !important; }
.om-toc-measuring .om-indent,
.om-toc-measuring .om-hang { font-size: 11px !important; line-height: 1.2 !important; }
.om-toc-measuring h2.om-major-heading,
.om-toc-measuring .om-major-heading {
  font-size: 15px !important; line-height: 1.2 !important; margin: 8px 0 2px 0 !important; padding: 0 !important;
}
.om-toc-measuring h3.om-sub-heading,
.om-toc-measuring .om-sub-heading {
  font-size: 13px !important; line-height: 1.2 !important; margin: 8px 0 2px 0 !important; padding: 0 !important;
}
.om-toc-measuring h4.om-sub-heading {
  font-size: 12px !important; line-height: 1.2 !important; margin: 6px 0 2px 0 !important; padding: 0 !important;
}
.om-toc-measuring h4.om-sub-heading-4 { font-size: 11px !important; }
.om-toc-measuring img { max-width: 100% !important; height: auto !important; }
.om-toc-measuring .hmi-plate img { max-height: 3.8in !important; width: auto !important; }
.om-toc-measuring .om-cover-art img { max-height: 5.15in !important; max-width: 92% !important; }
`;
}

/** Default measure CSS at OM_BODY_TYPO.bodyPx (tests + callers that omit a size). */
export const MEASURE_CSS = measureCss();

type Unit = {
  height: number;
  gap: number;
  keep: boolean;
  major: boolean;
  heads: { sec: string; dy: number }[];
};

function normSec(num: string): string {
  return String(num || '')
    .trim()
    .replace(/\.0$/, '');
}

function remember(map: Record<string, number>, num: string, page: number) {
  if (!num || page < 1 || map[num]) return;
  map[num] = page;
  const bare = normSec(num);
  if (!map[bare]) map[bare] = page;
}

function lookup(map: Record<string, number>, key: string): number | undefined {
  if (!key) return undefined;
  if (map[key]) return map[key];
  const bare = normSec(key);
  if (map[bare]) return map[bare];
  if (map[bare + '.0']) return map[bare + '.0'];
  return undefined;
}

function isHeading(el: Element): boolean {
  return el.tagName === 'H2' || el.tagName === 'H3' || el.tagName === 'H4';
}

function isFlowEl(el: Element): boolean {
  if (el.classList.contains('om-shell-flow')) return true;
  if (el.classList.contains('om-shell-keep') || el.classList.contains('om-keep-head')) return false;
  if (el.classList.contains('om-figure')) return false;
  if (el.matches('.om-table-keep') || el.querySelector('.om-table-keep')) return false;
  if (el.classList.contains('om-table-block')) return true;
  if (el.tagName === 'TABLE') return true;
  if (el.querySelector('table.om-grid, table.om-table, table')) {
    if (!isHeading(el) && !el.classList.contains('om-keep-head')) return true;
  }
  return false;
}

function headsIn(els: HTMLElement[], top: number): { sec: string; dy: number }[] {
  const heads: { sec: string; dy: number }[] = [];
  els.forEach((el) => {
    const list: Element[] = [];
    if (el.matches('[data-sec]')) list.push(el);
    el.querySelectorAll('[data-sec]').forEach((node) => {
      if (!node.closest('.om-toc')) list.push(node);
    });
    list.forEach((node) => {
      heads.push({
        sec: node.getAttribute('data-sec') || '',
        dy: node.getBoundingClientRect().top - top,
      });
    });
  });
  return heads;
}

function unitFrom(els: HTMLElement[], keep: boolean): Unit | null {
  const rects = els.map((el) => el.getBoundingClientRect()).filter((r) => r.height >= 1 || r.width >= 1);
  if (!rects.length) return null;
  const top = Math.min(...rects.map((r) => r.top));
  const bottom = Math.max(...rects.map((r) => r.bottom));
  const height = bottom - top;
  if (height < 1 && !headsIn(els, top).length) return null;
  const major = els.some(
    (el) => el.matches('h2.om-major-heading') || !!el.querySelector('h2.om-major-heading')
  );
  return { height: Math.max(height, 0), gap: 0, keep, major, heads: headsIn(els, top) };
}

function flattenBody(root: HTMLElement): HTMLElement[] {
  const body = root.querySelector('.om-body');
  if (!body) return [];
  const out: HTMLElement[] = [];
  const walk = (parent: Element) => {
    Array.from(parent.children).forEach((child) => {
      const el = child as HTMLElement;
      if (el.tagName === 'STYLE' || el.tagName === 'SCRIPT') return;
      if (el.classList.contains('om-page-header')) return;
      if (el.classList.contains('om-major-section') || el.classList.contains('om-body')) {
        walk(el);
        return;
      }
      out.push(el);
    });
  };
  walk(body);
  return out;
}

function previewUnits(root: HTMLElement): Unit[] {
  const els = flattenBody(root);
  const grouped: { els: HTMLElement[]; keep: boolean }[] = [];
  for (let i = 0; i < els.length; i += 1) {
    const el = els[i];
    if (isHeading(el)) {
      const next = els[i + 1];
      const canGlue =
        !!next &&
        !isHeading(next) &&
        !isFlowEl(next) &&
        !next.classList.contains('om-figure') &&
        next.getBoundingClientRect().height >= 1;
      if (canGlue && next) {
        grouped.push({ els: [el, next], keep: true });
        i += 1;
        continue;
      }
      grouped.push({ els: [el], keep: true });
      continue;
    }
    grouped.push({ els: [el], keep: !isFlowEl(el) });
  }
  const units: Unit[] = [];
  grouped.forEach((g, i) => {
    const unit = unitFrom(g.els, g.keep);
    if (!unit) return;
    const next = grouped[i + 1];
    if (next) {
      const a = g.els[g.els.length - 1].getBoundingClientRect().bottom;
      const b = next.els[0].getBoundingClientRect().top;
      if (b > a) unit.gap = b - a;
    }
    units.push(unit);
  });
  return units;
}

function frontPages(el: HTMLElement | null): number {
  if (!el) return 0;
  const h = Math.max(el.offsetHeight, el.getBoundingClientRect().height);
  if (h < 2) return 0;
  return Math.max(1, Math.ceil(h / PAGE_H));
}

function pack(units: Unit[], firstBodyPage: number): Record<string, number> {
  const byNum: Record<string, number> = {};
  let page = firstBodyPage;
  let used = 0;
  const addGap = (gap: number) => {
    if (gap <= 0) return;
    if (used + gap <= BODY_H) used += gap;
  };
  units.forEach((u) => {
    const h = u.height;
    if (h < 1) {
      addGap(u.gap);
      return;
    }
    const keep = u.keep && h <= BODY_H;
    if (u.major && used > 0) {
      page += 1;
      used = 0;
    } else if (used > 8 && keep && used + h > BODY_H + 12) {
      page += 1;
      used = 0;
    }
    const startUsed = used;
    u.heads.forEach((hd) => {
      const at = startUsed + Math.max(0, hd.dy);
      const extra = Math.floor(at / BODY_H);
      remember(byNum, hd.sec, page + extra);
    });
    if (startUsed + h <= BODY_H) {
      used = startUsed + h;
      addGap(u.gap);
      return;
    }
    const total = startUsed + h;
    const span = Math.max(1, Math.ceil(total / BODY_H));
    page += span - 1;
    used = total - (span - 1) * BODY_H;
    if (used < 0.5) used = 0;
    addGap(u.gap);
  });
  return byNum;
}

function stampToc(root: HTMLElement, byNum: Record<string, number>, firstBodyPage: number) {
  const lines = Array.from(root.querySelectorAll('.om-toc .toc-line'));
  let prev = firstBodyPage;
  lines.forEach((line) => {
    const key = line.getAttribute('data-toc-sec') || '';
    const found = lookup(byNum, key);
    const override = (line.getAttribute('data-toc-override') || '').trim();
    const extra = Number(line.getAttribute('data-pdf-before') || '0');
    const pdfBefore = Number.isFinite(extra) && extra > 0 ? Math.round(extra) : 0;
    const measured = found && found > 0 ? found : 0;
    let n = prev;
    if (/^\d+$/.test(override)) n = parseInt(override, 10);
    else if (measured) n = measured + pdfBefore;
    const pageEl = line.querySelector('.toc-page');
    if (pageEl) pageEl.textContent = String(n);
    prev = n;
  });
}

/** Stamp `.toc-page` from a measured map (same writer Generate PDF uses via applyMeasuredTocPages). */
export function applyTocPageNumbers(root: HTMLElement, byNum: Record<string, number>): void {
  const pages = Object.values(byNum);
  stampToc(root, byNum, pages.length ? Math.min(...pages) : 1);
}

/**
 * Page count for one pack, as read once at attach time. Returns null when it
 * is unknown (read failed), so callers can warn instead of silently using 0.
 */
export function packPageCount(p: Pick<SectionPdfAttachment, 'pageCount'> | null | undefined): number | null {
  const n = p?.pageCount;
  return typeof n === 'number' && n > 0 ? n : null;
}

/** Fixed sections hidden directly, or whose major section (s<N>) is hidden; added sections hidden with a deleted major. */
export function isPackSectionHidden(key: string, overrides?: SectionOverrides | null): boolean {
  if (isHidden(key, overrides)) return true;
  // An added section hidden with its deleted major: its attachments leave the book with it.
  if (overrides?.hiddenCustoms?.some((h) => h.section.id === key)) return true;
  const major = key.match(/^s(\d+)_/);
  return !!major && isHidden('s' + major[1], overrides);
}

/** Media map without hidden sections (same test as the TOC page offsets above). */
export function withoutHiddenSections(mediaMap: MediaMap, overrides?: SectionOverrides | null): MediaMap {
  const out: MediaMap = {};
  Object.entries(mediaMap || {}).forEach(([key, media]) => {
    if (!isPackSectionHidden(key, overrides)) out[key] = media;
  });
  return out;
}

export function pdfPageCountsBySection(
  mediaMap: MediaMap,
  fixed: FixedSection[],
  customs: { id: string; sectionNum: string }[],
  overrides?: SectionOverrides | null
): Record<string, number> {
  // Key packs by the number the section actually displays (renumber overrides)
  // and skip hidden sections, so offsets match the rendered TOC.
  const numFor = new Map<string, string>();
  const hidden = new Set<string>();
  fixed.forEach(([id, , num]) => {
    if (!id || !num) return;
    if (isPackSectionHidden(id, overrides)) hidden.add(id);
    else numFor.set(id, resolveSectionNum(id, num, overrides));
  });
  customs.forEach((s) => {
    if (s.id && s.sectionNum) numFor.set(s.id, s.sectionNum);
  });
  const out: Record<string, number> = {};
  Object.entries(mediaMap || {}).forEach(([key, media]) => {
    if (hidden.has(key) || isPackSectionHidden(key, overrides)) return;
    let num = numFor.get(key) || '';
    if (!num) {
      const m = key.match(/^s(\d+(?:_\d+)*)$/);
      if (m) num = m[1].replace(/_/g, '.');
    }
    if (!num) return;
    const pages = (media?.pdfs || []).reduce((sum, p) => sum + (packPageCount(p) ?? 0), 0);
    if (pages > 0) out[num] = (out[num] || 0) + pages;
  });
  return out;
}


export function pdfPagesInsertedBefore(entryNum: string, bySec: Record<string, number>): number {
  let sum = 0;
  Object.entries(bySec).forEach(([sec, pages]) => {
    if (!pages || !sec) return;
    if (compareSectionNums(sec, entryNum) >= 0) return;
    if (entryNum === sec || entryNum.startsWith(sec + '.')) return;
    sum += pages;
  });
  return sum;
}

/** Blank every TOC page number except an explicit page override. */
function clearTocPages(root: HTMLElement) {
  root.querySelectorAll('.om-toc .toc-line').forEach((line) => {
    const override = (line.getAttribute('data-toc-override') || '').trim();
    const pageEl = line.querySelector('.toc-page');
    if (pageEl) pageEl.textContent = /^\d+$/.test(override) ? override : '';
  });
}

/**
 * Print window: the page each heading really prints on (see om-print-pages). Stamping can change
 * the TOC's own height (and so every later page), so it is measured again when it does.
 */
function applyPrintTocPages(root: HTMLElement): Record<string, number> {
  const toc = root.querySelector('.om-toc');
  let byNum: Record<string, number> = {};
  for (let pass = 0; pass < 2; pass += 1) {
    const before = toc ? toc.getBoundingClientRect().height : 0;
    byNum = {};
    const measured = measurePrintPages(root, '[data-sec]');
    if (!measured.settled) {
      // The layout could not be followed to the end: leave the page numbers blank rather than
      // print numbers that are off.
      console.warn('TOC page numbers left blank: the print layout measure did not settle');
      clearTocPages(root);
      return {};
    }
    measured.pages.forEach((page, el) => {
      if (!el.closest('.om-toc')) remember(byNum, el.getAttribute('data-sec') || '', page);
    });
    const pages = Object.values(byNum);
    stampToc(root, byNum, pages.length ? Math.min(...pages) : 1);
    if (!toc || toc.getBoundingClientRect().height === before) break;
  }
  return byNum;
}

export function applyMeasuredTocPages(root: HTMLElement): Record<string, number> {
  if (root.querySelector('table.om-print-shell')) return applyPrintTocPages(root);
  const doc = root.ownerDocument;
  const prevWidth = root.style.width;
  const prevMax = root.style.maxWidth;

  root.style.width = '7.5in';
  root.style.maxWidth = '7.5in';
  root.classList.add('om-toc-measuring');
  const style = doc.createElement('style');
  style.setAttribute('data-om-toc-measure', '1');
  const raw = (typeof getComputedStyle === 'function'
    ? getComputedStyle(root).getPropertyValue(OM_BODY_CSS_VAR)
    : '').trim();
  const measuredPx = resolveBodyPx(raw ? parseFloat(raw) : undefined);
  style.textContent = measureCss(measuredPx);
  (doc.head || doc.documentElement).appendChild(style);

  try {
    void root.offsetHeight;
    let next = 1;
    const cover = root.querySelector('.om-cover') as HTMLElement | null;
    const revision = root.querySelector('.om-revision') as HTMLElement | null;
    const toc = root.querySelector('.om-toc') as HTMLElement | null;
    if (cover) next += frontPages(cover);
    if (revision) next += frontPages(revision);
    if (toc) next += frontPages(toc);
    const firstBodyPage = next;
    const units = previewUnits(root);
    const byNum = pack(units, firstBodyPage);
    stampToc(root, byNum, firstBodyPage);
    return byNum;
  } finally {
    root.style.width = prevWidth;
    root.style.maxWidth = prevMax;
    root.classList.remove('om-toc-measuring');
    if (style.parentNode) style.parentNode.removeChild(style);
  }
}
