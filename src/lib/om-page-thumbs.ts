// Navigation pane, Pages tab: the model behind the page thumbnails.
//
// The pages come from the print layout itself: the print DOM is built as Generate PDF builds it and
// measured with measurePrintPages (om-print-pages), the same pagination the printed TOC numbers
// use. This file only reads that result: which page each element prints on, which pages are
// landscape, the section each page starts in, and the elements that make up one page's picture.
// Nothing here changes the print DOM it reads.

import { PRINT_PAGE, cssLengthPx, pageBoxFrom, type PrintPagination } from './om-print-pages';
import { cleanStyleText, importInert, isAppStyle } from './om-inert-html';

/** What a page holds, for the click target and the label: front matter or the body. */
export type PageKind = 'cover' | 'revision' | 'toc' | 'body';

export type PageThumb = {
  /** 1-based printed page. */
  page: number;
  landscape: boolean;
  kind: PageKind;
  /** Section the page goes to: the first heading on the page, or the section running onto it. */
  sec: string | null;
  /** That section's heading as printed ("2.1 Filters"), for labels and the list fallback. */
  heading: string;
};

export type PageModel = {
  pageCount: number;
  pages: PageThumb[];
  /** False when the print measure did not settle (a split table row): page breaks may be off. */
  settled: boolean;
  /** Printed page of each section heading (outside the TOC). */
  secPages: Record<string, number>;
};

const FRONT: [string, PageKind][] = [
  ['om-cover', 'cover'],
  ['om-revision', 'revision'],
  ['om-toc', 'toc'],
];

function kindOf(el: Element): PageKind {
  for (const [cls, kind] of FRONT) if (el.classList.contains(cls) || el.closest(`.${cls}`)) return kind;
  return 'body';
}

function headingText(el: Element): string {
  return (el.textContent || '').replace(/\s+/g, ' ').trim();
}

/**
 * Pages of a measured print DOM. `root` is the print window's #om-root in its print form and
 * `measured` is measurePrintPages(root, '*') on it.
 */
export function buildPageModel(root: Element, measured: Pick<PrintPagination, 'pageCount' | 'pages' | 'settled'>): PageModel {
  const count = Math.max(0, measured.pageCount);
  const landscape = new Set<number>();
  const kinds = new Map<number, PageKind>();
  const firstOn = new Map<number, { sec: string; heading: string }>();
  const heads: { page: number; sec: string; heading: string }[] = [];
  const secPages: Record<string, number> = {};
  // Document order: querySelectorAll walks the tree in order, the map is keyed by element.
  root.querySelectorAll('*').forEach((el) => {
    const page = measured.pages.get(el);
    if (page == null) return;
    if (!kinds.has(page)) kinds.set(page, kindOf(el));
    if (el.closest('table.om-print-landscape')) landscape.add(page);
    const sec = el.getAttribute('data-sec');
    if (sec && !el.closest('.om-toc')) {
      const head = { page, sec, heading: headingText(el) };
      heads.push(head);
      if (secPages[sec] == null) secPages[sec] = page;
      if (!firstOn.has(page)) firstOn.set(page, head);
    }
  });
  const pages: PageThumb[] = [];
  let running: { sec: string; heading: string } | null = null;
  let h = 0;
  for (let page = 1; page <= count; page += 1) {
    const first = firstOn.get(page) || null;
    // The section running onto this page: the last heading printed before it.
    while (h < heads.length && heads[h].page < page) running = heads[h++];
    const at = first || running;
    const kind = kinds.get(page) || (running ? 'body' : pages[pages.length - 1]?.kind || 'body');
    pages.push({
      page,
      landscape: landscape.has(page),
      kind,
      sec: kind === 'body' ? at?.sec ?? null : null,
      heading: kind === 'body' ? at?.heading ?? '' : FRONT_LABEL[kind],
    });
  }
  return { pageCount: count, pages, settled: measured.settled, secPages };
}

const FRONT_LABEL: Record<PageKind, string> = { cover: 'Cover', revision: 'Revision history', toc: 'Contents', body: '' };

/** The current page for the section in view: the page its heading prints on, or null. */
export function currentPage(model: PageModel | null, sec: string | null | undefined): number | null {
  if (!model || !sec) return null;
  return model.secPages[sec] ?? null;
}

