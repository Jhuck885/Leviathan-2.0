import { displayLineHtml, serializeLineEl, stripColorMarkers } from './om-rich-text';

export type ColorSavedSel = {
  startIndex: number;
  endIndex: number;
  start: number;
  end: number;
};

function lineEls(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('[data-om-line]')];
}

function closestLine(node: Node | null): HTMLElement | null {
  if (!node) return null;
  const el = node.nodeType === Node.ELEMENT_NODE ? (node as HTMLElement) : node.parentElement;
  return (el?.closest?.('[data-om-line]') as HTMLElement | null) || null;
}

function paintLine(el: HTMLElement, hex: string): void {
  const indent = Math.max(0, parseInt(el.dataset.indent || '0', 10) || 0);
  const raw = stripColorMarkers(serializeLineEl(el));
  el.innerHTML = displayLineHtml('{color:' + hex + '}' + raw + '{/color}');
  el.dataset.omLine = '1';
  el.dataset.indent = String(indent);
  el.style.paddingLeft = `${8 + indent * 22}px`;
}

/** Proven Sept 14 path: color every line the selection hits. Never no-op if a line is focused. */
export function applyMultiLineFontColor(
  hex: string,
  root: HTMLElement,
  _saved?: ColorSavedSel | null
): HTMLElement[] {
  const sel = window.getSelection();
  const all = lineEls(root);
  if (!all.length) return [];

  let lines: HTMLElement[] = [];
  if (sel && sel.rangeCount) {
    const range = sel.getRangeAt(0);
    if (!range.collapsed && String(range).length) {
      lines = all.filter((el) => {
        try {
          return range.intersectsNode(el);
        } catch {
          return false;
        }
      });
    }
  }
  if (!lines.length) {
    const one = closestLine(sel?.anchorNode || null);
    if (one && root.contains(one)) lines = [one];
  }
  if (!lines.length && _saved) {
    const a = Math.max(0, Math.min(_saved.startIndex, _saved.endIndex));
    const b = Math.min(all.length - 1, Math.max(_saved.startIndex, _saved.endIndex));
    for (let i = a; i <= b; i++) {
      if (all[i]) lines.push(all[i]);
    }
  }
  if (!lines.length) return [];

  lines.forEach((el) => paintLine(el, hex));
  return lines;
}
