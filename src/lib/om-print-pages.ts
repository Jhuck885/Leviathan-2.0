/**
 * Real print pagination for the O&M print window.
 *
 * Chrome does not tell a page which printed page an element lands on, so this lays a copy of the
 * print DOM out in Chrome's own block fragmentation engine: a multi-column box whose columns are
 * exactly one printed page's content area (from the document's @page rules). The same CSS and break
 * rules print uses apply there (keep blocks, alerts, figures, text boxes, table rows and split rows),
 * so the column an element falls in is the page it prints on. A root child on a named page (CSS
 * `page`, e.g. landscape sections) starts a new page, as in print, and is measured in that page's box.
 * What multicol does not do by itself:
 * - forced page breaks only break pages, so they are turned into column breaks in the copy;
 * - @media print rules are switched on while measuring;
 * - repeated table headers (the running page header and data table headers) are added back.
 * The copy is removed and the stylesheets restored before this returns; the print DOM is not changed.
 */

export type PrintPageBox = { width: number; height: number; firstHeight: number };

const PX: Record<string, number> = { in: 96, cm: 96 / 2.54, mm: 96 / 25.4, pt: 96 / 72, pc: 16, px: 1 };
const SIZES: Record<string, [number, number]> = {
  letter: [8.5 * 96, 11 * 96],
  legal: [8.5 * 96, 14 * 96],
  ledger: [11 * 96, 17 * 96],
  a3: [297 * PX.mm, 420 * PX.mm],
  a4: [210 * PX.mm, 297 * PX.mm],
  a5: [148 * PX.mm, 210 * PX.mm],
};
const FORCED = /^(page|left|right|recto|verso|always)$/;
const GAP = 400;

export function cssLengthPx(value: string | null | undefined): number | null {
  const m = String(value || '').trim().match(/^(-?\d*\.?\d+)(in|cm|mm|pt|pc|px)?$/i);
  if (!m) return null;
  return parseFloat(m[1]) * PX[(m[2] || 'px').toLowerCase()];
}

type Margins = [number, number, number, number];

/** @page size and margins of the printed body pages: the default (portrait) page and the named landscape page. */
export const PRINT_PAGE = {
  portrait: { size: 'letter', margin: '0.55in 0.5in 0.55in 0.5in' },
  landscape: { size: '11in 8.5in', margin: '0.55in 0.5in 0.55in 0.5in' },
} as const;

/** Print CSS added only for a book with landscape sections: the named landscape page and a full-width root. */
export const LANDSCAPE_PRINT_CSS = `
  @page landscape { size: ${PRINT_PAGE.landscape.size}; margin: ${PRINT_PAGE.landscape.margin}; }
  @media print { #om-root { max-width: none !important; } }
  table.om-print-shell.om-print-landscape { page: landscape; page-break-before: always !important; break-before: page !important; page-break-after: always !important; break-after: page !important; }
  table.om-print-shell.om-print-landscape + table.om-print-shell { page-break-before: always !important; break-before: page !important; }
`;

/**
 * Server Publish wraps printCss + #om-root body. The client sends PRINT_CSS only and the
 * prepared body (innerHTML), so #om-landscape-print-css never arrives. Re-attach the same
 * LANDSCAPE_PRINT_CSS when the body already has an om-print-landscape shell.
 * Idempotent when @page landscape is already in printCss (client print / double wrap).
 */
export function withLandscapePrintCss(printCss: string, bodyHtml: string): string {
  if (!/\bom-print-landscape\b/.test(bodyHtml)) return printCss;
  if (/@page\s+landscape\b/.test(printCss)) return printCss;
  return `${printCss}\n${LANDSCAPE_PRINT_CSS}`;
}

/** Content width (px) of a printed page from its @page size and margin shorthand. */
export function printPageContentWidth(page: { size: string; margin: string }): number {
  const [t, r = t, b = t, l = r] = page.margin.trim().split(/\s+/).map((v) => cssLengthPx(v) ?? 0);
  return pageBoxFrom(page.size, [t, r, b, l]).width;
}

/** Content box of a printed page from an @page size value and margins (top, right, bottom, left). */
export function pageBoxFrom(size: string, margins: Margins, firstMargins?: Margins): PrintPageBox {
  let [w, h] = SIZES.letter;
  const parts = String(size || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  const lengths = parts.map(cssLengthPx).filter((n): n is number => n != null);
  const named = parts.find((p) => SIZES[p]);
  if (named) [w, h] = SIZES[named];
  if (lengths.length === 2) [w, h] = lengths as [number, number];
  else if (lengths.length === 1) [w, h] = [lengths[0], lengths[0]];
  if (parts.includes('landscape') && w < h) [w, h] = [h, w];
  if (parts.includes('portrait') && w > h) [w, h] = [h, w];
  const f = firstMargins || margins;
  // Chrome rounds the height of a printed page's content area up to a whole pixel
  // (Letter with 0.55in margins: 950.4px lays out as 951px).
  const up = (n: number) => Math.ceil(n - 1e-6);
  return { width: w - margins[1] - margins[3], height: up(h - margins[0] - margins[2]), firstHeight: up(h - f[0] - f[2]) };
}

function pageRules(doc: Document): CSSPageRule[] {
  const out: CSSPageRule[] = [];
  Array.from(doc.styleSheets).forEach((sheet) => {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      return;
    }
    Array.from(rules).forEach((r) => {
      if ((r as CSSPageRule).selectorText !== undefined && r.type === 6) out.push(r as CSSPageRule);
    });
  });
  return out;
}

/**
 * Printed page content box from the document's @page rules (Letter, no margins when none are set).
 * With a page name, an `@page <name>` rule overrides the size and margins it sets.
 */
export function printPageBox(doc: Document, name = ''): PrintPageBox {
  let size = '';
  let margins: Margins = [0, 0, 0, 0];
  let first: Margins | undefined;
  const read = (r: CSSPageRule, base: Margins): Margins =>
    (['top', 'right', 'bottom', 'left'] as const).map((side, i) => {
      const v = cssLengthPx(r.style.getPropertyValue('margin-' + side));
      return v == null ? base[i] : v;
    }) as Margins;
  const rules = pageRules(doc);
  [''].concat(name ? [name] : []).forEach((sel) => {
    rules.forEach((r) => {
      if ((r.selectorText || '').trim() !== sel) return;
      size = r.style.getPropertyValue('size') || size;
      margins = read(r, margins);
    });
  });
  rules.forEach((r) => {
    if ((r.selectorText || '').trim() === ':first') first = read(r, first || margins);
  });
  return pageBoxFrom(size, margins, first);
}

