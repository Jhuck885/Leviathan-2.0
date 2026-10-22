import { applyRichStyle, displayLineHtml, serializeLineEl, type RichScript } from './om-rich-text';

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

function restyle(el: HTMLElement, raw: string): void {
  const indent = Math.max(0, parseInt(el.dataset.indent || '0', 10) || 0);
  el.innerHTML = displayLineHtml(raw);
  el.dataset.omLine = '1';
  el.dataset.indent = String(indent);
  el.style.paddingLeft = `${8 + indent * 22}px`;
  el.style.color = '';
  el.style.removeProperty('-webkit-text-fill-color');
}

function slicesFromLive(root: HTMLElement): Slice[] {
  const sel = window.getSelection();
  const all = lineEls(root);
  if (!sel || !sel.rangeCount || !all.length) return [];
  const range = sel.getRangeAt(0);
  if (range.collapsed || !String(range).length) return [];
  const node = range.commonAncestorContainer;
  const host = node.nodeType === Node.ELEMENT_NODE ? node : node.parentNode;
  if (!host || !root.contains(host)) return [];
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

function jobsFor(root: HTMLElement, saved?: ColorSavedSel | null): Slice[] {
  const live = slicesFromLive(root);
  const remembered = saved ? slicesFromSaved(root, saved) : [];
  if (!remembered.length) return live;
  if (!live.length) return remembered;
  const width = (jobs: Slice[]) => jobs.reduce((n, job) => n + (job.end - job.start), 0);
  return width(remembered) >= width(live) ? remembered : live;
}

function paintJobs(jobs: Slice[], next: (raw: string, start: number, end: number) => string): HTMLElement[] {
  jobs.forEach((job) => {
    restyle(job.el, next(serializeLineEl(job.el), job.start, job.end));
  });
  return jobs.map((job) => job.el);
}

export function applyMultiLineFontColor(
  hex: string,
  root: HTMLElement,
  saved?: ColorSavedSel | null
): HTMLElement[] {
  const remembered = saved ? slicesFromSaved(root, saved) : [];
  const jobs = remembered.length ? remembered : slicesFromLive(root);
  return paintJobs(jobs, (raw, start, end) => applyRichStyle(raw, start, end, 'color', hex));
}

export function applyMultiLineBold(
  root: HTMLElement,
  saved?: ColorSavedSel | null
): HTMLElement[] {
  return paintJobs(jobsFor(root, saved), (raw, start, end) => applyRichStyle(raw, start, end, 'b'));
}

export function applyMultiLineItalic(
  root: HTMLElement,
  saved?: ColorSavedSel | null
): HTMLElement[] {
  return paintJobs(jobsFor(root, saved), (raw, start, end) => applyRichStyle(raw, start, end, 'i'));
}

export function applyMultiLineFontSize(
  root: HTMLElement,
  dir: 1 | -1,
  saved?: ColorSavedSel | null,
  base?: number
): HTMLElement[] {
  return paintJobs(jobsFor(root, saved), (raw, start, end) =>
    applyRichStyle(raw, start, end, 'size', dir > 0 ? '+' : '-', base)
  );
}
export function applyMultiLineUnderline(
  root: HTMLElement,
  saved?: ColorSavedSel | null
): HTMLElement[] {
  return paintJobs(jobsFor(root, saved), (raw, start, end) => applyRichStyle(raw, start, end, 'u'));
}

/** Subscript or superscript on the selection; again turns it off, the other one switches it. */
export function applyMultiLineScript(
  root: HTMLElement,
  kind: RichScript,
  saved?: ColorSavedSel | null
): HTMLElement[] {
  return paintJobs(jobsFor(root, saved), (raw, start, end) => applyRichStyle(raw, start, end, kind));
}
