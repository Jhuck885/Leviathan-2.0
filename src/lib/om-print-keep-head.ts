/**
 * Keep a printed heading with the first content that follows it.
 *
 * Headings that would otherwise sit alone at the foot of a page (a parent before its first child,
 * or a title before a table or figure) are wrapped with that following block in `.om-keep-head`.
 * The print shell then keeps short wraps whole, and flowing wraps (tables / figures) still honor
 * `break-after: avoid` on the heading so the title moves onto the next page with the first rows.
 */

function isHeadingEl(el: Element): boolean {
  return el.tagName === 'H2' || el.tagName === 'H3' || el.tagName === 'H4';
}

function isEmptyBlock(node: Node): boolean {
  if (node.nodeType === 3) return !(node.textContent || '').trim();
  if (node.nodeType !== 1) return true;
  const el = node as Element;
  if (el.querySelector && el.querySelector('img, table, svg, canvas')) return false;
  return !(el.textContent || '').trim();
}

const KEEP_HEAD_STYLE_ID = 'om-keep-head-style';

const KEEP_HEAD_PRINT_CSS = `
#om-root h2.om-major-heading,
#om-root h3.om-sub-heading,
#om-root h4.om-sub-heading,
#om-root .om-major-heading,
#om-root .om-sub-heading {
  page-break-after: avoid !important;
  break-after: avoid !important;
  page-break-inside: avoid !important;
  break-inside: avoid !important;
}
#om-root .om-keep-head + p,
#om-root h2 + p,
#om-root h3 + p,
#om-root h4 + p {
  page-break-before: avoid !important;
  break-before: avoid-page !important;
}
.om-indent, .om-hang {
  white-space: pre-wrap !important;
  tab-size: 4 !important;
}
.om-b, strong.om-b { font-weight: 700 !important; }
.om-i, em.om-i { font-style: italic !important; }
`;

function ensureKeepHeadStyle(doc: Document): void {
  if (doc.getElementById(KEEP_HEAD_STYLE_ID)) return;
  const style = doc.createElement('style');
  style.id = KEEP_HEAD_STYLE_ID;
  style.textContent = KEEP_HEAD_PRINT_CSS;
  (doc.head || doc.documentElement).appendChild(style);
}

function isMajorHeading(el: Element): boolean {
  return el.tagName === 'H2';
}

/**
 * Wrap each heading with following child headings and the first non-heading block after that
 * chain (paragraph, table, figure, …). Empty blocks between them are skipped.
 * Never chain a main-section heading (h2) to the next h2 — each major keeps its own wrap /
 * om-major-break / new-page start. Subheadings (h3/h4) may still glue to the next major so a
 * trailing sub is not stranded alone before the next section. A heading with nothing after it
 * still gets a wrap so the keep-with-next CSS applies.
 */
export function glueHeadingToFollowingContent(doc: Document, blocks: Node[]): Node[] {
  ensureKeepHeadStyle(doc);
  const out: Node[] = [];
  for (let i = 0; i < blocks.length; i += 1) {
    const node = blocks[i];
    if (node.nodeType !== 1 || !isHeadingEl(node as Element)) {
      out.push(node);
      continue;
    }
    const start = node as Element;
    const wrap = doc.createElement('div');
    wrap.className = 'om-keep-head';
    wrap.appendChild(node);
    let last = i;
    let j = i + 1;
    while (j < blocks.length && isEmptyBlock(blocks[j]!)) j += 1;
    // Parent→child chain (h2→h3→h4 or h3→h4). Stop before another h2 when this wrap already
    // started on an h2 so empty majors never share one keep-head / om-major-break.
    while (j < blocks.length && blocks[j]!.nodeType === 1 && isHeadingEl(blocks[j]! as Element)) {
      const next = blocks[j]! as Element;
      if (isMajorHeading(next) && isMajorHeading(start)) break;
      if (isMajorHeading(next) && wrap.querySelector('h2')) break;
      wrap.appendChild(next);
      last = j;
      j += 1;
      while (j < blocks.length && isEmptyBlock(blocks[j]!)) j += 1;
    }
    // First real content after the heading chain (body, table, figure, …).
    // Never treat another heading as that follower — especially an h2 we just refused to chain.
    if (
      j < blocks.length &&
      !(blocks[j]!.nodeType === 1 && isHeadingEl(blocks[j]! as Element))
    ) {
      wrap.appendChild(blocks[j]!);
      last = j;
    }
    out.push(wrap);
    i = last;
  }
  return out;
}