/** The named page a root child prints on (CSS `page`), or '' for the default page. */
function pageName(el: Element): string {
  const v = (el.ownerDocument.defaultView!.getComputedStyle(el).getPropertyValue('page') || '').trim();
  return v === 'auto' ? '' : v;
}

/**
 * The named page an element prints on: the CSS `page` of the element or its nearest ancestor that
 * sets one ('' for the default page). A block inside a landscape print shell prints on 'landscape'.
 */
export function printPageNameOf(el: Element): string {
  for (let e: Element | null = el; e; e = e.parentElement) {
    const name = pageName(e);
    if (name) return name;
  }
  return '';
}

/**
 * Content box of the printed page an element lands on, per section: the landscape page box inside a
 * landscape section, the default page elsewhere. Any check of a block against the page size (fits on
 * one page, keep-together release) must take its box from here, not from printPageBox(doc) alone.
 * Pass a cache to reuse boxes across many elements.
 */
export function printPageBoxOf(el: Element, cache: Record<string, PrintPageBox> = {}): PrintPageBox {
  const name = printPageNameOf(el);
  return (cache[name] ||= printPageBox(el.ownerDocument, name));
}

/** Switch @media print rules on (and screen-only rules off); returns the undo. */
export function printMediaOn(doc: Document): () => void {
  const saved: [CSSMediaRule, string][] = [];
  const walk = (rules: CSSRuleList) => {
    Array.from(rules).forEach((r) => {
      const m = r as CSSMediaRule;
      if (r.type !== 4 || !m.media) return;
      const text = m.media.mediaText;
      const print = /\bprint\b/.test(text) && !/^\s*not\b/.test(text);
      const next = print ? 'all' : /\bscreen\b/.test(text) ? 'not all' : text;
      if (next !== text) {
        saved.push([m, text]);
        m.media.mediaText = next;
      }
      walk(m.cssRules);
    });
  };
  Array.from(doc.styleSheets).forEach((sheet) => {
    try {
      walk(sheet.cssRules);
    } catch {
      /* cross-origin sheet */
    }
  });
  return () => saved.forEach(([m, text]) => (m.media.mediaText = text));
}

function forcedBreak(el: Element, side: 'before' | 'after'): boolean {
  const cs = el.ownerDocument.defaultView!.getComputedStyle(el);
  return FORCED.test(side === 'before' ? cs.breakBefore : cs.breakAfter);
}

/** A multicol box that stands in for printed pages; columns are pages. */
class Pages {
  readonly box: HTMLDivElement;
  constructor(doc: Document, readonly width: number, readonly height: number) {
    this.box = doc.createElement('div');
    this.box.setAttribute('aria-hidden', 'true');
    this.box.style.cssText =
      `position:absolute;left:0;top:0;width:${width}px;height:${height}px;column-width:${width}px;` +
      `column-gap:${GAP}px;column-fill:auto;margin:0;padding:0;border:0;visibility:hidden;pointer-events:none;`;
    doc.body.appendChild(this.box);
  }
  colAt(x: number): number {
    return Math.max(0, Math.floor((x - this.box.getBoundingClientRect().left + 1) / (this.width + GAP)));
  }
  /** Column of an element's first box, or null when it has no box. */
  first(el: Element): number | null {
    const r = Array.from(el.getClientRects()).find((x) => x.width > 0 || x.height > 0);
    return r ? this.colAt(r.left) : null;
  }
  last(el: Element): number | null {
    const rs = Array.from(el.getClientRects()).filter((x) => x.width > 0 || x.height > 0);
    return rs.length ? Math.max(...rs.map((r) => this.colAt(r.left))) : null;
  }
  /** Like last, leaving out empty (zero-height) boxes. */
  lastFilled(el: Element): number | null {
    const rs = Array.from(el.getClientRects()).filter((x) => x.height > 0);
    return rs.length ? Math.max(...rs.map((r) => this.colAt(r.left))) : null;
  }
  /**
   * Columns the content fills. A box that ends at the foot of a column can leave an empty or
   * sub-pixel fragment in the next one (the measured page is a fraction of a pixel shorter than
   * the printed one); that prints no page, so it is not counted. A box that is under a pixel tall
   * as a whole (a hairline rule, one rect) is content, and its page counts.
   */
  count(): number {
    let n = -1;
    this.box.querySelectorAll('*').forEach((el) => {
      const rects = Array.from(el.getClientRects());
      rects.forEach((r) => {
        if (r.height < 1 && !(rects.length === 1 && r.height > 0)) return;
        const c = this.colAt(r.left);
        if (c > n) n = c;
      });
    });
    return n + 1;
  }
}

function spacer(doc: Document, h: number): HTMLElement {
  const s = doc.createElement('div');
  s.setAttribute('data-om-pp-gap', '1');
  s.style.cssText = `display:block;height:${h}px;margin:0;padding:0;border:0;`;
  return s;
}

/**
 * Insert a gap of h before `before`, where the continuation of a split row starts in column k + 1.
 * In print that continuation starts at the top of the next page, under the repeated header, and the
 * space left at the foot of page k stays blank. A gap that starts in column k would first fill that
 * space, so it is grown by it: the continuation then starts exactly h down column k + 1.
 */
function insertGap(pages: Pages, before: Node, k: number, h: number) {
  const s = spacer(before.ownerDocument!, h);
  before.parentNode!.insertBefore(s, before);
  const r = Array.from(s.getClientRects()).find((x) => x.width > 0 || x.height > 0);
  if (!r || pages.colAt(r.left) > k) return;
  const rest = pages.box.getBoundingClientRect().top + pages.height - r.top;
  if (rest > 0) s.style.height = `${h + rest}px`;
}

/** Marks a row under a merged cell moved whole to the column it names, its content pushed there (breakRow). */
const MOVED_ATTR = 'data-om-pp-moved';

/** Marks a spacer that holds a split row's break where print takes it (splitAtFoot). */
const FILL_ATTR = 'data-om-pp-fill';

/**
 * Where the part of a split table cell that continues after column k starts: the node it starts
 * with (a text node is split there), or null when nothing continues. With a reserve, what falls in
 * the last `reserve` px of column k (where Chrome prints the table's repeated footer) continues
 * after the break too.
 */
