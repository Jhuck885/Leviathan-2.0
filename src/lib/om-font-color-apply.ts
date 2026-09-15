import { displayLineHtml, serializeLineEl } from './om-rich-text';

function lineEls(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('[data-om-line]')];
}

function offsetFromLineStart(el: HTMLElement, container: Node, offset: number): number {
  try {
    const pre = document.createRange();
    pre.selectNodeContents(el);
    pre.setEnd(container, offset);
    return pre.toString().length;
  } catch {
    return -1;
  }
}

function lineIntersection(el: HTMLElement, range: Range): { start: number; end: number } {
  const len = (el.textContent || '').length;
  const startAt = offsetFromLineStart(el, range.startContainer, range.startOffset);
  const endAt = offsetFromLineStart(el, range.endContainer, range.endOffset);
  let start = startAt >= 0 ? startAt : 0;
  let end = endAt >= 0 ? endAt : len;
  if (!el.contains(range.startContainer) && startAt < 0) start = 0;
  if (!el.contains(range.endContainer) && endAt < 0) end = len;
  if (start > end) {
    const tmp = start;
    start = end;
    end = tmp;
  }
  return { start: Math.max(0, start), end: Math.min(len, end) };
}

function findTextPoint(el: HTMLElement, offset: number): { node: Node; offset: number } | null {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const points: { node: Node; at: number }[] = [];
  let seen = 0;
  let node = walker.nextNode();
  while (node) {
    const len = (node.textContent || '').length;
    points.push({ node, at: seen });
    seen += len;
    node = walker.nextNode();
  }
  if (!points.length) return null;
  for (let i = 0; i < points.length; i++) {
    const len = (points[i].node.textContent || '').length;
    if (offset <= points[i].at + len) {
      return { node: points[i].node, offset: Math.max(0, offset - points[i].at) };
    }
  }
  const last = points[points.length - 1];
  return { node: last.node, offset: (last.node.textContent || '').length };
}

function paintSlice(el: HTMLElement, start: number, end: number, hex: string): void {
  if (end <= start) return;
  const a = findTextPoint(el, start);
  const b = findTextPoint(el, end);
  if (!a || !b) return;
  const r = document.createRange();
  try {
    r.setStart(a.node, a.offset);
    r.setEnd(b.node, b.offset);
  } catch {
    return;
  }
  const span = document.createElement('span');
  span.className = 'om-color';
  span.dataset.color = hex;
  span.style.color = hex;
  try {
    span.appendChild(r.extractContents());
    r.insertNode(span);
  } catch {
    return;
  }
  const indent = Math.max(0, parseInt(el.dataset.indent || '0', 10) || 0);
  el.innerHTML = displayLineHtml(serializeLineEl(el));
  el.dataset.omLine = '1';
  el.dataset.indent = String(indent);
}

/** Paint only the live selection. Collapsed caret does not recolor a line. */
export function applyMultiLineFontColor(hex: string, root: HTMLElement): HTMLElement[] {
  const sel = window.getSelection();
  const all = lineEls(root);
  if (!all.length || !sel || !sel.rangeCount) return [];
  const range = sel.getRangeAt(0);
  if (range.collapsed || !String(range).length) return [];

  const jobs = all
    .filter((el) => {
      try {
        return range.intersectsNode(el);
      } catch {
        return false;
      }
    })
    .map((el) => ({ el, ...lineIntersection(el, range) }))
    .filter((job) => job.end > job.start);

  jobs.forEach((job) => paintSlice(job.el, job.start, job.end, hex));
  return jobs.map((job) => job.el);
}
