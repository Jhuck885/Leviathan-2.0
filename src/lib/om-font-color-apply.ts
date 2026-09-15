import { displayLineHtml, serializeLineEl, stripColorMarkers } from './om-rich-text';

export type ColorSavedSel = {
  startIndex: number;
  endIndex: number;
  start: number;
  end: number;
};

type Slice = { el: HTMLElement; start: number; end: number };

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
  if (!len) return { start: 0, end: 0 };
  const box = document.createRange();
  box.selectNodeContents(el);
  const r = range.cloneRange();
  try {
    if (r.compareBoundaryPoints(Range.START_TO_START, box) < 0) {
      r.setStart(box.startContainer, box.startOffset);
    }
    if (r.compareBoundaryPoints(Range.END_TO_END, box) > 0) {
      r.setEnd(box.endContainer, box.endOffset);
    }
  } catch {
    return { start: 0, end: 0 };
  }
  let start = offsetFromLineStart(el, r.startContainer, r.startOffset);
  let end = offsetFromLineStart(el, r.endContainer, r.endOffset);
  if (start < 0) start = 0;
  if (end < 0) end = len;
  if (start > end) {
    const tmp = start;
    start = end;
    end = tmp;
  }
  return { start: Math.max(0, start), end: Math.min(len, end) };
}

function markerLen(s: string, i: number): number {
  const rest = s.slice(i);
  const colorOpen = rest.match(/^\{color:\s*#[0-9A-Fa-f]{3,8}\s*\}/);
  if (colorOpen) return colorOpen[0].length;
  if (rest.startsWith('{/color}')) return 8;
  if (rest.startsWith('{/b}') || rest.startsWith('{/i}')) return 4;
  if (rest.startsWith('{b}') || rest.startsWith('{i}')) return 3;
  return 0;
}

export function colorVisibleRange(serialized: string, start: number, end: number, hex: string): string {
  if (end <= start) return serialized;
  const src = stripColorMarkers(serialized);
  let vis = 0;
  let out = '';
  let i = 0;
  let open = false;
  while (i < src.length) {
    const skip = markerLen(src, i);
    if (skip) {
      out += src.slice(i, i + skip);
      i += skip;
      continue;
    }
    if (vis === start && !open) {
      out += `{color:${hex}}`;
      open = true;
    }
    out += src[i];
    vis += 1;
    i += 1;
    if (vis === end && open) {
      out += '{/color}';
      open = false;
    }
  }
  if (open) out += '{/color}';
  return out;
}

function restyle(el: HTMLElement, raw: string): void {
  const indent = Math.max(0, parseInt(el.dataset.indent || '0', 10) || 0);
  el.innerHTML = displayLineHtml(raw);
  el.dataset.omLine = '1';
  el.dataset.indent = String(indent);
  el.style.paddingLeft = `${8 + indent * 22}px`;
  el.style.color = '';
  el.style.removeProperty('-webkit-text-fill-color');
}

function liveInRoot(root: HTMLElement): boolean {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount) return false;
  const range = sel.getRangeAt(0);
  if (range.collapsed || !String(range).length) return false;
  const node = range.commonAncestorContainer;
  const host = node.nodeType === Node.ELEMENT_NODE ? node : node.parentNode;
  return !!host && root.contains(host);
}

function slicesFromLive(root: HTMLElement): Slice[] {
  const sel = window.getSelection();
  const all = lineEls(root);
  if (!sel || !sel.rangeCount || !all.length) return [];
  const range = sel.getRangeAt(0);
  if (range.collapsed || !String(range).length) return [];
  return all
    .filter((el) => {
      try {
        return range.intersectsNode(el);
      } catch {
        return false;
      }
    })
    .map((el) => ({ el, ...lineIntersection(el, range) }))
    .filter((job) => job.end > job.start);
}

function slicesFromSaved(root: HTMLElement, saved: ColorSavedSel): Slice[] {
  const all = lineEls(root);
  const a = Math.max(0, Math.min(saved.startIndex, saved.endIndex));
  const b = Math.min(all.length - 1, Math.max(saved.startIndex, saved.endIndex));
  if (!all.length || a > b) return [];
  const out: Slice[] = [];
  for (let i = a; i <= b; i++) {
    const el = all[i];
    const len = (el.textContent || '').length;
    const start = i === saved.startIndex ? saved.start : 0;
    const end = i === saved.endIndex ? saved.end : len;
    if (end > start) out.push({ el, start, end });
  }
  return out;
}

function paintSlices(hex: string, jobs: Slice[]): HTMLElement[] {
  jobs.forEach((job) => {
    restyle(job.el, colorVisibleRange(serializeLineEl(job.el), job.start, job.end, hex));
  });
  return jobs.map((job) => job.el);
}

export function applyMultiLineFontColor(
  hex: string,
  root: HTMLElement,
  saved?: ColorSavedSel | null
): HTMLElement[] {
  if (liveInRoot(root)) {
    try {
      document.execCommand('styleWithCSS', false, 'true');
      document.execCommand('foreColor', false, hex);
    } catch {
      return paintSlices(hex, slicesFromLive(root));
    }
    lineEls(root).forEach((el) => restyle(el, serializeLineEl(el)));
    return slicesFromLive(root).map((job) => job.el);
  }
  const jobs = saved ? slicesFromSaved(root, saved) : [];
  return paintSlices(hex, jobs);
}