function breakPoint(pages: Pages, cell: Element, k: number, reserve = 0): Node | null {
  const doc = cell.ownerDocument;
  const foot = pages.box.getBoundingClientRect().top + pages.height - reserve;
  // A text box is the glyph box: its line ends half the leading lower.
  const past = (r: DOMRect, lineH = 0) =>
    pages.colAt(r.left) > k || (reserve > 0 && pages.colAt(r.left) === k && r.bottom + Math.max(0, (lineH - r.height) / 2) > foot + 0.01);
  const walker = doc.createTreeWalker(cell, 5 /* SHOW_ELEMENT | SHOW_TEXT */);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.nodeType === 3) {
      const text = n as Text;
      const lineH = parseFloat(doc.defaultView!.getComputedStyle(text.parentElement!).lineHeight) || 0;
      const at = (r: DOMRect) => past(r, lineH);
      const range = doc.createRange();
      range.selectNodeContents(text);
      if (!Array.from(range.getClientRects()).some(at)) continue;
      let lo = 0;
      let hi = text.data.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        range.setStart(text, mid);
        range.setEnd(text, mid + 1);
        const r = range.getClientRects()[0];
        if (r && at(r)) hi = mid;
        else lo = mid + 1;
      }
      return lo > 0 ? text.splitText(lo) : text;
    }
    const el = n as Element;
    if (el.firstChild || el.hasAttribute(FILL_ATTR)) continue;
    const box = Array.from(el.getClientRects()).find((x) => x.width > 0 || x.height > 0);
    if (box && past(box)) return el;
  }
  return null;
}

/** The first node of a table cell that prints (a text with a box, or an empty element with one), as breakPoint finds it. */
function leadOf(cell: Element): Node | null {
  const walker = cell.ownerDocument.createTreeWalker(cell, 5 /* SHOW_ELEMENT | SHOW_TEXT */);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.nodeType === 3) {
      const range = cell.ownerDocument.createRange();
      range.selectNodeContents(n);
      if (Array.from(range.getClientRects()).some((r) => r.width > 0 || r.height > 0)) return n;
      continue;
    }
    const el = n as Element;
    if (el.firstChild || el.hasAttribute(FILL_ATTR) || el.hasAttribute('data-om-pp-gap')) continue;
    if (Array.from(el.getClientRects()).some((x) => x.width > 0 || x.height > 0)) return el;
  }
  return null;
}

/**
 * Height of a table header as printed once. A header that is itself split across columns has one
 * box per column, and its bounding rect would span both (e.g. 1185px for two fragments), so the
 * fragments' heights are added instead.
 */
function headHeight(head: HTMLTableSectionElement): number {
  const rs = Array.from(head.getClientRects()).filter((r) => r.width > 0 || r.height > 0);
  return rs.length > 1 ? rs.reduce((n, r) => n + r.height, 0) : head.getBoundingClientRect().height;
}

/**
 * The bottom margin that ends a print-shell row, where only that margin runs past the foot of a
 * page. Measured in Chrome print (moving the row's end across the foot in 0.1-1px steps):
 * - a table split across pages under its repeated header (div.om-table-block > table with a thead,
 *   e.g. Table 5-3): Chrome truncates the margin at the break, the next page starts at its top;
 * - a block that sits whole on the page (Table 2-12): Chrome keeps the margin on the next page;
 * - a split plain block, a nested split block, a split table without a thead: Chrome keeps the
 *   rest of the margin (margin minus what fitted) on the next page, as the copy does;
 * - a margin between the block and a following sibling: truncated, as the multicol copy does too.
 * The copy carries the margin in every case, so it is dropped only in the first.
 */
function truncateFootMargin(pages: Pages, row: HTMLTableRowElement) {
  const view = row.ownerDocument.defaultView!;
  const rs = Array.from(row.getClientRects()).filter((r) => r.width > 0 || r.height > 0);
  if (rs.length < 2) return;
  const tail = rs[rs.length - 1];
  if (tail.top - pages.box.getBoundingClientRect().top > 0.5) return;
  // The margin that ends the row: its cells' last children, down through margins that collapse,
  // when that block is (or ends in) a table split across columns under its repeated header.
  const chain: HTMLElement[] = [];
  let margin = 0;
  Array.from(row.cells).forEach((cell) => {
    const block = cell.lastElementChild;
    if (!block) return;
    const table = block.tagName === 'TABLE' ? block : block.lastElementChild;
    if (!table || table.tagName !== 'TABLE') return;
    const thead = (table as HTMLTableElement).tHead;
    if (!thead || view.getComputedStyle(thead).display !== 'table-header-group') return;
    const cols = new Set(Array.from(table.getClientRects()).filter((r) => r.width > 0 || r.height > 0).map((r) => pages.colAt(r.left)));
    if (cols.size < 2) return;
    for (let el = block as HTMLElement | null; el; el = el.lastElementChild as HTMLElement | null) {
      const cs = view.getComputedStyle(el);
      margin = Math.max(margin, parseFloat(cs.marginBottom) || 0);
      chain.push(el);
      if (cs.display !== 'block' || parseFloat(cs.paddingBottom) > 0 || parseFloat(cs.borderBottomWidth) > 0) break;
    }
  });
  if (!chain.length || margin <= 0 || tail.height > margin + 0.5) return;
  chain.forEach((el) => el.style.setProperty('margin-bottom', '0', 'important'));
}

/**
 * Rows under a merged cell (rowspan) keep the heights they have on one long page. Chrome sizes a
 * table's rows before it breaks the table into pages: a merged cell taller than its rows shares its
 * extra height out over them then, and a page break inside the group (with the repeated header after
 * it) does not size them again; the merged cell's text pushed past the break runs on over the rows
 * below. In the copy anything added to a merged cell's text would be shared out again, over rows on
 * both sides of the break, so these rows get their heights fixed here and grow only where a break
 * adds to them (growRow). Returns the rows stretched past their own cells' content (by a merged
 * cell taller than its rows): such a row is empty below that content.
 */
