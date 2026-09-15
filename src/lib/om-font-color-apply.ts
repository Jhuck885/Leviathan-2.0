import { displayLineHtml, serializeLineEl } from './om-rich-text';

export type ColorSavedSel = {
  startIndex: number;
  endIndex: number;
  start: number;
  end: number;
};

function lineEls(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('[data-om-line]')];
}

function restyle(el: HTMLElement): void {
  const indent = Math.max(0, parseInt(el.dataset.indent || '0', 10) || 0);
  el.innerHTML = displayLineHtml(serializeLineEl(el));
  el.dataset.omLine = '1';
  el.dataset.indent = String(indent);
  el.style.paddingLeft = `${8 + indent * 22}px`;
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
  let vis = 0;
  let out = '';
  let i = 0;
  let open = false;
  while (i < serialized.length) {
    const skip = markerLen(serialized, i);
    if (skip) {
      const raw = serialized.slice(i, i + skip);
      const isColor = raw.startsWith('{color:') || raw === '{/color}';
      if (open && isColor) {
        i += skip;
        continue;
      }
      out += raw;
      i += skip;
      continue;
    }
    if (vis === start && !open) {
      out += `{color:${hex}}`;
      open = true;
    }
    out += serialized[i];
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

function jobsFromSaved(
  root: HTMLElement,
  saved: ColorSavedSel
): { el: HTMLElement; start: number; end: number }[] {
  const all = lineEls(root);
  const a = Math.max(0, Math.min(saved.startIndex, saved.endIndex));
  const b = Math.min(all.length - 1, Math.max(saved.startIndex, saved.endIndex));
  if (!all.length || a > b) return [];
  const out: { el: HTMLElement; start: number; end: number }[] = [];
  for (let i = a; i <= b; i++) {
    const el = all[i];
    const len = (el.textContent || '').length;
    const start = i === saved.startIndex ? saved.start : 0;
    const end = i === saved.endIndex ? saved.end : len;
    if (end > start) out.push({ el, start, end });
  }
  return out;
}

function liveInRoot(root: HTMLElement): boolean {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount) return false;
  const range = sel.getRangeAt(0);
  if (range.collapsed || !String(range).length) return false;
  const node = range.commonAncestorContainer;
  return root.contains(node.nodeType === Node.ELEMENT_NODE ? node : node.parentNode);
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
      /* fall through to saved */
    }
    lineEls(root).forEach(restyle);
    return lineEls(root);
  }
  const jobs = saved ? jobsFromSaved(root, saved) : [];
  jobs.forEach((job) => {
    job.el.innerHTML = displayLineHtml(colorVisibleRange(serializeLineEl(job.el), job.start, job.end, hex));
    restyle(job.el);
  });
  return jobs.map((job) => job.el);
}
