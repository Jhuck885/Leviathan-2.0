import { escHtml, SUB_STYLE, SUP_STYLE } from './om-rich-text';

// A table cell keeps its text as typed, {sub}/{sup} marks included (see toggleFieldScript). The cell
// editor draws those marks as the body editor does (displayLineHtml / serializeRichNode): <sub>/<sup>
// on screen, the same marks read back. Nothing else is parsed, so every other character stays literal.

const PAIR = /\{(sub|sup)\}([\s\S]*?)\{\/\1\}/g;
const ZWSP = '\u200B';

/** Editor HTML for a cell's raw text: only well-formed lower-case {sub}/{sup} pairs are drawn. */
export function cellEditorHtml(raw: string): string {
  const s = String(raw ?? '');
  let html = '';
  let last = 0;
  for (const m of s.matchAll(PAIR)) {
    html += escHtml(s.slice(last, m.index));
    const tag = m[1];
    // An empty pair (x² on a caret) gets a zero-width space so the caret can sit inside it.
    const inner = m[2] ? escHtml(m[2]) : ZWSP;
    html += `<${tag} class="om-${tag}" style="${tag === 'sub' ? SUB_STYLE : SUP_STYLE}">${inner}</${tag}>`;
    last = (m.index ?? 0) + m[0].length;
  }
  html += escHtml(s.slice(last));
  // A last empty line needs a break to show (pre-wrap); it reads back as nothing.
  if (s.endsWith('\n') || !s) html += '<br data-om-tail="1">';
  return html;
}

type Span = { start: number; inner: number; innerEnd: number; end: number };

/** Raw text of a cell editor, with each node's raw span (for caret mapping). */
export function readCellEditor(root: HTMLElement): { raw: string; spans: Map<Node, Span> } {
  const spans = new Map<Node, Span>();
  let raw = '';
  let inScript = false;
  const visit = (node: Node, first: boolean) => {
    const start = raw.length;
    if (node.nodeType === 3) {
      const t = node.textContent || '';
      raw += inScript ? t.split(ZWSP).join('') : t;
      spans.set(node, { start, inner: start, innerEnd: raw.length, end: raw.length });
      return;
    }
    if (node.nodeType !== 1) return;
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    if (tag === 'br') {
      if (!el.dataset.omTail) raw += '\n';
      spans.set(node, { start, inner: raw.length, innerEnd: raw.length, end: raw.length });
      return;
    }
    // Lines the browser wraps in a div (Enter in some editors) read back as new lines.
    if ((tag === 'div' || tag === 'p') && !first) raw += '\n';
    const script = (tag === 'sub' || tag === 'sup') && !inScript ? tag : null;
    if (script) raw += `{${script}}`;
    const inner = raw.length;
    const was = inScript;
    if (script) inScript = true;
    [...el.childNodes].forEach((c, i) => visit(c, i === 0));
    inScript = was;
    const innerEnd = raw.length;
    if (script) raw += `{/${script}}`;
    spans.set(node, { start, inner, innerEnd, end: raw.length });
  };
  [...root.childNodes].forEach((c, i) => visit(c, i === 0));
  return { raw, spans };
}

/** Raw offset of a DOM position (node, offset) inside a cell editor. */
export function rawOffsetAt(root: HTMLElement, node: Node, offset: number): number {
  const { raw, spans } = readCellEditor(root);
  if (node === root) {
    const kids = [...root.childNodes];
    return offset < kids.length ? spans.get(kids[offset])?.start ?? raw.length : raw.length;
  }
  const span = spans.get(node);
  if (!span) return raw.length;
  if (node.nodeType === 3) {
    const t = (node.textContent || '').slice(0, offset);
    const zw = node.parentElement?.closest('sub,sup') ? t.split(ZWSP).length - 1 : 0;
    return span.start + t.length - zw;
  }
  const kids = [...node.childNodes];
  return offset < kids.length ? spans.get(kids[offset])?.start ?? span.innerEnd : span.innerEnd;
}

/** DOM position for a raw offset: inside the text holding it (a caret in an empty pair goes inside it). */
export function domPosAt(root: HTMLElement, at: number): { node: Node; offset: number } {
  const { spans } = readCellEditor(root);
  const walker = root.ownerDocument.createTreeWalker(root, 4);
  let after: Text | null = null;
  for (let t = walker.nextNode() as Text | null; t; t = walker.nextNode() as Text | null) {
    const span = spans.get(t);
    if (!span) continue;
    if (at >= span.start && at <= span.end) {
      // Map back through any zero-width space (only in an empty pair).
      const text = t.textContent || '';
      let k = 0;
      let n = span.start;
      while (k < text.length && n < at) {
        if (text[k] !== ZWSP) n += 1;
        k += 1;
      }
      if (text === ZWSP) k = 1;
      return { node: t, offset: k };
    }
    if (!after && span.start > at) after = t;
  }
  if (after) return { node: after, offset: 0 };
  return { node: root, offset: root.childNodes.length - (root.lastChild && (root.lastChild as HTMLElement).dataset?.omTail ? 1 : 0) };
}

/** A cell field the table's x₂ / x² and Symbol act on: a plain text field or a rich cell editor. */
export type CellField = {
  el: HTMLElement;
  value: string;
  selectionStart: number;
  selectionEnd: number;
  /** Writes new text the way typing does (the field's own change handler saves it) and selects [start, end). */
  write: (text: string, start: number, end: number) => void;
};

export type RichCellHandle = {
  value: () => string;
  selection: () => { start: number; end: number };
  write: (text: string, start: number, end: number) => void;
};

/** The rich cell editor's handle, kept on its element. */
export const RICH_CELL_KEY = '__omRichCell';

export function richCellHandle(target: EventTarget | null): RichCellHandle | null {
  const el = target as (HTMLElement & { [RICH_CELL_KEY]?: RichCellHandle }) | null;
  return (el && el[RICH_CELL_KEY]) || null;
}