function freezeMergedRows(pages: Pages, table: HTMLTableElement): Set<HTMLTableRowElement> {
  const rows: HTMLTableRowElement[] = [];
  Array.from(table.tBodies).forEach((tbody) => {
    let reach = 0;
    Array.from(tbody.rows).forEach((row, r) => {
      const crossed = r < reach;
      Array.from(row.cells).forEach((cell) => (reach = Math.max(reach, r + Math.max(1, cell.rowSpan))));
      if (crossed || r < reach - 1) rows.push(row);
    });
  });
  const stretched = new Set<HTMLTableRowElement>();
  if (!rows.length) return stretched;
  const view = table.ownerDocument.defaultView!;
  const box = pages.box.style;
  const height = box.height;
  box.height = '4000000px'; // one column: no breaks
  const sizes = rows.map((row) => {
    const r = row.getBoundingClientRect();
    // Where the row would end on its own cells' content: the lowest content of a one-row cell, with
    // that cell's bottom padding and border (within the half pixel of a collapsed border).
    const ends = Array.from(row.cells)
      .filter((cell) => cell.rowSpan === 1)
      .map((cell) => {
        const cs = view.getComputedStyle(cell);
        const range = cell.ownerDocument.createRange();
        range.selectNodeContents(cell);
        const bottoms = Array.from(range.getClientRects()).filter((x) => x.width > 0 || x.height > 0).map((x) => x.bottom);
        const top = cell.getBoundingClientRect().top + (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.paddingTop) || 0);
        return (bottoms.length ? Math.max(...bottoms) : top) + (parseFloat(cs.paddingBottom) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
      });
    if (ends.length && r.bottom - Math.max(...ends) > 1.5) stretched.add(row);
    return r.height;
  });
  box.height = height;
  rows.forEach((row, i) => row.style.setProperty('height', `${sizes[i]}px`, 'important'));
  return stretched;
}

/** Grow a row frozen by freezeMergedRows by h. */
function growRow(row: HTMLTableRowElement, h: number) {
  const now = parseFloat(row.style.getPropertyValue('height')) || row.getBoundingClientRect().height;
  row.style.setProperty('height', `${now + h}px`, 'important');
}

/**
 * Empirical fit for the app's 1px collapsed grid (Table 6-2, "Compaction"), measured in Chrome
 * print: a header repeated on a new page prints 0.5px taller than its clone in the copy when the
 * table is border-collapse: collapse, every cell of the header's first row has a 1px top border,
 * every cell of the body row under it has a 1px top border, and the thead itself has no border.
 * Only that combination is adjusted; other combinations measured from -1.5 to +1.5px and are left
 * as they are. Returns the extra height (0.5 or 0).
 */
function gridFit(table: HTMLTableElement, head: HTMLTableSectionElement, row: HTMLTableRowElement): number {
  const view = table.ownerDocument.defaultView!;
  const hr = head.rows[0];
  const top1 = (cells: HTMLCollectionOf<HTMLTableCellElement>) => cells.length > 0 && Array.from(cells).every((c) => parseFloat(view.getComputedStyle(c).borderTopWidth) === 1);
  const hs = view.getComputedStyle(head);
  const headBare = [hs.borderTopWidth, hs.borderBottomWidth, hs.borderLeftWidth, hs.borderRightWidth].every((w) => !parseFloat(w));
  return hr && top1(row.cells) && top1(hr.cells) && headBare && view.getComputedStyle(table).borderCollapse === 'collapse' ? 0.5 : 0;
}

/**
 * In a border-collapse table, the header copy inserted as a body row shares a border with the row
 * above it: the last row of the previous page. Where that row has no bottom border of its own (the
 * borderless rows of a checklist table), the copy's top border collapses into it and the row grows
 * by half that border (15.19px to 15.69px for a 1px border, measured in Chrome). In print the
 * repeated header is on the next page and the row keeps its height, so the copy made it run past
 * the page foot early. The copy's top border is taken off and its own height kept with padding.
 * Where the row above has its own border (a full grid) neither height changes and nothing is added.
 */
function keepRowAboveCopy(view: Window, copy: HTMLTableRowElement) {
  if (view.getComputedStyle(copy.closest('table')!).borderCollapse !== 'collapse') return;
  const cells = Array.from(copy.cells);
  if (!cells.some((c) => parseFloat(view.getComputedStyle(c).borderTopWidth) > 0)) return;
  const before = copy.getBoundingClientRect().height;
  const pads = cells.map((c) => parseFloat(view.getComputedStyle(c).paddingTop) || 0);
  cells.forEach((c) => c.style.setProperty('border-top-width', '0', 'important'));
  const lost = before - copy.getBoundingClientRect().height;
  if (lost > 0) cells.forEach((c, j) => c.style.setProperty('padding-top', `${pads[j] + lost}px`, 'important'));
}

/** Most pages one split table row may be followed across before the measure gives up. */
const SPLIT_ROW_CAP = 100;

/**
 * Add the table headers Chrome repeats at the top of each printed page a table continues on.
 * Returns false when a split row did not settle within SPLIT_ROW_CAP pages.
 */
