import { displayLineHtml, serializeLineEl, stripColorMarkers } from './om-rich-text';

function lineEls(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('[data-om-line]')];
}

function closestLine(node: Node | null): HTMLElement | null {
  if (!node) return null;
  const el = node.nodeType === Node.ELEMENT_NODE ? (node as HTMLElement) : node.parentElement;
  return (el?.closest?.('[data-om-line]') as HTMLElement | null) || null;
}

export function applyMultiLineFontColor(hex: string, root: HTMLElement): HTMLElement[] {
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
    if (one) lines = [one];
  }
  if (!lines.length) return [];

  lines.forEach((el) => {
    const indent = Math.max(0, parseInt(el.dataset.indent || '0', 10) || 0);
    const raw = stripColorMarkers(serializeLineEl(el));
    el.innerHTML = displayLineHtml('{color:' + hex + '}' + raw + '{/color}');
    el.dataset.omLine = '1';
    el.dataset.indent = String(indent);
  });
  return lines;
}
