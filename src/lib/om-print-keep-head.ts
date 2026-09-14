/** Keep a section heading on the same printed page as its first body block. */

function isHeadingEl(el: Element): boolean {
  return el.tagName === 'H2' || el.tagName === 'H3' || el.tagName === 'H4';
}

export function glueHeadingToFollowingContent(doc: Document, blocks: Node[]): Node[] {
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
    const next = blocks[i + 1];
    if (next) {
      if (next.nodeType === 1 && !isHeadingEl(next as Element)) {
        wrap.appendChild(next);
        i += 1;
      } else if (next.nodeType === 3 && (next.textContent || '').trim()) {
        wrap.appendChild(next);
        i += 1;
      }
    }
    out.push(wrap);
  }
  return out;
}