function repeatTableHeads(pages: Pages, scope: Element, skip: Element | null): boolean {
  const view = scope.ownerDocument.defaultView!;
  let settled = true;
  scope.querySelectorAll('table').forEach((table) => {
    if (table === skip) return;
    const head = table.tHead;
    if (!head || view.getComputedStyle(head).display !== 'table-header-group') return;
    if (head.getBoundingClientRect().height <= 0) return;
    // Chrome does not print a table header alone at the foot of a page: the table, and anything
    // kept with it (a title with break-after: avoid), starts on the next page instead.
    const headCol = pages.last(head);
    const firstRow = table.tBodies[0]?.rows[0];
    const rowCol = firstRow ? pages.first(firstRow) : null;
    if (headCol != null && rowCol != null && rowCol > headCol) {
      let start: Element = table;
      for (let p = table.previousElementSibling; p; p = p.previousElementSibling) {
        if (!/^avoid/.test(view.getComputedStyle(p).breakAfter) || pages.last(p) !== headCol) break;
        start = p;
      }
      (start as HTMLElement).style.setProperty('break-before', 'column', 'important');
    }
    const stretched = freezeMergedRows(pages, table);
    // A footer group (the closing border of a table with a split row) is repeated by Chrome at the
    // foot of each page the table breaks on. Measured in Chrome print: a row kept whole ends half a
    // pixel above the footer (its collapsed bottom border is drawn whole there), and the text of a
    // row split at the foot ends above the split cell's own bottom border, drawn over the footer.
    // A cell whose content ends on the page keeps its bottom padding there too, above the footer
    // (measured: a one-line cell whose line box ends 7px above the column foot, with 5px padding, a
    // 1px border and the 1px footer, stays; half a pixel lower it does not). A cell of a row
    // stretched by a merged cell ends in the empty part below its content, where that padding is not.
    const foot = table.tFoot && view.getComputedStyle(table.tFoot).display === 'table-footer-group' ? table.tFoot : null;
    const footH = foot ? foot.getBoundingClientRect().height : 0;
    const rowReserve = foot ? footH + 0.5 : 0;
    const cellReserve = (cell: Element, padded = false) => {
      if (!foot) return 0;
      const cs = view.getComputedStyle(cell);
      return footH + (parseFloat(cs.borderBottomWidth) || 0) + (padded ? parseFloat(cs.paddingBottom) || 0 : 0);
    };
    const footY = pages.box.getBoundingClientRect().top + pages.height - rowReserve;
    const bodyRows = Array.from(table.tBodies).flatMap((b) => Array.from(b.rows));
    const lastRow = bodyRows[bodyRows.length - 1];
    /** Whether el has a box in column k that ends where the repeated footer prints. */
    const inFoot = (el: Element, k: number) => Array.from(el.getClientRects()).some((x) => x.height > 0 && pages.colAt(x.left) === k && x.bottom > footY + 0.01);
    /** Line boxes (top, bottom, column) of a cell's text. */
    const lineBoxes = (cell: Element) => {
      const out: { top: number; bottom: number; col: number }[] = [];
      const walker = cell.ownerDocument.createTreeWalker(cell, 4 /* SHOW_TEXT */);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const lineH = parseFloat(view.getComputedStyle((n as Text).parentElement!).lineHeight) || 0;
        const range = cell.ownerDocument.createRange();
        range.selectNodeContents(n);
        Array.from(range.getClientRects()).forEach((r) => {
          if (r.width <= 0 && r.height <= 0) return;
          const half = Math.max(0, (lineH - r.height) / 2);
          out.push({ top: r.top - half, bottom: r.bottom + half, col: pages.colAt(r.left) });
        });
      }
      return out;
    };
    /**
     * Where print breaks the merged cells that run over row past the foot of column k, or null: the
     * end of their last line that fits above the footer. Chrome breaks a table row at one offset for
     * all its cells: what the row's own cells hold below that offset goes on to the next page with
     * the merged text (measured: a one-line cell ending 5px below the last line of a merged cell
     * that fits, and 4px above the footer, printed on the next page).
     */
    const mergedFoot = (row: HTMLTableRowElement, k: number): number | null => {
      const body = row.parentElement as HTMLTableSectionElement;
      const r = row.sectionRowIndex;
      const limitOf = (cell: Element) => pages.box.getBoundingClientRect().top + pages.height - cellReserve(cell);
      let y: number | null = null;
      for (let i = 0; i < r; i += 1)
        Array.from(body.rows[i].cells).forEach((cell) => {
          if (cell.rowSpan < 2 || i + cell.rowSpan <= r) return;
          const lines = lineBoxes(cell);
          const limit = limitOf(cell);
          const inK = lines.filter((l) => l.col === k);
          if (!inK.length || !lines.some((l) => l.col > k || (l.col === k && l.bottom > limit + 0.01))) return;
          const fit = inK.filter((l) => l.bottom <= limit + 0.01);
          const at = fit.length ? Math.max(...fit.map((l) => l.bottom)) : Math.min(...inK.map((l) => l.top));
          y = y == null ? at : Math.min(y, at);
        });
      return y;
    };
    /** Whether a cell merged down from an earlier row covers row. */
    const crossedRow = (row: HTMLTableRowElement) => {
      const body = row.parentElement as HTMLTableSectionElement;
      const r = row.sectionRowIndex;
      for (let i = 0; i < r; i += 1) if (Array.from(body.rows[i].cells).some((cell) => i + cell.rowSpan > r)) return true;
      return false;
    };
    /**
     * Push what continues after column k of a split row down by h. Returns 'whole' when the row moves
     * on whole, 'split' when part of it does, null when nothing moves.
     * A row whose text fits above the footer but whose cell padding does not has no break point
     * there: Chrome moves the whole row on. Not a row stretched by a merged cell: Chrome breaks it in
     * the empty part below its cells' content (measured: a merged cell of 70 lines over 15 rows).
     */
    const breakRow = (row: HTMLTableRowElement, k: number, h: number, cells: HTMLTableCellElement[]): 'whole' | 'split' | null => {
      const colFoot = pages.box.getBoundingClientRect().top + pages.height;
      const merged = foot ? mergedFoot(row, k) : null;
      const reserve = (cell: Element, padded = false) => Math.max(cellReserve(cell, padded), merged == null ? 0 : colFoot - merged);
      // A cell that continues breaks above its own border. A cell whose content fits there but not
      // with its bottom padding as well (it would end on this page) has no break point at the end:
      // Chrome then moves the whole row on (measured: the last line 1px into that padding moves the
      // row, 6px past it the row splits before that line).
      // A row stretched by a merged cell ends in the empty part below its cells' content, but the
      // same holds for that content: a cell whose content fits above the footer (rowReserve) but not
      // with its bottom padding and border as well moves the row on whole. The merged cell's break
      // does not change this: such content below the merged cell's last line on the page stays
      // (measured on a 15-row group under 70 merged lines: a cell's last line ending 7.27px above
      // the column foot moves the row, 7.61px above it stays, also 7.73px above with the merged text
      // breaking 13.52px above; 7.5px = rowReserve, the 1px border and the 5px padding).
      const at = cells.map((cell) => breakPoint(pages, cell, k, reserve(cell)));
      const endReserve = (cell: Element, padded: boolean) => rowReserve + cellReserve(cell, padded) - footH;
      const band =
        !!foot &&
        cells.some((cell, i) =>
          stretched.has(row)
            ? !breakPoint(pages, cell, k, endReserve(cell, false)) && !!breakPoint(pages, cell, k, endReserve(cell, true))
            : !at[i] && !!breakPoint(pages, cell, k, reserve(cell, true)),
        );
      // Nothing of the row's content would stay in column k (each cell breaks before its first line):
      // Chrome leaves no empty slice of the row at the foot of the page, it moves the row on whole
      // (measured: a row stretched by a merged cell whose text breaks above the row's first line).
      const empty = at.some(Boolean) && at.every((n, i) => (n ? n === leadOf(cells[i]) : !leadOf(cells[i])));
      if (foot && pages.first(row) === k && inFoot(row, k) && ((!at.some(Boolean) && !stretched.has(row)) || band || empty)) {
        if (crossedRow(row)) {
          // A forced break before a row under a merged cell lands after what that cell's text runs
          // on into column k + 1 (measured: two pages on). The row's content is pushed there instead,
          // under the header, and the row grows by the part of column k it leaves empty.
          const top = Array.from(row.getClientRects()).find((x) => x.height > 0 && pages.colAt(x.left) === k)?.top ?? colFoot;
          cells.forEach((cell) => {
            const lead = leadOf(cell);
            if (lead) insertGap(pages, lead, k, h);
            else cell.insertBefore(spacer(cell.ownerDocument, h), cell.firstChild);
          });
          growRow(row, Math.max(0, colFoot - top));
          row.setAttribute(MOVED_ATTR, String(k + 1));
        } else {
          row.style.setProperty('break-before', 'column', 'important');
          cells.forEach((cell) => cell.insertBefore(spacer(cell.ownerDocument, h), cell.firstChild));
        }
        return 'whole';
      }
      at.forEach((n) => n && insertGap(pages, n, k, h));
      return at.some(Boolean) ? 'split' : null;
    };
    /**
     * A row let split that the copy moves whole onto column k + 1, where only its cells' bottom
     * padding runs past the foot of column k. In print the repeated footer takes the foot of page
     * k, the row's text runs past it too, and Chrome splits the row there (measured: a merged
     * group taller than a page, its released row's last line carried over). The row is laid out
     * once with its text that much lower, which gives the break print takes (lines kept together
     * as Chrome keeps them); that break is then held by a spacer filling the foot of column k.
     */
    const splitAtFoot = (row: HTMLTableRowElement, k: number, cells: HTMLTableCellElement[]) => {
      const lower = Math.max(0, ...cells.map((c) => cellReserve(c)));
      const saved = cells.map((c) => [c.style.getPropertyValue('padding-top'), c.style.getPropertyPriority('padding-top')]);
      const pads = cells.map((c) => parseFloat(view.getComputedStyle(c).paddingTop) || 0);
      cells.forEach((c, i) => c.style.setProperty('padding-top', `${pads[i] + lower}px`, 'important'));
      const at = pages.first(row) === k ? cells.map((c) => breakPoint(pages, c, k)) : [];
      cells.forEach((c, i) => c.style.setProperty('padding-top', saved[i][0], saved[i][1]));
      if (!at.some((n) => n)) return;
      const fills = at.map((n) => {
        if (!n) return null;
        const s = spacer(row.ownerDocument, pages.height);
        s.setAttribute(FILL_ATTR, '1');
        n.parentNode!.insertBefore(s, n);
        return s;
      });
      const bottom = pages.box.getBoundingClientRect().top + pages.height;
      const held = fills.every((s) => {
        if (!s) return true;
        const r = Array.from(s.getClientRects()).find((x) => x.width > 0 || x.height > 0);
        if (!r || pages.colAt(r.left) !== k) return false;
        s.style.height = `${Math.max(0, bottom - r.top)}px`;
        return true;
      });
      if (!held || pages.first(row) !== k) fills.forEach((s) => s?.remove());
    };
    /**
     * A split row whose last part ends where the repeated footer prints, with none of its content
     * left to break there: Chrome draws each cell's bottom padding and border at the end of its last
     * part, so that much of the row goes on to the next page, under the repeated header (measured: a
     * released row whose 70-line cell, without bottom padding, ended 1px above the column foot; the
     * next page started with a 6px slice of the row, its other cells' 5px padding and 1px border).
     * Each cell gets a spacer that ends h into column k + 1, where its padding and border follow.
     */
    const carryTail = (row: HTMLTableRowElement, k: number, h: number) => {
      const top = pages.box.getBoundingClientRect().top;
      Array.from(row.cells).forEach((cell) => {
        const s = spacer(cell.ownerDocument, 0);
        cell.appendChild(s);
        const r = Array.from(s.getClientRects()).find((x) => x.width > 0 || x.height > 0);
        const c = r ? pages.colAt(r.left) : k + 1;
        if (!r || c > k) {
          s.remove();
          return;
        }
        s.style.height = `${top + pages.height - r.top + (k - c) * pages.height + h}px`;
      });
    };
    let prev = pages.last(head) ?? 0;
    Array.from(table.tBodies).forEach((tbody) => {
      let reach = 0; // rows still covered by a cell merged down (rowspan) from an earlier row
      const all = Array.from(tbody.rows);
      all.forEach((row, r) => {
        if (row.hasAttribute('data-om-pp-head')) return;
        const crossed = r < reach;
        Array.from(row.cells).forEach((cell) => (reach = Math.max(reach, r + Math.max(1, cell.rowSpan))));
        const merged = r < reach - 1 || crossed;
        if (foot && !crossed) {
          // A row (or the rows of its merged cell) kept whole that would end under the footer starts
          // the next page.
          const end = all[Math.min(all.length, reach) - 1];
          const at = pages.first(row);
          if (at != null && at === prev && end !== lastRow && pages.last(end) === at && inFoot(end, at) && /^avoid/.test(view.getComputedStyle(row).breakInside))
            (row as HTMLElement).style.setProperty('break-before', 'column', 'important');
        }
        // A row let split (releaseOversizedRows) also breaks where it would run under the footer.
        const loose = !!foot && !/^avoid/.test(view.getComputedStyle(row).breakInside);
        const before = row.previousElementSibling;
        if (loose && row !== lastRow && before && pages.first(row) === prev + 1 && pages.last(before) === prev)
          splitAtFoot(row, prev, merged ? Array.from(row.cells).filter((cell) => cell.rowSpan === 1) : Array.from(row.cells));
        const start = pages.first(row);
        if (start == null) return;
        if (start > prev && crossed) {
          // A header row inserted here would join the merged cell above and shift the rows under it;
          // push this row's own cells down by the header's height instead.
          // The row is kept whole: taller now, it could otherwise split back to the foot of the page
          // before (its padding there, the rest here), where print does not put it.
          const h = headHeight(head) + gridFit(table, head, row);
          (row as HTMLElement).style.setProperty('break-inside', 'avoid', 'important');
          growRow(row, h);
          Array.from(row.cells).forEach((cell) => cell.insertBefore(spacer(cell.ownerDocument, h), cell.firstChild));
        } else if (start > prev) {
          Array.from(head.rows).forEach((hr, i) => {
            const copy = hr.cloneNode(true) as HTMLElement;
            copy.setAttribute('data-om-pp-head', '1');
            if (i === 0) {
              copy.style.setProperty('break-before', 'column', 'important');
              if (gridFit(table, head, row)) {
                Array.from((hr as HTMLTableRowElement).cells).forEach((c, j) => {
                  const pt = parseFloat(view.getComputedStyle(c).paddingTop) || 0;
                  (copy as HTMLTableRowElement).cells[j]?.style.setProperty('padding-top', `${pt + 0.5}px`, 'important');
                });
              }
            }
            tbody.insertBefore(copy, row);
            if (i === 0) keepRowAboveCopy(view, copy as HTMLTableRowElement);
          });
          // The page break is now before the header; a forced one on the row would add a second.
          if (forcedBreak(row, 'before') || /^column$/.test(view.getComputedStyle(row).breakBefore))
            (row as HTMLElement).style.setProperty('break-before', 'auto', 'important');
        }
        // A row split across pages continues under the repeated header.
        if (merged) {
          // Under a merged cell the row's frozen height grows by the header (the part after the
          // break starts that much lower), and its own one-row cells are pushed as in any split row.
          // A merged cell's text is not pushed: what print moves on to the next page there runs
          // past the rows it spans and does not make them taller.
          for (let k = pages.first(row) ?? start, guard = 0; k < (pages.lastFilled(row) ?? k) || (loose && inFoot(row, k)); k += 1, guard += 1) {
            if (guard >= SPLIT_ROW_CAP) {
              settled = false;
              break;
            }
            const h = headHeight(head) + gridFit(table, head, row);
            const natural = k < (pages.lastFilled(row) ?? k);
            if (natural) growRow(row, h);
            const moved = breakRow(row, k, h, Array.from(row.cells).filter((cell) => cell.rowSpan === 1));
            // A stretched row that breaks in its empty part where the footer starts: the last
            // rowReserve px of column k are not its own in print, and that much more of it goes on to
            // the next page (measured: without this, a group stretched over 4 pages printed 1.5px
            // lower per page).
            if (natural && moved !== 'whole' && stretched.has(row)) growRow(row, rowReserve);
            if (!natural && !moved) break;
            if (!natural) growRow(row, h);
          }
        } else {
          // The repeated header sits the same half pixel lower over a continued row as over a new one.
          for (let k = pages.first(row) ?? start, guard = 0; k < (pages.last(row) ?? k) || (loose && inFoot(row, k)); k += 1, guard += 1) {
            if (guard >= SPLIT_ROW_CAP) {
              settled = false;
              break;
            }
            const h = headHeight(head) + gridFit(table, head, row);
            const natural = k < (pages.last(row) ?? k);
            if (!breakRow(row, k, h, Array.from(row.cells))) {
              if (natural) {
                // Nothing of the row's content goes on past column k, only its cells' bottom padding
                // and border: in print they follow the repeated header there too (measured: a cut
                // merged cell whose text, with the 5px after it, ended 6px short of the page foot).
                if (loose) carryTail(row, k, h);
                continue;
              }
              break;
            }
          }
        }
        // A row under a merged cell that goes on to the next page gets an empty box there; that
        // page has not started with this row.
        prev = (merged ? pages.lastFilled(row) : pages.last(row)) ?? prev;
      });
    });
  });
  return settled;
}

