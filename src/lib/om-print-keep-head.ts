/** Keep a section heading on the same printed page as its first real body block. */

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
  break-after: avoid-page !important;
  page-break-inside: avoid !important;
  break-inside: avoid !important;
}
#om-root h2.om-major-heading::after,
#om-root h3.om-sub-heading::after,
#om-root h4.om-sub-heading::after,
#om-root .om-major-heading::after,
#om-root .om-sub-heading::after {
  content: "";
  display: block;
  height: 1.35in;
  margin-bottom: -1.35in;
}
#om-root p.om-body-p,
#om-root .om-keep-head + p,
#om-root h2 + p,
#om-root h3 + p,
#om-root h4 + p {
  page-break-before: avoid !important;
  break-before: avoid-page !important;
}
.om-keep-head {
  page-break-inside: avoid !important;
  break-inside: avoid-page !important;
  break-inside: avoid !important;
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

export function glueHeadingToFollowingContent(doc: Document, blocks: Node[]): Node[] {
  ensureKeepHeadStyle(doc);
  const out: Node[] = [];
  for (let i = 0; i < blocks.length; i += 1) {
    const node = blocks[i];
    if (node.nodeType !== 1 || !isHeadingEl(node as Element)) {
      out.push(node);
      continue;
    }
    const wrap = doc.createElement('div');
    wrap.className = 'om-keep-head';
    wrap.appendChild(node);
    let j = i + 1;
    while (j < blocks.length && isEmptyBlock(blocks[j])) {
      j += 1;
    }
    if (j < blocks.length) {
      const follow = blocks[j];
      if (follow.nodeType !== 1 || !isHeadingEl(follow as Element)) {
        wrap.appendChild(follow);
        i = j;
      }
    }
    out.push(wrap);
  }
  return out;
}