// ---- One page's picture ----

/**
 * The part of the print DOM that prints on page `k`, cloned (the print DOM is not changed). An
 * element that prints whole on one page is taken whole; one split over pages is taken with only
 * its children on page k. A table split over pages keeps its header and footer rows on each page,
 * as print repeats them (the running page header is the print shell's header row). Text directly
 * inside a split element goes with the element before it.
 */
export function clonePage(root: Element, k: number, pages: Map<Element, number>, split: ReadonlySet<Element>, into: Document): DocumentFragment {
  const out = into.createDocumentFragment();
  const take = (el: Element): Node | null => {
    const p = pages.get(el);
    const repeat = isRepeatedPart(el);
    if (p == null && !repeat) return null;
    if (!split.has(el)) return p === k ? importInert(into, el, true) : null;
    if ((p as number) > k) return null;
    const shell = importInert(into, el, false);
    if (!shell) return null;
    let any = false;
    let at = p as number;
    const tail: Node[] = [];
    Array.from(el.childNodes).forEach((child) => {
      if (child.nodeType !== 1) {
        // Text goes with the element before it; white space between blocks is kept everywhere.
        if (child.nodeType === 3 && (at === k || !(child.textContent || '').trim())) shell.appendChild(into.importNode(child, false));
        return;
      }
      const c = child as Element;
      if (isRepeatedPart(c)) {
        // Header and footer rows repeat on every page of the table; added once the page has rows.
        const node = importInert(into, c, true);
        if (!node) return;
        if (c.tagName === 'TFOOT') tail.push(node);
        else shell.appendChild(node);
        return;
      }
      const node = take(c);
      if (node) {
        shell.appendChild(node);
        any = true;
      }
      const cp = pages.get(c);
      if (cp != null) at = Math.max(at, cp);
    });
    if (!any) return null;
    tail.forEach((n) => shell.appendChild(n));
    return shell;
  };
  Array.from(root.children).forEach((child) => {
    const node = isRepeatedPart(child) ? null : take(child);
    if (node) out.appendChild(node);
  });
  return out;
}

function isRepeatedPart(el: Element): boolean {
  return (el.tagName === 'THEAD' || el.tagName === 'TFOOT') && el.parentElement?.tagName === 'TABLE';
}

// ---- Page geometry ----

export type PageGeometry = {
  /** Full page in CSS px (Letter portrait 816 x 1056, landscape 1056 x 816). */
  width: number;
  height: number;
  /** Margins (top, right, bottom, left) in px. */
  margin: [number, number, number, number];
  /** Content box in px. */
  contentWidth: number;
  contentHeight: number;
};

function margins(shorthand: string): [number, number, number, number] {
  const [t, r = t, b = t, l = r] = shorthand.trim().split(/\s+/).map((v) => cssLengthPx(v) ?? 0);
  return [t, r, b, l];
}

/** The first page has its own margins in print (@page :first, 0.5in all round). */
const FIRST_PAGE_MARGIN = '0.5in 0.5in 0.5in 0.5in';

/** Page geometry from the print @page rules (PRINT_PAGE): 8.5 x 11 portrait, 11 x 8.5 landscape. */
export function pageGeometry(landscape: boolean, first = false): PageGeometry {
  const spec = landscape ? PRINT_PAGE.landscape : PRINT_PAGE.portrait;
  const m = margins(first && !landscape ? FIRST_PAGE_MARGIN : spec.margin);
  const full = pageBoxFrom(spec.size, [0, 0, 0, 0]);
  const box = pageBoxFrom(spec.size, m);
  return { width: full.width, height: full.height, margin: m, contentWidth: box.width, contentHeight: box.height };
}

/** Thumbnail box: `width` px across a portrait page; a landscape page is as wide, and shorter. */
export function thumbSize(landscape: boolean, width: number): { width: number; height: number; scale: number } {
  const g = pageGeometry(landscape);
  const portrait = pageGeometry(false);
  // Landscape pages keep the portrait page's scale so both show at true relative size, capped to the column.
  const scale = Math.min(width / portrait.width, width / g.width);
  return { width: Math.round(g.width * scale), height: Math.round(g.height * scale), scale };
}

// ---- Grid keys ----