export type PrintPagination = {
  /** Printed pages the document fills. */
  pageCount: number;
  /** 1-based printed page of each element of root matching the selector (elements without a box are left out). */
  pages: Map<Element, number>;
  /** False when a split table row did not settle within the cap: the pages are then not reliable. */
  settled: boolean;
  /** Elements of root matching the selector that print on more than one page. */
  split: Element[];
};

/**
 * Lay out `root` (the print window's #om-root, already in its print form) as Chrome prints it and
 * return the printed page of each element matching `selector`. Front matter blocks separated by
 * forced page breaks are measured one after the other; a root-level table whose header group
 * repeats on every page (the running header) takes that header's height off every page.
 */
export function measurePrintPages(
  root: HTMLElement,
  selector: string,
  page?: PrintPageBox,
  /** Page boxes of named pages (CSS `page`); by default read from the document's `@page <name>` rules. */
  named: Record<string, PrintPageBox> = {}
): PrintPagination {
  const doc = root.ownerDocument;
  const size = page || printPageBox(doc);
  const restore = printMediaOn(doc);
  const namedBoxes: Record<string, PrintPageBox> = { ...named };
  const boxOf = (name: string): PrintPageBox => (!name ? size : (namedBoxes[name] ||= printPageBox(doc, name)));
  const boxes: Pages[] = [];
  const pages = new Map<Element, number>();
  let used = 0;
  let settled = true;
  const split: Element[] = [];
  try {
    const segments: Element[][] = [];
    const names: string[] = [];
    Array.from(root.children).forEach((child, i, all) => {
      const prev = all[i - 1];
      const name = pageName(child);
      // Chrome starts a new page where the page name changes, as at a forced break.
      if (!segments.length || forcedBreak(child, 'before') || (prev && forcedBreak(prev, 'after')) || name !== names[names.length - 1]) {
        segments.push([]);
        names.push(name);
      }
      segments[segments.length - 1].push(child);
    });
    segments.forEach((seg, si) => {
      const box = boxOf(names[si]);
      const shell = seg.length === 1 && seg[0].tagName === 'TABLE' ? (seg[0] as HTMLTableElement) : null;
      const head = shell?.tHead;
      const headH =
        head && doc.defaultView!.getComputedStyle(head).display === 'table-header-group'
          ? head.getBoundingClientRect().height
          : 0;
      const pagesBox = new Pages(doc, box.width, (used === 0 ? box.firstHeight : box.height) - headH);
      boxes.push(pagesBox);
      const wrap = root.cloneNode(false) as HTMLElement;
      pagesBox.box.appendChild(wrap);
      const targets: [Element, Element][] = [];
      seg.forEach((el) => {
        const copy = el.cloneNode(true) as HTMLElement;
        wrap.appendChild(copy);
        const list = (x: Element) => [...(x.matches(selector) ? [x] : []), ...Array.from(x.querySelectorAll(selector))];
        const b = list(copy);
        list(el).forEach((x, j) => targets.push([x, b[j]]));
      });
      const shellCopy = headH ? (wrap.firstElementChild as HTMLTableElement) : null;
      shellCopy?.tHead?.style.setProperty('display', 'none', 'important');
      // Forced page breaks become column breaks; the ones at the segment edges are the page starts.
      Array.from(wrap.querySelectorAll('*')).forEach((el) => {
        const s = (el as HTMLElement).style;
        if (forcedBreak(el, 'before')) s.setProperty('break-before', 'column', 'important');
        if (forcedBreak(el, 'after')) s.setProperty('break-after', 'column', 'important');
      });
      Array.from(wrap.children).forEach((el, i, all) => {
        if (i === 0) (el as HTMLElement).style.setProperty('break-before', 'auto', 'important');
        if (i === all.length - 1) (el as HTMLElement).style.setProperty('break-after', 'auto', 'important');
      });
      if (shellCopy) {
        // Shell rows in order: each row's table headers first, then its margin at a page foot.
        Array.from(shellCopy.tBodies).forEach((tbody) =>
          Array.from(tbody.rows).forEach((row) => {
            if (!repeatTableHeads(pagesBox, row, shellCopy)) settled = false;
            truncateFootMargin(pagesBox, row);
          }),
        );
      } else if (!repeatTableHeads(pagesBox, wrap, shellCopy)) settled = false;
      targets.forEach(([orig, copy]) => {
        // A row moved whole by breakRow prints from the column its content was pushed to.
        const moved = copy.hasAttribute(MOVED_ATTR) ? Number(copy.getAttribute(MOVED_ATTR)) : null;
        const col = moved ?? pagesBox.first(copy);
        if (col != null) pages.set(orig, used + col + 1);
        const cols = new Set(Array.from(copy.getClientRects()).filter((r) => r.height >= 1).map((r) => pagesBox.colAt(r.left)));
        if (cols.size > 1) split.push(orig);
      });
      used += pagesBox.count();
    });
    return { pageCount: used, pages, settled, split };
  } finally {
    boxes.forEach((b) => b.box.remove());
    restore();
  }
}

