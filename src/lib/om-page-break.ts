/**
 * Page break on a section, figure or table: the item starts on a new page in print, Preview and both
 * PDFs. The flag is `startOnNewPage: true` on the section's media, the figure or the table (absent:
 * off). Print HTML only marks the item with this class; the class has no CSS of its own. The print
 * shell turns a marked block into a page break on its row (the `tr.om-major-break` rule majors use),
 * and the text PDF into a `break` block, so a book with no break prints byte for byte as before.
 */
export const PAGE_BREAK_CLASS = 'om-page-break';

/** ` om-page-break` for an item with the page break on, else ''. */
export function pageBreakClass(item: { startOnNewPage?: boolean } | null | undefined): string {
  return item?.startOnNewPage === true ? ` ${PAGE_BREAK_CLASS}` : '';
}

function isEl(node: Node | undefined): node is Element {
  return !!node && node.nodeType === 1;
}

/** The block is a marked item, or a heading wrap (heading kept with its first content) holding one. */
function holdsPageBreak(el: Element): boolean {
  if (el.classList?.contains(PAGE_BREAK_CLASS)) return true;
  if (!el.classList?.contains('om-keep-head')) return false;
  return Array.from(el.children).some((child) => child.classList.contains(PAGE_BREAK_CLASS));
}

/** The block ends its page already: a page of its own placed after a section, or a section with attachments. */
function endsPage(el: Element): boolean {
  const last = el.lastElementChild;
  return (
    el.classList?.contains('om-solo-page-mid') ||
    el.classList?.contains('om-pack-section-end') ||
    !!last?.classList?.contains('om-pack-section-end')
  );
}

/**
 * True when the print-shell row of `blocks[i]` must start a new page for a page break. Never for the
 * first block of a run (it follows the contents, or a landscape run that starts its own page), a
 * major heading (it breaks already), or a block right after one that ends its page: no blank pages.
 */
export function pageBreakRow(blocks: Node[], i: number): boolean {
  const el = blocks[i];
  if (!isEl(el) || i === 0 || !holdsPageBreak(el)) return false;
  if (el.matches('h2.om-major-heading') || el.querySelector('h2.om-major-heading')) return false;
  const prev = blocks[i - 1];
  return !(isEl(prev) && endsPage(prev));
}