/** Roving focus in a grid of `cols` columns: the index a key moves to, or null for other keys. */
export function gridKey(key: string, index: number, count: number, cols = 2): number | null {
  if (!count) return null;
  const last = count - 1;
  const clamp = (n: number) => Math.max(0, Math.min(last, n));
  switch (key) {
    case 'ArrowRight':
      return clamp(index + 1);
    case 'ArrowLeft':
      return clamp(index - 1);
    case 'ArrowDown':
      return index + cols <= last ? index + cols : index;
    case 'ArrowUp':
      return index - cols >= 0 ? index - cols : index;
    case 'Home':
      return 0;
    case 'End':
      return last;
    case 'PageDown':
      return clamp(index + cols * 3);
    case 'PageUp':
      return clamp(index - cols * 3);
    default:
      return null;
  }
}

/** Screen-reader name of a thumbnail: "Page 9, 2.1 Filters" / "Page 1, Cover" (+ ", landscape"). */
export function thumbLabel(p: PageThumb): string {
  return [`Page ${p.page}`, p.heading, p.landscape ? 'landscape' : ''].filter(Boolean).join(', ');
}

// ---- Styles for the picture ----

/** The layout frame's style sheets the pictures may use: the print CSS in its head and the book's own grid style. */
export function printSheets(doc: Document): CSSStyleSheet[] {
  return Array.from(doc.querySelectorAll('style'))
    .filter((el) => el.parentElement === doc.head || isAppStyle(el))
    .map((el) => el.sheet)
    .filter((sheet): sheet is CSSStyleSheet => !!sheet);
}

/**
 * The print window's CSS as it applies when printing, for a page picture drawn on screen: @media
 * print rules are unwrapped, screen-only rules and @page rules are left out, and html/body
 * selectors are moved to the picture's host (`:host`, in its shadow root).
 */
export function printedCssText(sheets: ArrayLike<CSSStyleSheet>): string {
  // The picture sits in a button: nothing it inherits from the pane (centred text, button font) may reach the page.
  const out: string[] = [':host { all: initial; display: block; }'];
  const walk = (rules: CSSRuleList) => {
    Array.from(rules).forEach((r) => {
      if (r.type === 4) {
        const text = (r as CSSMediaRule).media.mediaText;
        const print = /\bprint\b/.test(text) && !/^\s*not\b/.test(text);
        if (print || !/\bscreen\b/.test(text)) walk((r as CSSMediaRule).cssRules);
        return;
      }
      if (r.type === 6) return; // @page
      if (r.type === 1) {
        const rule = r as CSSStyleRule;
        const sel = rule.selectorText
          .split(',')
          .map((s) => s.trim().replace(/^(html|body)$/i, ':host').replace(/^(html|body)\s+/i, ':host '))
          .join(', ');
        out.push(rule.cssText.replace(rule.selectorText, sel));
        return;
      }
      if (r.type === 3) return; // @import
      out.push(r.cssText);
    });
  };
  Array.from(sheets).forEach((sheet) => {
    try {
      walk(sheet.cssRules);
    } catch {
      /* cross-origin sheet */
    }
  });
  return out.map((rule) => cleanStyleText(rule)).filter((rule): rule is string => rule !== null).join('\n');
}

// ---- Pane wiring ----

type NavTarget = { id: string; num: string };

/** The heading target (cross-reference id) a page's section goes to: that number, else its nearest parent. */
export function targetForSec(sec: string | null, targets: NavTarget[]): string | null {
  if (!sec) return null;
  for (let n = sec; n; n = n.includes('.') ? n.slice(0, n.lastIndexOf('.')) : '') {
    const t = targets.find((x) => x.num === n);
    if (t) return t.id;
  }
  return null;
}

/** The section number of a heading target (the pane's current heading), for the current page. */
export function secForTarget(id: string | null, targets: NavTarget[]): string | null {
  return (id && targets.find((t) => t.id === id)?.num) || null;
}

/** Canvas keys (om-sec-<key>) for a front matter page, first found wins. */
export function frontMatterKeys(kind: PageKind): string[] {
  if (kind === 'cover') return ['cover'];
  if (kind === 'revision') return ['revision', 'cover'];
  if (kind === 'toc') return ['toc', 'revision', 'cover'];
  return [];
}