function isBlankBlock(node: Node): boolean {
  if (node.nodeType === 3) return !(node.textContent || '').trim();
  if (node.nodeType !== 1) return true;
  const el = node as Element;
  return !el.querySelector('img, table, svg, canvas') && !(el.textContent || '').trim();
}

/**
 * "Keep on one page" only holds a table that fits on one printed page together with the heading
 * printed with it, under the running header (`runningHeader`, measured in print form). A taller
 * table loses the keep here, before the print shell is built, so it prints as it does without
 * the option: heading and first rows together, the rest on the next pages.
 */
export function releaseOverPageKeeps(root: HTMLElement, blocks: Node[], runningHeader?: HTMLElement, page?: PrintPageBox): void {
  const isKeep = (n: Node) => n.nodeType === 1 && ((n as Element).matches('.om-table-keep') || !!(n as Element).querySelector('.om-table-keep'));
  if (!blocks.some(isKeep)) return;
  const doc = root.ownerDocument;
  const size = page || printPageBox(doc);
  const restore = printMediaOn(doc);
  // Printed width, set from a sheet so the root's own style attribute is never written.
  const width = doc.createElement('style');
  width.textContent = `#${root.id || 'om-root'} { width: ${size.width}px !important; max-width: none !important; }`;
  (doc.head || doc.documentElement).appendChild(width);
  try {
    let headH = 0;
    if (runningHeader) {
      // Measured as the print shell holds it: a repeating table header row.
      const shell = doc.createElement('table');
      shell.className = 'om-print-shell';
      const head = shell.createTHead();
      head.insertRow().insertCell().appendChild(runningHeader.cloneNode(true));
      root.insertBefore(shell, root.firstChild);
      headH = head.getBoundingClientRect().height;
      shell.remove();
    }
    const tooTall: Element[] = [];
    blocks.forEach((node, i) => {
      if (!isKeep(node)) return;
      const el = node as Element;
      let heading: Element | null = null;
      for (let j = i - 1; j >= 0; j -= 1) {
        if (isBlankBlock(blocks[j])) continue;
        const prev = blocks[j] as Element;
        if (/^H[234]$/.test(prev.tagName || '')) heading = prev;
        break;
      }
      // Measured as the print shell holds it: heading and table glued in one keep row, from the
      // top of the row (the heading's top margin included) to the bottom of the table block. The
      // block's bottom margin is left out: it may run past the page foot, where it is truncated.
      const shell = doc.createElement('table');
      shell.className = 'om-print-shell';
      const row = shell.createTBody().insertRow();
      row.className = 'om-shell-keep';
      const glued = doc.createElement('div');
      glued.className = 'om-keep-head';
      if (heading) glued.appendChild(heading.cloneNode(true));
      glued.appendChild(el.cloneNode(true));
      row.insertCell().appendChild(glued);
      root.appendChild(shell);
      const h = glued.lastElementChild!.getBoundingClientRect().bottom - row.getBoundingClientRect().top;
      shell.remove();
      if (h > size.height - headH) tooTall.push(el);
    });
    tooTall.forEach((el) => {
      el.classList.remove('om-table-keep');
      el.querySelectorAll('.om-table-keep').forEach((k) => k.classList.remove('om-table-keep'));
    });
  } finally {
    width.remove();
    restore();
  }
}

