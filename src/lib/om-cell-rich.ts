import { escHtml, EDITOR_LINK_COLOR, findMarkdownLinks, markerHref, safeLinkHref, SUB_STYLE, SUP_STYLE } from './om-rich-text';

// A table cell keeps its text as typed, its marks included (see toggleFieldScript, toggleFieldStyle). The
// cell editor draws {b}/{u}/{sub}/{sup} as the body editor does (displayLineHtml / serializeRichNode):
// <strong>/<u>/<sub>/<sup> on screen, the same marks read back. A plain `[label](url)` link shows as its
// label (the print draws it the same way) and reads back byte for byte. Nothing else is parsed, so every
// other character stays literal.

const MARK = /\{(\/?)(b|u|sub|sup)\}/g;
const ZWSP = '\u200B';
const TAG: Record<string, string> = { b: 'strong', u: 'u', sub: 'sub', sup: 'sup' };
const SCRIPTS = new Set(['sub', 'sup']);

function openTag(kind: string): string {
  if (kind === 'b') return '<strong class="om-b" style="font-weight:700">';
  if (kind === 'u') return '<u class="om-u" style="text-decoration:underline;text-underline-offset:2px">';
  return `<${kind} class="om-${kind}" style="${kind === 'sub' ? SUB_STYLE : SUP_STYLE}">`;
}

/**
 * Indexes of the marks drawn as tags: well-nested lower-case pairs only (a {sub}/{sup} never inside
 * another one, as the reader expects). Any other mark stays literal text.
 */
function drawnMarks(s: string): Set<number> {
  const drawn = new Set<number>();
  const open: { kind: string; at: number }[] = [];
  for (const m of s.matchAll(MARK)) {
    const at = m.index ?? 0;
    const kind = m[2];
    if (!m[1]) {
      if (SCRIPTS.has(kind) && open.some((o) => SCRIPTS.has(o.kind))) continue;
      if (open.some((o) => o.kind === kind)) continue;
      open.push({ kind, at });
      continue;
    }
    const top = open[open.length - 1];
    if (!top || top.kind !== kind) continue;
    open.pop();
    drawn.add(top.at);
    drawn.add(at);
  }
  return drawn;
}

// A link label drawn as one text run: no marks, entities, brackets or line breaks, so it reads back as typed.
const PLAIN_LABEL = /^[^{}&<>[\]\n]+$/;

/** `[label](url)` for an edited link, or null when the URL is not allowed or the label could not be drawn. */
export function cellLinkText(label: string, url: string): string | null {
  const href = safeLinkHref(url);
  return href && PLAIN_LABEL.test(label) ? `[${label}](${markerHref(href)})` : null;
}

/** One text run as editor HTML: `[label](url)` links with a plain label and a safe URL are drawn as links. */
function runHtml(text: string): string {
  let html = '';
  let last = 0;
  for (const { start, close, end } of findMarkdownLinks(text)) {
    const label = text.slice(start + 1, close);
    const url = text.slice(close + 2, end);
    const href = PLAIN_LABEL.test(label) ? safeLinkHref(url) : null;
    if (!href) continue;
    html += escHtml(text.slice(last, start));
    html +=
      `<a class="om-link" data-om-url="${escHtml(url)}" href="${escHtml(href)}" ` +
      `title="Ctrl+click to open, double-click to edit" ` +
      `style="color:${EDITOR_LINK_COLOR};font-weight:700;text-decoration:underline">${escHtml(label)}</a>`;
    last = end + 1;
  }
  return html + escHtml(text.slice(last));
}

/** Editor HTML for a cell's raw text: only well-nested lower-case {b}/{u}/{sub}/{sup} pairs are drawn. */
export function cellEditorHtml(raw: string): string {
  const s = String(raw ?? '');
  const drawn = drawnMarks(s);
  let html = '';
  let last = 0;
  for (const m of s.matchAll(MARK)) {
    const at = m.index ?? 0;
    if (!drawn.has(at)) continue;
    const kind = m[2];
    const text = s.slice(last, at);
    if (m[1]) {
      // An empty {sub}/{sup} pair (x² on a caret) gets a zero-width space so the caret can sit inside it.
      html += text ? runHtml(text) : SCRIPTS.has(kind) && html.endsWith(openTag(kind)) ? ZWSP : '';
      html += `</${TAG[kind]}>`;
    } else {
      html += runHtml(text) + openTag(kind);
    }
    last = at + m[0].length;
  }
  html += runHtml(s.slice(last));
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
    const url = tag === 'a' ? el.dataset.omUrl : undefined;
    if (url !== undefined) {
      // A link read back as it was drawn; one emptied of its label is gone.
      const label = el.textContent || '';
      if (label) raw += `[${label}](${url})`;
      spans.set(node, { start, inner: label ? start + 1 : start, innerEnd: label ? start + 1 + label.length : start, end: raw.length });
      let at = start + 1;
      el.childNodes.forEach((c) => {
        const to = at + (c.textContent || '').length;
        spans.set(c, { start: at, inner: at, innerEnd: to, end: to });
        at = to;
      });
      return;
    }
    const script = (tag === 'sub' || tag === 'sup') && !inScript ? tag : null;
    const mark = script || (tag === 'strong' || tag === 'b' ? 'b' : tag === 'u' ? 'u' : null);
    if (mark) raw += `{${mark}}`;
    const inner = raw.length;
    const was = inScript;
    if (script) inScript = true;
    [...el.childNodes].forEach((c, i) => visit(c, i === 0));
    inScript = was;
    const innerEnd = raw.length;
    if (mark) raw += `{/${mark}}`;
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
