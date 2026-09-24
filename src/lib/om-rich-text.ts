/**
 * Lightweight rich text for O&M / Written Spec fields.
 */

export const INDENT_UNIT = '  ';
export const INDENT_PX = 22;
export const HANG_PX = 28;

export function escHtml(s: string): string {
  return String(s || '')
    .replace(/&/g, '&')
    .replace(/</g, '<')
    .replace(/>/g, '>')
    .replace(/"/g, '"');
}

function escAttr(s: string): string {
  return escHtml(s).replace(/'/g, '&#39;');
}

export function isSafeHttpUrl(url: string): boolean {
  try {
    const u = new URL(url.trim());
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

export function normalizeHex(input: string): string | null {
  const raw = String(input || '').trim();
  const m = raw.match(/^#?([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/);
  if (m) {
    let h = m[1];
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return '#' + h.toUpperCase();
  }
  const rgb = raw.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (!rgb) return null;
  const n = (v: string) => Math.max(0, Math.min(255, parseInt(v, 10))).toString(16).padStart(2, '0');
  return ('#' + n(rgb[1]) + n(rgb[2]) + n(rgb[3])).toUpperCase();
}

function decodeEntities(s: string): string {
  return s
    .replace(/&/g, '&')
    .replace(/</g, '<')
    .replace(/>/g, '>')
    .replace(/"/g, '"');
}

function linkHtml(href: string, label: string, color: string): string {
  const c = color || '#00468B';
  return (
    `<a class="om-link" href="${escAttr(href)}" target="_blank" rel="noopener noreferrer" ` +
    `style="color:${c} !important;-webkit-text-fill-color:${c} !important;font-weight:700;text-decoration:underline;">${label}</a>`
  );
}

export type FormatRichTextOptions = {
  linkColor?: string;
};

export function keepFieldText(s: string): string {
  return String(s || '')
    .replace(/\r\n|\r/g, '\n')
    .replace(/[ \t\u00a0]+$/gm, '')
    .replace(/\n+$/g, '');
}

/** Marks the writer can insert. Print keeps the glyph; it does not swap it for a hyphen. */
export const BULLET_OPTIONS: readonly { mark: string; label: string }[] = [
  { mark: '\u2022', label: 'Bullet' },
  { mark: '\u25CF', label: 'Filled circle' },
  { mark: '\u25CB', label: 'Open circle' },
  { mark: '\u25AA', label: 'Square' },
  { mark: '-', label: 'Dash' },
];

const LIST_MARK_CHARS = '[\\u2022\\u00B7\\u25E6\\u25CB\\u25CF\\u25AA\\u25A0\\u2013\\u2014-]';
const LIST_MARK_AT_START = new RegExp('^(' + LIST_MARK_CHARS + ')(?:[ \\t\\u00a0]+|$)');

export function listMarkOf(line: string): string | null {
  const m = String(line || '').match(LIST_MARK_AT_START);
  return m ? m[1] : null;
}

export function withListMark(line: string, mark: string): string {
  const rest = String(line || '')
    .replace(new RegExp('^' + LIST_MARK_CHARS + '(?:[ \\t\\u00a0]+)?'), '')
    .replace(/^\s+/, '');
  return rest ? mark + ' ' + rest : mark + ' ';
}

export function indentLevelOf(line: string): number {
  const m = String(line || '').match(/^[ \t\u00a0]*/);
  const pad = (m ? m[0] : '').replace(/\t/g, INDENT_UNIT).replace(/\u00a0/g, ' ');
  return Math.min(8, Math.min(8, Math.floor(pad.length / INDENT_UNIT.length)));
}

const COLOR_BLOCK =
  /\{color:\s*(#[0-9A-Fa-f]{3,8})\s*\}([\s\S]*?)\{\/color\}/gi;
const COLOR_OPEN = /\{color:\s*#[0-9A-Fa-f]{3,8}\s*\}/gi;
const COLOR_CLOSE = /\{\/color\}/gi;

function colorSpan(hex: string, inner: string, forPrint: boolean): string {
  return (
    `<span class="om-color" data-color="${hex}" ` +
    `style="color:${hex} !important;-webkit-text-fill-color:${hex} !important;` +
    `${forPrint ? '-webkit-print-color-adjust:exact;print-color-adjust:exact;' : ''}">` +
    `${forPrint ? `<font color="${hex}">${inner}</font>` : inner}</span>`
  );
}

function applyColorMarkers(s: string, forPrint = false): string {
  s = s.replace(COLOR_BLOCK, (_m, hex: string, inner: string) => {
    const ok = normalizeHex(hex);
    if (!ok) return inner;
    return colorSpan(ok, inner, forPrint);
  });
  s = s.replace(COLOR_OPEN, '');
  s = s.replace(COLOR_CLOSE, '');
  return s;
}

const BOLD_OPEN = '{b}';
const BOLD_CLOSE = '{/b}';
const ITAL_OPEN = '{i}';
const ITAL_CLOSE = '{/i}';

function applyEmphasis(s: string): string {
  s = s.replace(/\{b\}([\s\S]*?)\{\/b\}/gi, '<strong class="om-b" style="font-weight:700">$1</strong>');
  s = s.replace(/\{i\}([\s\S]*?)\{\/i\}/gi, '<em class="om-i" style="font-style:italic">$1</em>');
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong class="om-b" style="font-weight:700">$1</strong>');
  s = s.replace(/(^|[^\*])\*([^*]+)\*(?!\*)/g, '$1<em class="om-i" style="font-style:italic">$2</em>');
  s = s.replace(/(^|[^_])_([^_]+)_/g, '$1<em class="om-i" style="font-style:italic">$2</em>');
  return s;
}

function applyMarkers(s: string, linkColor: string, forPrint = false): string {
  s = applyColorMarkers(s, forPrint);

  s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_m, label: string, url: string) => {
    const href = url.trim();
    const decoded = decodeEntities(href);
    if (!isSafeHttpUrl(decoded)) return _m;
    return linkHtml(decoded, label, linkColor);
  });

  s = s.replace(
    /(?<!href="|href=')(https?:\/\/[^\s<>"']+)/g,
    (url) => {
      const decoded = decodeEntities(url);
      if (!isSafeHttpUrl(decoded)) return url;
      let core = decoded;
      let trail = '';
      while (/[.,);:\]]$/.test(core)) {
        trail = core.slice(-1) + trail;
        core = core.slice(0, -1);
      }
      if (!isSafeHttpUrl(core)) return url;
      return linkHtml(core, escHtml(core), linkColor) + trail;
    }
  );

  s = applyEmphasis(s);
  return applyColorMarkers(s, forPrint);
}

export function displayLineHtml(raw: string, linkColor = '#00468B'): string {
  return applyMarkers(escHtml(raw), linkColor, false);
}

export function stripColorMarkers(s: string): string {
  return String(s || '')
    .replace(COLOR_BLOCK, '$2')
    .replace(COLOR_OPEN, '')
    .replace(COLOR_CLOSE, '');
}

function colorOfEl(el: HTMLElement): string | null {
  return (
    normalizeHex(el.dataset.color || '') ||
    normalizeHex(el.getAttribute('color') || '') ||
    normalizeHex(el.style.color || '') ||
    normalizeHex(el.style.getPropertyValue('color') || '')
  );
}

function withColor(el: HTMLElement, inner: string): string {
  const hex = colorOfEl(el);
  return hex ? `{color:${hex}}${inner}{/color}` : inner;
}

export function serializeRichNode(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent || '';
  if (node.nodeType !== Node.ELEMENT_NODE) return '';
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();
  const inner = [...el.childNodes].map(serializeRichNode).join('');
  if (tag === 'a') {
    const href = el.getAttribute('href') || '';
    if (isSafeHttpUrl(href)) return `[${inner || href}](${href})`;
    return inner;
  }
  if (tag === 'font' || tag === 'span') {
    const hex = colorOfEl(el);
    if (hex) return `{color:${hex}}${stripColorMarkers(inner)}{/color}`;
    if (tag === 'font') return inner;
  }
  if (tag === 'strong' || tag === 'b' || el.classList.contains('om-b')) {
    return withColor(el, `${BOLD_OPEN}${inner}${BOLD_CLOSE}`);
  }
  if (tag === 'em' || tag === 'i' || el.classList.contains('om-i')) {
    return withColor(el, `${ITAL_OPEN}${inner}${ITAL_CLOSE}`);
  }
  if (tag === 'br') return '';
  return withColor(el, inner);
}

export function serializeLineEl(el: HTMLElement): string {
  return [...el.childNodes].map(serializeRichNode).join('').replace(/\n/g, '');
}

const HANG_MARK =
  /^((?:[A-Z]\.|[0-9]+(?:\.[0-9]+)*\.|[0-9]+\)|[\u2022\u00B7\u25E6\u25CB\u25CF\u25AA\u25A0]|[-\u2013\u2014])(?:[ \t\u00a0]+))([\s\S]+)$/;

function splitLead(line: string): { lead: string; rest: string } {
  const m = String(line || '').match(/^([ \t\u00a0]*)([\s\S]*)$/);
  return { lead: m ? m[1] : '', rest: m ? m[2] : line };
}

function renderSpecLine(line: string, linkColor: string): string {
  const { lead, rest } = splitLead(line);
  const level = indentLevelOf(lead);
  const leadPx = level * INDENT_PX;
  const hang = rest.match(HANG_MARK);
  const marked = (chunk: string) => applyMarkers(escHtml(chunk), linkColor, true) || '&nbsp;';
  if (hang) {
    const label = hang[1].replace(/\t/g, ' ');
    const body = hang[2].replace(/^\t+/, '');
    return (
      `<div class="om-indent om-hang" style="margin:0 0 0.35em ${leadPx}px;padding:0 0 0 ${HANG_PX}px;` +
      `text-indent:-${HANG_PX}px;white-space:pre-wrap;tab-size:4;text-align:justify;` +
      `box-decoration-break:clone;-webkit-box-decoration-break:clone;">` +
      `<span class="om-list-label">${marked(label)}</span>${marked(body)}</div>`
    );
  }
  return (
    `<div class="om-indent" style="margin:0 0 0.35em ${leadPx}px;padding:0;` +
    `white-space:pre-wrap;tab-size:4;text-align:justify;` +
    `box-decoration-break:clone;-webkit-box-decoration-break:clone;">${marked(rest)}</div>`
  );
}

export function formatRichText(
  raw: string,
  opts: FormatRichTextOptions = {}
): string {
  const linkColor = opts.linkColor || '#00468B';
  const source = keepFieldText(raw);
  return source
    .replace(/\r\n|\r/g, '\n')
    .split('\n')
    .map((line) => renderSpecLine(line, linkColor))
    .join('');
}

export const OM_RICH_PRINT_CSS = `
.om-indent, .om-hang {
  white-space: pre-wrap !important;
  tab-size: 4 !important;
}
.om-b, strong.om-b { font-weight: 700 !important; }
.om-i, em.om-i { font-style: italic !important; }
.om-color, .om-color font { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
`;

export function indentTextareaLines(
  value: string,
  start: number,
  end: number,
  outdent: boolean,
  unit = INDENT_UNIT
): { next: string; selStart: number; selEnd: number } {
  const lineStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
  const nlAfter = value.indexOf('\n', end);
  const lineEnd = nlAfter === -1 ? value.length : nlAfter;
  const block = value.slice(lineStart, lineEnd);
  const lines = block.split('\n');
  let deltaStart = 0;
  let deltaEnd = 0;

  const nextLines = lines.map((line, i) => {
    if (outdent) {
      let cut = 0;
      if (line.startsWith(unit)) cut = unit.length;
      else if (line.startsWith('\t')) cut = 1;
      else if (line.startsWith(' ') || line.startsWith('\u00a0')) cut = 1;
      if (i === 0) deltaStart -= cut;
      deltaEnd -= cut;
      return line.slice(cut);
    }
    if (i === 0) deltaStart += unit.length;
    deltaEnd += unit.length;
    return unit + line;
  });

  const nextBlock = nextLines.join('\n');
  const next = value.slice(0, lineStart) + nextBlock + value.slice(lineEnd);
  return {
    next,
    selStart: Math.max(lineStart, start + deltaStart),
    selEnd: Math.max(lineStart, end + deltaEnd),
  };
}

export function insertMarkdownLink(
  value: string,
  start: number,
  end: number,
  url: string,
  labelFallback = 'link'
): { next: string; selStart: number; selEnd: number } {
  const selected = value.slice(start, end);
  const label = selected.trim() || labelFallback;
  const href = url.trim();
  const insertion = `[${label}](${href})`;
  const next = value.slice(0, start) + insertion + value.slice(end);
  return {
    next,
    selStart: start,
    selEnd: start + insertion.length,
  };
}

export function wrapTextareaSelection(
  el: HTMLTextAreaElement,
  open: string,
  close: string
): string {
  const start = el.selectionStart ?? 0;
  const end = el.selectionEnd ?? 0;
  const value = el.value;
  const selected = value.slice(start, end);

  if (
    selected.startsWith(open) &&
    selected.endsWith(close) &&
    selected.length >= open.length + close.length
  ) {
    const inner = selected.slice(open.length, selected.length - close.length);
    return value.slice(0, start) + inner + value.slice(end);
  }

  const insertion = open + selected + close;
  return value.slice(0, start) + insertion + value.slice(end);
}

export function selectionOffsetsAfterWrap(
  start: number,
  end: number,
  open: string,
  close: string,
  hadSelection: boolean
): { start: number; end: number } {
  if (!hadSelection) {
    return { start: start + open.length, end: start + open.length };
  }
  return { start, end: end + open.length + close.length };
}