const DATA_ROW = 'table:not(.om-print-shell):not(.om-cover-frame) > tbody > tr';

/** Marks the closing-border footer added to a table that splits a row across pages. */
const PRINT_FOOT_ATTR = 'data-om-print-foot';

/**
 * An empty footer row: Chrome repeats a table's footer at the foot of every page the table breaks
 * on, so a row split there is closed by its 1px top border. At the end of the table it joins the
 * table's own bottom border.
 */
function addClosingFoot(table: HTMLTableElement) {
  if (table.tFoot) return;
  const cols = Math.max(1, ...Array.from(table.rows).map((r) => Array.from(r.cells).reduce((n, c) => n + Math.max(1, c.colSpan), 0)));
  const row = table.createTFoot().insertRow();
  row.setAttribute(PRINT_FOOT_ATTR, '1');
  const cell = row.insertCell();
  cell.colSpan = cols;
  cell.style.cssText =
    'padding:0 !important;height:0 !important;border:0 !important;border-top:1px solid #111 !important;' +
    'line-height:0 !important;font-size:0 !important;background:none !important;';
}

/**
 * Print keeps table rows whole (break-inside: avoid): a row that does not fit at the foot of a page
 * moves to the next one, and Chrome keeps the rows of a merged cell (rowspan) together the same way.
 * A row, or a merged group, taller than a page cannot be kept whole: its rows are let split where
 * they fall, as every row did before, the table gets a footer that closes each page it breaks on,
 * and the print measure then follows it as it prints. Returns those rows.
 */
export function releaseOversizedRows(root: HTMLElement): HTMLElement[] {
  if (!root.querySelector(DATA_ROW)) return [];
  const rows = new Set<HTMLElement>();
  measurePrintPages(root, `${DATA_ROW}, ${DATA_ROW} > td[rowspan]`).split.forEach((el) => {
    const tr = (el.tagName === 'TR' ? el : el.parentElement) as HTMLTableRowElement;
    const body = tr.parentElement as HTMLTableSectionElement;
    const span = el.tagName === 'TR' ? 1 : Math.max(1, (el as HTMLTableCellElement).rowSpan);
    for (let r = tr.sectionRowIndex; r < Math.min(body.rows.length, tr.sectionRowIndex + span); r += 1) rows.add(body.rows[r]);
  });
  rows.forEach((row) => row.style.setProperty('break-inside', 'auto', 'important'));
  new Set(Array.from(rows, (row) => row.closest('table'))).forEach((t) => t && addClosingFoot(t));
  return Array.from(rows);
}
