

export const INDENT_UNIT = '  ';
export const INDENT_PX = 22;
export const HANG_PX = 28;

export function escHtml(s: string): string {
  return String(s || '')
    .replace(/&/g, '\u0026amp;')
    .replace(/</g, '\u0026lt;')
    .replace(/>/g, '\u0026gt;')
    .replace(/"/g, '\u0026quot;');
}

function escAttr(s: string): string {
  return escHtml(s).replace(/'/g, '\u0026#39;');
}

const LINK_SCHEMES = new Set(['http:', 'https:', 'mailto:', 'tel:']);
export const MAX_LINK_LENGTH = 2048;
const MAILTO_PARAMS = new Set(['subject', 'body', 'cc', 'bcc']);

function keepMailtoParams(href: string): string {
  const hash = href.indexOf('#');
  const raw = hash === -1 ? href : href.slice(0, hash);
  const q = raw.indexOf('?');
  if (q === -1) return raw;
  const query = raw.slice(q + 1);
  const kept = query.split('&').filter((pair) => {
    const key = pair.split('=')[0];
    let name = key;
    try {
      name = decodeURIComponent(key);
    } catch {
      return false;
    }
    return MAILTO_PARAMS.has(name.toLowerCase());
  });
  return raw.slice(0, q) + (kept.length ? '?' + kept.join('&') : '');
}

function hasControlChar(s: string): boolean {
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i);
    if (c < 0x20 || c === 0x7f) return true;
  }
  return false;
}

export function safeLinkHref(url: string): string | null {
  const input = String(url ?? '');
  if (input.length > MAX_LINK_LENGTH) return null;
  const raw = input.trim();
  if (!raw || hasControlChar(raw)) return null;
  const scheme = raw.match(/^([a-z][a-z0-9+.-]*):/i);
  if (!scheme) return null;
  const protocol = scheme[1].toLowerCase() + ':';
  if (!LINK_SCHEMES.has(protocol)) return null;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }
  if (parsed.protocol !== protocol) return null;
  const rest = raw.slice(scheme[0].length);
  if (protocol === 'http:' || protocol === 'https:') {
    if (!/^\/\//.test(rest) || !parsed.hostname) return null;
    if (parsed.username || parsed.password || rest.slice(2).split(/[/?#\\]/)[0].includes('@')) return null;
  } else if (protocol === 'mailto:') {
    if (!/^[^\s@?]+@[^\s@?]+/.test(rest)) return null;
    const kept = keepMailtoParams(raw);
    return /^mailto:[^\s@?]+@[^\s@?]+/i.test(kept) ? kept : null;
  } else {
    let number = rest;
    try {
      number = decodeURIComponent(rest);
    } catch {
      return null;
    }
    if (!/^\+?[0-9().\- ]+$/.test(number) || !/[0-9]/.test(number)) return null;
  }
  return raw;
}

export function isSafeLinkUrl(url: string): boolean {
  return safeLinkHref(url) !== null;
}

export function markerHref(href: string): string {
  return href.replace(/\(/g, '%28').replace(/\)/g, '%29').replace(/\{/g, '%7B').replace(/\}/g, '%7D');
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
    .replace(/\u0026lt;/g, '<')
    .replace(/\u0026gt;/g, '>')
    .replace(/\u0026quot;/g, '"')
    .replace(/\u0026#39;/g, "'")
    .replace(/\u0026amp;/g, '\u0026');
}

function linkOpenTag(href: string, color: string): string {
  const c = color || '#00468B';
  return (
    `<a class="om-link" href="${escAttr(href)}" target="_blank" rel="noopener noreferrer" ` +
    `style="color:${c} !important;-webkit-text-fill-color:${c} !important;font-weight:700;text-decoration:underline;">`
  );
}

// Leading markup a label can start with in the HTML being built: tags (colour and size spans)
// and {b}/{i}/{u}-style markers.
const LABEL_LEAD = /^((?:<[^>]*>|\{\/?[a-z]+(?::[^{}]*)?\})*)/i;

/**
 * The visible text of a link without a leading URL scheme: `mailto:a@b.co` shows as `a@b.co`
 * (and without a `?subject=` part), `tel:+1 555 0100` as `+1 555 0100`, and `https://site.com/a`
 * as `site.com/a`. Only the four link schemes are removed, and only at the start of the text:
 * `mailto:`/`tel:` must be followed by the address (so typed "Tel: 555" stays), and http(s) by a
 * host. Any other text is returned as it is.
 * The href is not changed. Used for every link label the renderers draw (builder, preview, print,
 * text PDF) and for labels the link dialog writes.
 */
export function linkDisplayText(text: string): string {
  const lead = (text.match(LABEL_LEAD) || ['', ''])[1];
  const rest = text.slice(lead.length);
  const web = rest.match(/^https?:\/\/(?=[^\s/?#])/i);
  if (web) return lead + rest.slice(web[0].length);
  const mail = rest.match(/^mailto:(?=[^\s])/i);
  if (mail) {
    const shown = rest.slice(mail[0].length);
    const q = shown.match(/^([^\s@?]+@[^\s?]+)\?\S*$/);
    return lead + (q ? q[1] : shown);
  }
  const tel = rest.match(/^tel:(?=[^\s])/i);
  if (tel) return lead + rest.slice(tel[0].length);
  return text;
}

function literalLinkText(s: string): string {
  return s
    .replace(/\u0026amp;#(38|93|123|125);/g, '\u0026#$1;')
    .replace(/_/g, '\u0026#95;')
    .replace(/\*/g, '\u0026#42;');
}

// Link text is stored with `]`, `{`, `}` (and the `&` of `&#` or `&amp;#`) as character
// references, so a label such as "Spec [rev B]", "{b}" or "&amp;#93;" typed as text stays one
// link with that exact text. A `[` inside a label cannot end it, so it stays as typed and
// existing stored text keeps its form. `after` is the label text that follows `s` (in the
// next text node), so an `&` at the end of `s` is escaped the same way as one in the middle.
export function escapeLinkText(s: string, braces = true, after = ''): string {
  const out = s
    .replace(/&/g, (amp, at: number) => (/^&(?:amp;)?#/.test(s.slice(at, at + 6) + after.slice(0, 5)) ? '\u0026#38;' : amp))
    .replace(/\]/g, '\u0026#93;');
  return braces ? out.replace(/\{/g, '\u0026#123;').replace(/\}/g, '\u0026#125;') : out;
}

// Inside a parsed label, each character reference from escapeLinkText is held as one
// character, so it counts as one visible character and no marker can land inside it.
// `&amp;#93;` (the form inside escaped HTML) is held apart from `&#93;` so the label is
// written back in the form it was read. The held characters are unpaired low surrogates,
// which stored or typed text cannot contain (an unpaired surrogate read from a label is
// replaced with U+FFFD), so every real character in a label is kept as it is.
// A label stored before this with a typed `&amp;#93;` still reads as one held `]` here while
// the page shows the typed text; the next editor save writes it as `&#38;amp;#93;`.
const LABEL_REF = /^&(amp;)?#(38|93|123|125);/;
const LABEL_RAW_BASE = 0xdc00;
const LABEL_AMP_BASE = 0xdd00;
const HELD_LABEL_CHAR = /[\udc00-\uddff]/gu;
const STORED_LABEL_CHAR = /[\udc00-\uddff\]{}&]/gu;
const LABEL_REF_AHEAD = /^&(?:amp;)?#(?:38|93|123|125);/;

function heldLabelChar(code: number, amp: boolean): string {
  return String.fromCharCode((amp ? LABEL_AMP_BASE : LABEL_RAW_BASE) + code);
}

// One UTF-16 unit of label text at `p`, with an unpaired surrogate replaced so it cannot
// pair with a held character.
function labelUnitAt(s: string, p: number): string {
  const c = s.charCodeAt(p);
  if (c >= 0xd800 && c <= 0xdbff) {
    const d = s.charCodeAt(p + 1);
    return d >= 0xdc00 && d <= 0xdfff ? s[p] : '\ufffd';
  }
  if (c >= 0xdc00 && c <= 0xdfff) {
    const b = s.charCodeAt(p - 1);
    return p > 0 && b >= 0xd800 && b <= 0xdbff ? s[p] : '\ufffd';
  }
  return s[p];
}

function visibleLabelText(text: string): string {
  return text.replace(HELD_LABEL_CHAR, (c) => String.fromCharCode((c.charCodeAt(0) - LABEL_RAW_BASE) % 0x100));
}

// Label text as stored: held references go back to their form; a `]`, `{` or `}` that is
// plain text in the label is written as a reference so it cannot end the label or turn
// into a marker, and a plain `&` that would read back as a reference (with the label text
// `after` it) is written as `&#38;`. In escaped HTML (`escaped`) a typed `&` is already
// `&amp;`, so a plain `&` there is left as it is.
function storedLabelText(text: string, after = '', escaped = false): string {
  return text.replace(STORED_LABEL_CHAR, (c, at: number) => {
    if (c === '&') return !escaped && LABEL_REF_AHEAD.test(text.slice(at, at + 15) + after.slice(0, 14)) ? '&#38;' : c;
    const code = c.charCodeAt(0);
    if (code < LABEL_RAW_BASE) return '&#' + code + ';';
    const amp = code >= LABEL_AMP_BASE;
    return (amp ? '&amp;' : '&') + '#' + ((code - LABEL_RAW_BASE) % 0x100) + ';';
  });
}

export const XREF_TOKEN = /\{xref:([A-Za-z0-9_.:-]{1,64})\}/g;

export function isXrefId(id: string): boolean {
  return /^[A-Za-z0-9_.:-]{1,64}$/.test(String(id || ''));
}

export function xrefToken(id: string): string {
  return isXrefId(id) ? `{xref:${id}}` : '';
}

/** Returns the HTML for one {xref:id} token. */
export type XrefRender = (id: string) => string;

function xrefChipHtml(id: string): string {
  return (
    `<span class="om-xref-chip" data-xref="${id}" data-label="Cross-reference" contenteditable="false">` +
    `<span class="om-xref-raw">{xref:${id}}</span></span>`
  );
}

const LINK_TOKEN = /\uE000(\d+)\uE001/g;
const LINKED_SPAN = /(\uE000\d+\uE001[\s\S]*?<\/a>)/;

export type FormatRichTextOptions = {
  linkColor?: string;

  xref?: XrefRender;
  
  align?: 'left' | 'center' | 'right' | 'justify';
  
  fallbackAlign?: 'left' | 'center' | 'right' | 'justify';

  /** When true (body text + table cells), keep consecutive empty lines in print:
   *  first blank = existing 4px om-blank; each additional = 1.2em om-blank-line.
   *  Default false collapses a blank run to one 4px spacer (safety callouts stay here). */
  keepBlankRuns?: boolean;
};

export function keepFieldText(s: string): string {
  // Trailing newlines still strip so print freeze stays byte-identical for
  // ordinary fields. Consecutive empty lines BETWEEN text survive via formatRichText.
  return String(s || '')
    .replace(/\r\n|\r/g, '\n')
    .replace(/[ \t\u00a0]+$/gm, '')
    .replace(/\n+$/g, '');
}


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

const FONT_STEPS = [12, 14, 16, 18, 22, 28];

/**
 * The next size step. With `base` (the text's own size, e.g. a 14px title) the steps start from it: up or down
 * one step, never past the ends, and back to the base it is stored as no size.
 */
export function nextFontSize(current: number | null, dir: 1 | -1, base?: number): number | null {
  if (base) {
    const at = current ?? base;
    const step = dir > 0 ? FONT_STEPS.find((n) => n > at) : [...FONT_STEPS].reverse().find((n) => n < at);
    const next = step ?? at;
    return next === base ? null : next;
  }
  const now = current && current > 11 ? current : 0;
  if (dir > 0) return FONT_STEPS.find((n) => n > now) ?? FONT_STEPS[FONT_STEPS.length - 1];
  if (!now) return null;
  return [...FONT_STEPS].reverse().find((n) => n < now) ?? null;
}

function clampFontSize(raw: string): number | null {
  const n = parseInt(String(raw || ''), 10);
  if (!Number.isFinite(n) || n < 12 || n > 36) return null;
  return n;
}

function applySizeMarkers(s: string): string {
  const block = /\{size:\s*(\d{1,2})\s*\}([\s\S]*?)\{\/size\}/i;
  for (let guard = 0; guard < 12 && block.test(s); guard += 1) {
    s = s.replace(block, (_m, n: string, inner: string) => {
      const px = clampFontSize(n);
      if (!px) return inner;
      return `<span class="om-size" data-size="${px}" style="font-size:${px}px !important;line-height:1.25;">${inner}</span>`;
    });
  }
  return s.replace(/\{size:\s*\d{1,2}\s*\}|\{\/size\}/gi, '');
}

const BOLD_OPEN = '{b}';
const BOLD_CLOSE = '{/b}';
const BOLD_WRAP = /^\{b\}([\s\S]*)\{\/b\}$/;


// Underline written outside bold ("{u}{b}x{/b}{/u}", typed or from older content) reads as the canonical
// "{b}{u}x{/u}{/b}", so the cell editor sees both and either toggles alone. Only a whole-text pair with no
// other {b} inside is reordered; anything else (and all text without that prefix) is left as it is.
const UNDER_BOLD_WRAP = /^\{u\}\{b\}((?:(?!\{\/?b\})[\s\S])*)\{\/b\}\{\/u\}$/;

function canonicalBoldUnderline(raw: string): string {
  const text = String(raw || '');
  const match = text.trim().match(UNDER_BOLD_WRAP);
  return match ? `${BOLD_OPEN}{u}${match[1]}{/u}${BOLD_CLOSE}` : text;
}

export function isWrappedBold(raw: string): boolean {
  return BOLD_WRAP.test(canonicalBoldUnderline(raw).trim());
}

export function unwrapBold(raw: string): string {
  const text = canonicalBoldUnderline(raw);
  const match = text.trim().match(BOLD_WRAP);
  return match ? match[1] : text;
}

export function toggleWrappedBold(raw: string): string {
  const text = canonicalBoldUnderline(raw);
  if (isWrappedBold(text)) return unwrapBold(text);
  return `${BOLD_OPEN}${text}${BOLD_CLOSE}`;
}

export function wrapBoldIf(raw: string, on: boolean): string {
  const plain = unwrapBold(raw);
  return on ? `${BOLD_OPEN}${plain}${BOLD_CLOSE}` : plain;
}

// A table cell's own Underline option, next to its Bold option: the cell text wrapped in {u}…{/u},
// inside the {b}…{/b} wrap when the cell is bold too ("{b}{u}text{/u}{/b}"), so either toggles alone.
const UNDERLINE_OPEN = '{u}';
const UNDERLINE_CLOSE = '{/u}';
const UNDERLINE_WRAP = /^\{u\}([\s\S]*)\{\/u\}$/;

// For the underline helpers only: the text is bold as a whole when its opening {b} closes at its final {/b}.
// "{b}a{/b}x{b}c{/b}" is two bold pieces, not one wrap. (isWrappedBold keeps main's broader reading.)
function boldWrapsWhole(raw: string): boolean {
  const text = canonicalBoldUnderline(raw).trim();
  if (!BOLD_WRAP.test(text)) return false;
  const marks = /\{(\/?)b\}/g;
  let depth = 0;
  for (let m = marks.exec(text); m; m = marks.exec(text)) {
    depth += m[1] ? -1 : 1;
    if (depth === 0) return m.index + m[0].length === text.length;
  }
  return false;
}

function insideBold(raw: string): string {
  return boldWrapsWhole(raw) ? unwrapBold(raw) : canonicalBoldUnderline(raw);
}

export function isWrappedUnderline(raw: string): boolean {
  return UNDERLINE_WRAP.test(insideBold(raw).trim());
}

/** The text with its whole-text {u} wrap taken off (a {b} wrap around it stays). */
export function unwrapUnderline(raw: string): string {
  const text = canonicalBoldUnderline(raw);
  if (!isWrappedUnderline(text)) return text;
  const inner = insideBold(text).trim().match(UNDERLINE_WRAP)![1];
  return boldWrapsWhole(text) ? `${BOLD_OPEN}${inner}${BOLD_CLOSE}` : inner;
}

export function wrapUnderlineIf(raw: string, on: boolean): string {
  const bold = boldWrapsWhole(raw);
  const plain = insideBold(unwrapUnderline(raw));
  const inner = on ? `${UNDERLINE_OPEN}${plain}${UNDERLINE_CLOSE}` : plain;
  return bold ? `${BOLD_OPEN}${inner}${BOLD_CLOSE}` : inner;
}

export function toggleWrappedUnderline(raw: string): string {
  return wrapUnderlineIf(raw, !isWrappedUnderline(raw));
}
// Subscript and superscript ({sub}2{/sub}, {sup}2{/sup}): smaller and lowered or raised, with
// line-height 0 so a line that has them keeps its height. The text inside is plain characters, so
// "H{sub}2{/sub}O" reads and searches as "H2O".
export const SUB_STYLE = 'font-size:70%;line-height:0;position:relative;vertical-align:baseline;bottom:-0.25em';
export const SUP_STYLE = 'font-size:70%;line-height:0;position:relative;vertical-align:baseline;top:-0.5em';
const SCRIPT_MARK = /\{\/?su[bp]\}/gi;

function applyScriptMarks(s: string): string {
  return s
    .replace(/\{sub\}([\s\S]*?)\{\/sub\}/gi, `<sub class="om-sub" style="${SUB_STYLE}">$1</sub>`)
    .replace(/\{sup\}([\s\S]*?)\{\/sup\}/gi, `<sup class="om-sup" style="${SUP_STYLE}">$1</sup>`);
}

/** Escaped text (a caption or table title) with only its sub/superscript marks drawn. */
export function formatScriptMarks(escaped: string): string {
  return applyScriptMarks(String(escaped || '')).replace(SCRIPT_MARK, '');
}

/** Text without its sub/superscript marks (an image alt text). */
export function stripScriptMarks(raw: string): string {
  return String(raw || '').replace(SCRIPT_MARK, '');
}

/** Shortcut named in the x₂ / x² tooltips (Ctrl+, and Ctrl+.; never Ctrl+= or Ctrl+Shift+=, Chrome's zoom). */
export const SCRIPT_SHORTCUT: Record<RichScript, { key: string; label: string }> = {
  sub: { key: ',', label: 'Ctrl+,' },
  sup: { key: '.', label: 'Ctrl+.' },
};

export const SCRIPT_TITLE: Record<RichScript, string> = {
  sub: `Subscript, as in H\u2082O (${SCRIPT_SHORTCUT.sub.label})`,
  sup: `Superscript, as in ft\u00B2 (${SCRIPT_SHORTCUT.sup.label})`,
};

/** The x₂ / x² shortcut a key press asks for, if any. */
export function scriptForKey(e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }): RichScript | null {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return null;
  if (e.key === SCRIPT_SHORTCUT.sub.key) return 'sub';
  if (e.key === SCRIPT_SHORTCUT.sup.key) return 'sup';
  return null;
}

type ScriptChar = { ch: string; script: RichScript | null };

// A plain field (table cell, header, title row, table title, figure caption) keeps its text as typed,
// marks included. Its characters outside the {sub}/{sup} marks, each with the mark in force there
// (innermost wins), and the count of those characters before each position of the field.
function scriptChars(value: string): { chars: ScriptChar[]; at: number[] } {
  const chars: ScriptChar[] = [];
  const at: number[] = [];
  const open: RichScript[] = [];
  let p = 0;
  while (p < value.length) {
    const m = value.slice(p, p + 6).match(/^\{(\/?)(su[bp])\}/i);
    if (m) {
      const kind = m[2].toLowerCase() as RichScript;
      if (!m[1]) open.push(kind);
      else if (open.lastIndexOf(kind) >= 0) open.splice(open.lastIndexOf(kind), 1);
      for (let k = 0; k < m[0].length; k += 1) at.push(chars.length);
      p += m[0].length;
      continue;
    }
    at.push(chars.length);
    chars.push({ ch: value[p], script: open.length ? open[open.length - 1] : null });
    p += 1;
  }
  at.push(chars.length);
  return { chars, at };
}

/** Sub/superscript in force across [start, end) of a plain field, or at its caret; null if none or mixed. */
export function fieldScriptAt(value: string, start: number, end: number): RichScript | null {
  const { chars, at } = scriptChars(String(value || ''));
  const a = at[Math.max(0, Math.min(at.length - 1, start))];
  const b = at[Math.max(0, Math.min(at.length - 1, end))];
  if (b > a) {
    const first = chars[a].script;
    return chars.slice(a, b).every((c) => c.script === first) ? first : null;
  }
  return (chars[a - 1] && chars[a - 1].script) || null;
}

/**
 * x₂ / x² on a plain field: the selection becomes subscript (or superscript); again turns it off,
 * and the other one switches it, never nesting. A caret in marked text acts on that run; a caret
 * elsewhere gets an empty pair to type into. Returns the new text and the selection to put back.
 */
export function toggleFieldScript(
  value: string,
  start: number,
  end: number,
  kind: RichScript
): { text: string; start: number; end: number } {
  const raw = String(value || '');
  const lo = Math.max(0, Math.min(raw.length, Math.min(start, end)));
  const hi = Math.max(0, Math.min(raw.length, Math.max(start, end)));
  const { chars, at } = scriptChars(raw);
  let a = at[lo];
  let b = at[hi];
  if (a === b) {
    const left = chars[a - 1]?.script || null;
    const right = chars[a]?.script || null;
    const run = left || right;
    if (!run) {
      const text = raw.slice(0, lo) + `{${kind}}{/${kind}}` + raw.slice(lo);
      const caret = lo + kind.length + 2;
      return { text, start: caret, end: caret };
    }
    while (a > 0 && chars[a - 1].script === run) a -= 1;
    while (b < chars.length && chars[b].script === run) b += 1;
  }
  const on = !chars.slice(a, b).every((c) => c.script === kind);
  chars.slice(a, b).forEach((c) => {
    c.script = on ? kind : null;
  });
  let text = '';
  let cur: RichScript | null = null;
  let selStart = 0;
  let selEnd = 0;
  chars.forEach((c, n) => {
    if (n === b) selEnd = text.length;
    if (c.script !== cur) {
      if (cur) text += `{/${cur}}`;
      if (c.script) text += `{${c.script}}`;
      cur = c.script;
    }
    if (n === a) selStart = text.length;
    text += c.ch;
  });
  if (b >= chars.length) selEnd = text.length;
  if (a >= chars.length) selStart = text.length;
  if (cur) text += `{/${cur}}`;
  return { text, start: selStart, end: Math.max(selStart, selEnd) };
}

const ITAL_OPEN = '{i}';
const ITAL_CLOSE = '{/i}';

function applyEmphasis(s: string): string {
  s = s.replace(/\{b\}([\s\S]*?)\{\/b\}/gi, '<strong class="om-b" style="font-weight:700">$1</strong>');
  s = s.replace(/\{i\}([\s\S]*?)\{\/i\}/gi, '<em class="om-i" style="font-style:italic">$1</em>');
  s = s.replace(
    /\{u\}([\s\S]*?)\{\/u\}/gi,
    '<u class="om-u" style="text-decoration:underline;text-underline-offset:2px">$1</u>'
  );
  s = applyScriptMarks(s);
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong class="om-b" style="font-weight:700">$1</strong>');
  s = s.replace(/(^|[^\*])\*([^*]+)\*(?!\*)/g, '$1<em class="om-i" style="font-style:italic">$2</em>');
  s = s.replace(/(^|[^_])_([^_]+)_/g, '$1<em class="om-i" style="font-style:italic">$2</em>');
  return s;
}


export function formatInlineMarks(raw: string): string {
  return applyEmphasis(escHtml(String(raw || '')));
}


function stripDanglingMarkers(s: string): string {
  return s.replace(
    /\{\/?b\}|\{\/?i\}|\{\/?u\}|\{\/?su[bp]\}|\{\/color\}|\{color:\s*#[0-9A-Fa-f]{3,8}\s*\}|\{\/size\}|\{size:\s*\d{1,2}\s*\}/gi,
    ''
  );
}

// `link` and `href` are set on the label text of a markdown link `[label](href)`. The link
// syntax itself takes no width, so offsets into runs count only what the reader sees.
export type RichRun = {
  text: string;
  b: boolean;
  i: boolean;
  u: boolean;
  color: string | null;
  size: number | null;
  /** Subscript or superscript; left out when neither. */
  script?: RichScript;
  link?: number;
  href?: string;
  // Style in force where the link's `[` sits, so a link written as `{b}[a](u){/b}` or as
  // `[{b}a{/b}](u)` keeps that form when it is written back.
  outer?: RichStyle;
};

export type RichScript = 'sub' | 'sup';

type RichStyle = Pick<RichRun, 'b' | 'i' | 'u' | 'color' | 'size' | 'script'>;

function styleOf(r: RichStyle): RichStyle {
  return { b: r.b, i: r.i, u: r.u, color: r.color, size: r.size, ...(r.script ? { script: r.script } : {}) };
}

function sameStyle(a: RichStyle, b: RichStyle): boolean {
  return (
    a.b === b.b && a.i === b.i && a.u === b.u && a.color === b.color && a.size === b.size && (a.script || null) === (b.script || null)
  );
}

function sameRun(a: RichRun, b: RichRun): boolean {
  return sameStyle(a, b) && a.link === b.link;
}

function mergeRuns(runs: RichRun[]): RichRun[] {
  const out: RichRun[] = [];
  for (const run of runs) {
    if (!run.text) continue;
    const prev = out[out.length - 1];
    if (prev && sameRun(prev, run)) prev.text += run.text;
    else out.push({ ...run });
  }
  return out;
}


// Markdown links that render as links: a safe address and a label with visible text.
function richLinkSpans(s: string): MarkdownLinkSpan[] {
  const spans = findMarkdownLinks(s).filter((span) => safeLinkHref(s.slice(span.close + 2, span.end)));
  if (!spans.length) return spans;
  const runs = parseRunsWith(s, spans);
  const shown = new Set(runs.filter((run) => run.link !== undefined).map((run) => run.link));
  return spans.filter((_span, n) => shown.has(n));
}

export function parseRichRuns(raw: string): RichRun[] {
  const s = String(raw || '');
  return parseRunsWith(s, richLinkSpans(s));
}

function parseRunsWith(s: string, spans: MarkdownLinkSpan[]): RichRun[] {
  const runs: RichRun[] = [];
  let next = 0;
  let link = -1;
  let href = '';
  let outer: RichStyle | null = null;
  const state = (): RichStyle => ({
    b: b > 0,
    i: i > 0,
    u: u > 0,
    color: colors.length ? colors[colors.length - 1] : null,
    size: sizes.length ? sizes[sizes.length - 1] : null,
    ...(scripts.length ? { script: scripts[scripts.length - 1] } : {}),
  });
  let buf = '';
  let b = 0;
  let i = 0;
  let u = 0;
  const colors: string[] = [];
  const sizes: number[] = [];
  // Innermost of the open {sub}/{sup} marks wins, so the two never nest.
  const scripts: RichScript[] = [];
  const flush = () => {
    if (!buf) return;
    runs.push({
      text: buf,
      b: b > 0,
      i: i > 0,
      u: u > 0,
      color: colors.length ? colors[colors.length - 1] : null,
      size: sizes.length ? sizes[sizes.length - 1] : null,
      ...(scripts.length ? { script: scripts[scripts.length - 1] } : {}),
      ...(link >= 0 && outer ? { link, href, outer } : {}),
    });
    buf = '';
  };
  let p = 0;
  while (p < s.length) {
    const span = spans[next];
    if (span && link < 0 && p === span.start) {
      flush();
      link = next;
      href = s.slice(span.close + 2, span.end);
      outer = state();
      p += 1;
      continue;
    }
    if (span && link >= 0 && p === span.close) {
      flush();
      link = -1;
      next += 1;
      p = span.end + 1;
      continue;
    }
    const rest = s.slice(p);
    const ref = link >= 0 ? rest.match(LABEL_REF) : null;
    if (ref) {
      buf += heldLabelChar(parseInt(ref[2], 10), !!ref[1]);
      p += ref[0].length;
      continue;
    }
    const lower = rest.slice(0, 12).toLowerCase();
    if (lower.startsWith('{b}')) {
      flush();
      b += 1;
      p += 3;
      continue;
    }
    if (lower.startsWith('{/b}')) {
      flush();
      b = Math.max(0, b - 1);
      p += 4;
      continue;
    }
    if (lower.startsWith('{i}')) {
      flush();
      i += 1;
      p += 3;
      continue;
    }
    if (lower.startsWith('{/i}')) {
      flush();
      i = Math.max(0, i - 1);
      p += 4;
      continue;
    }
    if (lower.startsWith('{u}')) {
      flush();
      u += 1;
      p += 3;
      continue;
    }
    if (lower.startsWith('{/u}')) {
      flush();
      u = Math.max(0, u - 1);
      p += 4;
      continue;
    }
    const script = lower.startsWith('{su') || lower.startsWith('{/su') ? lower.match(/^\{(\/?)(su[bp])\}/) : null;
    if (script) {
      flush();
      const kind = script[2] as RichScript;
      if (!script[1]) scripts.push(kind);
      else if (scripts.lastIndexOf(kind) >= 0) scripts.splice(scripts.lastIndexOf(kind), 1);
      p += script[0].length;
      continue;
    }
    if (lower.startsWith('{/color}')) {
      flush();
      colors.pop();
      p += 8;
      continue;
    }
    if (lower.startsWith('{/size}')) {
      flush();
      sizes.pop();
      p += 7;
      continue;
    }
    const sizeOpen = rest.match(/^\{size:\s*(\d{1,2})\s*\}/i);
    if (sizeOpen) {
      flush();
      const px = clampFontSize(sizeOpen[1]);
      if (px) sizes.push(px);
      p += sizeOpen[0].length;
      continue;
    }
    const colorOpen = rest.match(/^\{color:\s*(#[0-9A-Fa-f]{3,8})\s*\}/i);
    if (colorOpen) {
      flush();
      const hex = normalizeHex(colorOpen[1]);
      if (hex) colors.push(hex);
      p += colorOpen[0].length;
      continue;
    }
    buf += link >= 0 ? labelUnitAt(s, p) : s[p];
    p += 1;
  }
  flush();
  return mergeRuns(runs);
}

// A link whose label matches the style around its `[` is written inside that style, as
// before: `{b}[a](u){/b}`. Otherwise every marker is closed before `[` and the label keeps
// its own markers, `[{b}a{/b}](u)`, so no marker lands in the address or straddles the link.
export type SerializeRichOptions = {
  /** The text is escaped HTML (display and print), not stored text. */
  escaped?: boolean;
};

export function serializeRichRuns(runs: RichRun[], opts: SerializeRichOptions = {}): string {
  const escaped = !!opts.escaped;
  const flat: (RichRun & { whole?: string })[] = [];
  for (let n = 0; n < runs.length; n += 1) {
    const run = runs[n];
    if (!run.text) continue;
    if (run.link === undefined) {
      flat.push(run);
      continue;
    }
    const group: RichRun[] = [];
    while (n < runs.length && runs[n].link === run.link) {
      if (runs[n].text) group.push(runs[n]);
      n += 1;
    }
    n -= 1;
    const label = storedLabelText(group.map((g) => g.text).join(''), '', escaped);
    const tail = '](' + (run.href || '') + ')';
    const outer = run.outer || styleOf(run);
    const next: string[] = [];
    for (let k = group.length - 1, rest = ''; k >= 0; k -= 1) {
      next[k] = rest;
      rest = (group[k].text + rest).slice(0, 14);
    }
    const bare = (g: RichRun, k: number) => ({ ...styleOf(g), text: storedLabelText(g.text, next[k], escaped) });
    if (group.every((g) => sameStyle(g, outer))) {
      flat.push({ ...outer, text: '[' + label + tail });
    } else {
      flat.push({ ...outer, text: tail, whole: '[' + serializeStyledRuns(group.map(bare)) + tail });
    }
  }
  return serializeStyledRuns(flat);
}

function serializeStyledRuns(runs: (RichRun & { whole?: string })[]): string {
  let out = '';
  let b = false;
  let i = false;
  let u = false;
  let color: string | null = null;
  let size: number | null = null;
  let script: RichScript | null = null;
  const close = () => {
    if (script) {
      out += '{/' + script + '}';
      script = null;
    }
    if (color) {
      out += '{/color}';
      color = null;
    }
    if (u) {
      out += '{/u}';
      u = false;
    }
    if (i) {
      out += '{/i}';
      i = false;
    }
    if (b) {
      out += '{/b}';
      b = false;
    }
    if (size) {
      out += '{/size}';
      size = null;
    }
  };
  for (const run of runs) {
    if (!run.text) continue;
    if (run.whole !== undefined) {
      close();
      out += run.whole;
      continue;
    }
    const nextScript = run.script || null;
    if (b === run.b && i === run.i && u === run.u && color === run.color && size === run.size && script !== nextScript) {
      // Only the sub/superscript changes: it is the innermost mark, so the others stay open.
      if (script) out += '{/' + script + '}';
      if (nextScript) out += '{' + nextScript + '}';
      script = nextScript;
    } else if (b !== run.b || i !== run.i || u !== run.u || color !== run.color || size !== run.size || script !== nextScript) {
      close();
      if (run.size) {
        out += '{size:' + run.size + '}';
        size = run.size;
      }
      if (run.b) {
        out += '{b}';
        b = true;
      }
      if (run.i) {
        out += '{i}';
        i = true;
      }
      if (run.u) {
        out += '{u}';
        u = true;
      }
      if (run.color) {
        out += '{color:' + run.color + '}';
        color = run.color;
      }
      if (run.script) {
        out += '{' + run.script + '}';
        script = run.script;
      }
    }
    out += run.text;
  }
  close();
  return out;
}

export function canonicalizeRichText(raw: string, opts: SerializeRichOptions = {}): string {
  return serializeRichRuns(parseRichRuns(raw), opts);
}

// Text without style markers; links keep their `[label](href)` syntax.
export function stripRichMarkers(raw: string): string {
  return serializeRichRuns(
    parseRichRuns(raw).map((run) => ({ ...run, b: false, i: false, u: false, color: null, size: null, script: undefined }))
  );
}

// The text the reader sees: no style markers and no link syntax.
export function visibleRichText(raw: string): string {
  return parseRichRuns(raw)
    .map((run) => (run.link !== undefined ? visibleLabelText(run.text) : run.text))
    .join('');
}

type RichChar = Omit<RichRun, 'text'> & { ch: string };

function richChars(runs: RichRun[]): RichChar[] {
  const chars: RichChar[] = [];
  runs.forEach((run) => {
    const { text, ...style } = run;
    for (const ch of text) chars.push({ ...style, ch });
  });
  return chars;
}

function runsFromChars(chars: RichChar[]): RichRun[] {
  const out: RichRun[] = [];
  chars.forEach(({ ch, ...style }) => {
    const prev = out[out.length - 1];
    if (prev && sameRun(prev, { ...style, text: '' })) prev.text += ch;
    else out.push({ ...style, text: ch });
  });
  return out;
}

// Bare addresses outside markdown links render as links too. A style change that covers
// only part of one leaves it alone, so markers never cut an address.
function bareUrlCuts(chars: RichChar[], from: number, to: number): Set<number> {
  const keep = new Set<number>();
  const shown = chars.map((c) => (c.link === undefined ? c.ch : ' ')).join('');
  const re = /https?:\/\/[^\s<>"'{}[\]]+/g;
  for (let m = re.exec(shown); m; m = re.exec(shown)) {
    let core = m[0];
    while (/[.,);:\]]$/.test(core)) core = core.slice(0, -1);
    const a = m.index;
    const b = a + core.length;
    if (!isSafeLinkUrl(core) || b <= from || a >= to || (a >= from && b <= to)) continue;
    for (let n = a; n < b; n += 1) keep.add(n);
  }
  return keep;
}

export function applyRichStyle(
  raw: string,
  start: number,
  end: number,
  kind: 'b' | 'i' | 'u' | 'color' | 'size' | RichScript,
  hex?: string | null,
  base?: number
): string {
  const chars = richChars(parseRichRuns(raw));
  let from = Math.max(0, start);
  let to = Math.min(chars.length, end);
  const at: number[] = [];
  chars.forEach((c, n) => {
    for (let k = 0; k < c.ch.length; k += 1) at.push(n);
  });
  at.push(chars.length);
  for (const m of chars.map((c) => c.ch).join('').matchAll(XREF_TOKEN)) {
    const a = at[m.index ?? 0];
    const b = at[(m.index ?? 0) + m[0].length];
    if (from > a && from < b) from = a;
    if (to > a && to < b) to = b;
  }
  if (to <= from) return canonicalizeRichText(raw);
  const keep = bareUrlCuts(chars, from, to);
  const slice = chars.slice(from, to).filter((_c, n) => !keep.has(from + n));
  if (!slice.length) return canonicalizeRichText(raw);
  // A label covered end to end changes its link's outer style too, so the markers can go
  // around the whole link.
  const outers = new Map<number, RichStyle>();
  chars.forEach((c) => {
    if (c.link === undefined) return;
    if (!outers.has(c.link)) outers.set(c.link, { ...(c.outer || styleOf(c)) });
    c.outer = outers.get(c.link);
  });
  const covered = [...outers.keys()].filter((link) => {
    const first = chars.findIndex((c) => c.link === link);
    let last = first;
    while (last + 1 < chars.length && chars[last + 1].link === link) last += 1;
    return first >= from && last < to;
  });
  const targets: RichStyle[] = [...slice, ...covered.map((link) => outers.get(link) as RichStyle)];
  if (kind === 'b') {
    const on = !slice.every((c) => c.b);
    targets.forEach((c) => {
      c.b = on;
    });
  } else if (kind === 'i') {
    const on = !slice.every((c) => c.i);
    targets.forEach((c) => {
      c.i = on;
    });
  } else if (kind === 'u') {
    const on = !slice.every((c) => c.u);
    targets.forEach((c) => {
      c.u = on;
    });
  } else if (kind === 'sub' || kind === 'sup') {
    // On unless all of it already has this one; sub over sup (or sup over sub) switches it.
    const on = !slice.every((c) => c.script === kind);
    targets.forEach((c) => {
      if (on) c.script = kind;
      else delete c.script;
    });
  } else if (kind === 'size') {
    const dir: 1 | -1 = hex === '-' ? -1 : 1;
    targets.forEach((c) => {
      c.size = nextFontSize(c.size, dir, base);
    });
  } else {
    const next = hex ? normalizeHex(hex) : null;
    targets.forEach((c) => {
      c.color = next;
    });
  }
  return serializeRichRuns(runsFromChars(chars));
}

// Two private-use characters mark a selection while its raw offsets go through the body's character model.
const SEL_START = '\uE000';
const SEL_END = '\uE001';
const SEL_MARKS = /[\uE000\uE001]/;
// A brace token ({b}, {xref:…}, {color:#…}) is never cut: an offset inside one moves to its edge.
const BRACE_TOKEN = /\{[^{}\n]{0,80}\}/g;

/** One line of toggleFieldStyle (the body styles each line on its own; print draws each line on its own). */
function toggleLineStyle(
  value: string,
  start: number,
  end: number,
  kind: 'b' | 'u'
): { text: string; start: number; end: number } {
  const raw = String(value || '');
  let lo = Math.max(0, Math.min(raw.length, Math.min(start, end)));
  let hi = Math.max(0, Math.min(raw.length, Math.max(start, end)));
  const unchanged = { text: raw, start: lo, end: hi };
  if (lo === hi || SEL_MARKS.test(raw)) return unchanged;
  for (const m of raw.matchAll(BRACE_TOKEN)) {
    const a = m.index ?? 0;
    const b = a + m[0].length;
    if (lo > a && lo < b) lo = a;
    if (hi > a && hi < b) hi = b;
  }
  // Character offsets of the selection in the body's model, read with the two marks in place.
  const marked = richChars(parseRichRuns(raw.slice(0, lo) + SEL_START + raw.slice(lo, hi) + SEL_END + raw.slice(hi)));
  const from = marked.findIndex((c) => c.ch === SEL_START);
  const endAt = marked.findIndex((c) => c.ch === SEL_END);
  const plain = richChars(parseRichRuns(raw));
  const rest = marked.filter((c) => !SEL_MARKS.test(c.ch));
  // The marks must not change how the text reads (a link or token they would break): then no change.
  if (from < 0 || endAt < from || rest.length !== plain.length || rest.some((c, n) => c.ch !== plain[n].ch)) {
    return unchanged;
  }
  const to = endAt - 1;
  if (to <= from) return unchanged;
  const text = applyRichStyle(raw, from, to, kind);
  // The same selection in the new text: each mark takes the style of the character it sits against.
  const chars = richChars(parseRichRuns(text));
  const styleOfChar = (c: RichChar | undefined): Omit<RichChar, 'ch'> => {
    if (!c) return { b: false, i: false, u: false, color: null, size: null };
    const { ch: _skip, ...style } = c;
    void _skip;
    return style;
  };
  const withSel: RichChar[] = [
    ...chars.slice(0, from),
    { ...styleOfChar(chars[from] ?? chars[from - 1]), ch: SEL_START },
    ...chars.slice(from, to),
    { ...styleOfChar(chars[to - 1] ?? chars[to]), ch: SEL_END },
    ...chars.slice(to),
  ];
  const back = serializeRichRuns(runsFromChars(withSel));
  const a = back.indexOf(SEL_START);
  const b = back.indexOf(SEL_END);
  if (a < 0 || b < a || back.replace(SEL_START, '').replace(SEL_END, '') !== text) {
    return { text, start: Math.min(lo, text.length), end: Math.min(hi, text.length) };
  }
  return { text, start: a, end: b - 1 };
}

/**
 * Bold or Underline on the selected part of a plain field (a table cell), as in body text: applyRichStyle,
 * the body's own selected-character path, line by line as the body does, so a selection toggles exactly as
 * a body selection does (on unless all of it already has it). A caret (no selection) changes nothing, as in
 * the body. `start`/`end` and the returned selection are raw offsets into the stored text, marks included.
 * When something changes, every line of the field is written in the body's form (its marks closed on the
 * line), as the body editor writes its lines, so the field prints as the editor shows it.
 */
export function toggleFieldStyle(
  value: string,
  start: number,
  end: number,
  kind: 'b' | 'u'
): { text: string; start: number; end: number } {
  const raw = String(value || '');
  const lo = Math.max(0, Math.min(raw.length, Math.min(start, end)));
  const hi = Math.max(0, Math.min(raw.length, Math.max(start, end)));
  // A caret, or a highlight of spaces only, changes nothing (no invisible marks).
  if (lo === hi || !fieldHasText(raw.slice(lo, hi))) return { text: raw, start: lo, end: hi };
  const lines = raw.split('\n');
  const out: string[] = [];
  let first: { line: number; at: number } | null = null;
  let last: { line: number; at: number } | null = null;
  let changed = false;
  let at = 0;
  lines.forEach((line, n) => {
    const a = Math.max(lo, at) - at;
    const b = Math.min(hi, at + line.length) - at;
    at += line.length + 1;
    if (b <= a) {
      out.push(line);
      return;
    }
    const r = toggleLineStyle(line, a, b, kind);
    if (r.text !== line) changed = true;
    out.push(r.text);
    if (!first) first = { line: n, at: r.start };
    last = { line: n, at: r.end };
  });
  if (!changed || !first || !last) return { text: raw, start: lo, end: hi };
  // Untouched lines are written in the body's form too (marks closed on their line).
  const touched = new Set(out.map((line, n) => (line !== lines[n] ? n : -1)));
  const final = out.map((line, n) => (touched.has(n) ? line : canonicalizeRichText(line)));
  const offset = (p: { line: number; at: number }) =>
    final.slice(0, p.line).reduce((sum, line) => sum + line.length + 1, 0) + p.at;
  return { text: final.join('\n'), start: offset(first), end: offset(last) };
}

function fieldVisibleChars(value: string): RichChar[] {
  return String(value || '')
    .split('\n')
    .flatMap((line) => richChars(parseRichRuns(line)))
    .filter((c) => c.ch.trim());
}

/** Every visible character of the field has the style, line by line as it prints (false when it has none). */
export function fieldAllStyled(value: string, kind: 'b' | 'u'): boolean {
  const chars = fieldVisibleChars(value);
  return chars.length > 0 && chars.every((c) => c[kind]);
}

/** The field shows some text (marks, {br} line breaks and spaces alone do not count). */
export function fieldHasText(value: string): boolean {
  return fieldVisibleChars(String(value || '').replace(/\{br\}/gi, ' ')).length > 0;
}

const BOLD_UNDERLINE_MARK = /^\{\/?[bu]\}$/;
// Tokens splitRichTextAt carries over a cut as print reads them: bold, underline, sub/superscript, colour, size.
const SPLITTABLE_MARK = /^\{(?:\/?(?:b|u|sub|sup)|\/color|color:\s*#[0-9A-Fa-f]{3,8}\s*|\/size|size:\s*\d{1,2}\s*)\}$/;

/** The line's {b}/{u} marks open and close on it (print reads each line on its own). */
function boldUnderlineBalanced(line: string): boolean {
  const depth: Record<string, number> = { b: 0, u: 0 };
  for (const m of line.matchAll(/\{(\/?)([bu])\}/g)) {
    depth[m[2]] += m[1] ? -1 : 1;
    if (depth[m[2]] < 0) return false;
  }
  return depth.b === 0 && depth.u === 0;
}

/**
 * Enter in a plain field (a table cell) whose line carries {b}/{u}: the line is cut as the body cuts it
 * (splitRichTextAt), so a bold or underline run is closed on this line and opened again on the next, and
 * the field prints as it shows. Sub/superscript, colour and size marks on the line are carried over too.
 * A {b}/{u} pair the field holds across lines (the old whole-cell Bold on a multi-line cell) is first written
 * line by line as print reads it (as toggleFieldStyle does), so no half of a pair is left on its own.
 * Null when the plain cut changes nothing in how it reads (no {b}/{u} on the line) or the line has any
 * other token ({br}, a link, an alert, ...), which the plain cut keeps byte for byte. A selection is replaced.
 */
export function splitFieldLineAt(value: string, start: number, end: number): { text: string; caret: number } | null {
  const raw = String(value || '');
  const lo = Math.max(0, Math.min(raw.length, Math.min(start, end)));
  const hi = Math.max(0, Math.min(raw.length, Math.max(start, end)));
  const base = raw.slice(0, lo) + raw.slice(hi);
  const lineStart = base.lastIndexOf('\n', lo - 1) + 1;
  const lineEnd = base.indexOf('\n', lo) < 0 ? base.length : base.indexOf('\n', lo);
  const line = base.slice(lineStart, lineEnd);
  const tokens = [...line.matchAll(BRACE_TOKEN)];
  const plainCut = (t: string) => SEL_MARKS.test(t) || /\]\(/.test(t) || [...t.matchAll(BRACE_TOKEN)].some((m) => !SPLITTABLE_MARK.test(m[0]));
  if (!tokens.some((m) => BOLD_UNDERLINE_MARK.test(m[0])) || plainCut(line)) return null;
  // The other lines: one holding half of a {b}/{u} pair is written as print reads it, others stay as they are.
  const others = (t: string | null) =>
    t === null ? [] : t.split('\n').map((l) => (boldUnderlineBalanced(l) ? l : plainCut(l) ? null : canonicalizeRichText(l)));
  const above = others(lineStart > 0 ? base.slice(0, lineStart - 1) : null);
  const below = others(lineEnd < base.length ? base.slice(lineEnd + 1) : null);
  if ([...above, ...below].some((l) => l === null)) return null;
  let at = lo - lineStart;
  for (const m of tokens) {
    const a = m.index ?? 0;
    if (at > a && at < a + m[0].length) at = a;
  }
  const marked = richChars(parseRichRuns(line.slice(0, at) + SEL_START + line.slice(at)));
  const visible = marked.findIndex((c) => c.ch === SEL_START);
  const plain = richChars(parseRichRuns(line));
  const same = (x: RichChar[], y: RichChar[]) =>
    x.length === y.length &&
    x.every(
      (c, n) =>
        c.ch === y[n].ch &&
        c.b === y[n].b &&
        c.u === y[n].u &&
        c.i === y[n].i &&
        c.color === y[n].color &&
        c.size === y[n].size &&
        (c.script || null) === (y[n].script || null)
    );
  if (visible < 0 || !same(marked.filter((c) => c.ch !== SEL_START), plain)) return null;
  const { before, after } = splitRichTextAt(line, visible);
  if (!same([...richChars(parseRichRuns(before)), ...richChars(parseRichRuns(after))], plain)) return null;
  // The caret goes inside the marks reopened on the new line, so typing carries the run on.
  const reopened = /^(?:\{(?:b|u|sub|sup|color:[^}]*|size:[^}]*)\})*/.exec(after)?.[0].length ?? 0;
  const head = [...above, before].join('\n') + '\n';
  const tail = below.length ? '\n' + below.join('\n') : '';
  return { text: head + after + tail, caret: head.length + reopened };
}

/** One line with all of its visible text in the style (on) or none of it (off), as setRichBold does for bold. */
function setLineStyle(raw: string, kind: 'b' | 'u', on: boolean): string {
  const chars = richChars(parseRichRuns(raw));
  if (!chars.some((c) => c.ch.trim())) return raw;
  if (on ? chars.every((c) => c[kind]) : !chars.some((c) => c[kind])) return raw;
  // applyRichStyle turns a mixed range all on, and an all-on one all off.
  const allOn = chars.every((c) => c[kind]) ? raw : applyRichStyle(raw, 0, Number.MAX_SAFE_INTEGER, kind);
  return on ? allOn : applyRichStyle(allOn, 0, Number.MAX_SAFE_INTEGER, kind);
}

/**
 * Bold / Underline on the whole field, decided once for all of it as the body's Bold button does
 * (richAllBold / setRichBold): on unless every visible character already has it, then every line to that.
 */
export function toggleWholeFieldStyle(value: string, kind: 'b' | 'u'): string {
  const raw = String(value || '');
  const on = !fieldAllStyled(raw, kind);
  const lines = raw.split('\n');
  const out = lines.map((line) => setLineStyle(line, kind, on));
  if (out.every((line, n) => line === lines[n])) return raw;
  // As toggleFieldStyle: every line in the body's form (its marks closed on the line).
  return out.map((line, n) => (line !== lines[n] ? line : canonicalizeRichText(line))).join('\n');
}

// Positions of `[`, `]` and `)` for each markdown link `[label](url)`.
export type MarkdownLinkSpan = { start: number; close: number; end: number };

// Same matches as /\[([^\]]+)\]\(([^)]+)\)/g, found in one left-to-right pass.
export function findMarkdownLinks(s: string): MarkdownLinkSpan[] {
  const out: MarkdownLinkSpan[] = [];
  let i = s.indexOf('[');
  while (i !== -1) {
    const close = s.indexOf(']', i + 1);
    // No ']' after this '[' means none after any later '[' either, so nothing else can match.
    if (close === -1) break;
    // Empty label: only this '[' fails; the next '[' may still start a link.
    if (close === i + 1) {
      i = s.indexOf('[', i + 1);
      continue;
    }
    // Every '[' before `close` has the same first ']' and fails the same way, so skip past it.
    if (s[close + 1] !== '(') {
      i = s.indexOf('[', close + 1);
      continue;
    }
    const end = s.indexOf(')', close + 2);
    // No ')' after this '(' means no later candidate can find one either.
    if (end === -1) break;
    // Empty URL: every '[' before `close` shares this ']' and '()', so skip past it.
    if (end === close + 2) {
      i = s.indexOf('[', close + 1);
      continue;
    }
    out.push({ start: i, close, end });
    i = s.indexOf('[', end + 1);
  }
  return out;
}

// Same matches as s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, fn).
export function replaceMarkdownLinks(s: string, fn: (whole: string, label: string, url: string) => string): string {
  let out = '';
  let from = 0;
  for (const { start, close, end } of findMarkdownLinks(s)) {
    out += s.slice(from, start) + fn(s.slice(start, end + 1), s.slice(start + 1, close), s.slice(close + 2, end));
    from = end + 1;
  }
  return out + s.slice(from);
}

function applyMarkers(s: string, linkColor: string, forPrint = false, xref?: XrefRender): string {
  s = canonicalizeRichText(s, { escaped: true });
  s = applySizeMarkers(s);
  s = applyColorMarkers(s, forPrint);

  const openTags: string[] = [];
  const hold = (tag: string) => {
    openTags.push(tag);
    return `\uE000${openTags.length - 1}\uE001`;
  };
  s = s.replace(/[\uE000\uE001]/g, '');

  s = replaceMarkdownLinks(s, (whole, label, url) => {
    const href = safeLinkHref(decodeEntities(url));
    if (!href) return whole;
    const shown = literalLinkText(linkDisplayText(label));
    return hold(linkOpenTag(href, linkColor)) + shown + '</a>';
  });

  s = s
    .split(LINKED_SPAN)
    .map((part) =>
      LINKED_SPAN.test(part)
        ? part
        : part.replace(/(https?:\/\/[^\s<>"'{}[\]]+)/g, (url) => {
            const decoded = decodeEntities(url);
            if (!isSafeLinkUrl(decoded)) return url;
            let core = decoded;
            let trail = '';
            while (/[.,);:\]]$/.test(core)) {
              trail = core.slice(-1) + trail;
              core = core.slice(0, -1);
            }
            if (!isSafeLinkUrl(core)) return url;
            return hold(linkOpenTag(core, linkColor) + escHtml(linkDisplayText(core)) + '</a>') + escHtml(trail);
          })
          // Cross-references outside link labels only; inside a label the token stays literal.
          .replace(XREF_TOKEN, (m, id: string) => hold(xref ? xref(id) : forPrint ? m : xrefChipHtml(id)))
    )
    .join('');

  s = applyEmphasis(s);
  s = stripDanglingMarkers(s);
  s = s.replace(LINK_TOKEN, (_m, i: string) => openTags[Number(i)] || '');
  return applyColorMarkers(s, forPrint);
}

const LINE_ALIGN = /^\{align:(center|right|justify)\}/;

export function splitLineAlign(text: string): { align: 'left' | 'center' | 'right' | 'justify'; text: string } {
  const m = String(text || '').match(LINE_ALIGN);
  if (!m) return { align: 'left', text: String(text || '') };
  return { align: m[1] as 'center' | 'right' | 'justify', text: String(text || '').slice(m[0].length) };
}

export function withLineAlign(text: string, align: 'left' | 'center' | 'right' | 'justify'): string {
  const body = splitLineAlign(text).text;
  if (!align || align === 'left') return body;
  return `{align:${align}}` + body;
}

/** Editor link colour: the builder canvas sets --om-link-color in WET books (WET deep blue); other books keep #00468B. */
export const EDITOR_LINK_COLOR = 'var(--om-link-color, #00468B)';

export function displayLineHtml(raw: string, linkColor = EDITOR_LINK_COLOR): string {
  return applyMarkers(escHtml(splitLineAlign(raw).text), linkColor, false);
}

/**
 * A full page's title as print HTML: the inline styles and links of each line (alignment markers and
 * indentation are not used in a title), lines joined with a break.
 */
export function formatRichTitle(raw: string, opts: { linkColor?: string; xref?: XrefRender } = {}): string {
  return keepFieldText(raw)
    .split('\n')
    .map((line) => splitLineAlign(line.trim()).text.trim())
    .filter(Boolean)
    .map((line) => applyMarkers(escHtml(line), opts.linkColor || '#00468B', true, opts.xref))
    .filter(Boolean)
    .join(' <br>');
}

/** Whether every visible character of these rich-text lines is bold (true when there is none). */
export function richAllBold(lines: string[]): boolean {
  return lines.every((raw) => richChars(parseRichRuns(raw)).every((c) => c.b || !c.ch.trim()));
}

/** A rich-text line with all of it bold (on) or none of it (off). */
export function setRichBold(raw: string, on: boolean): string {
  const chars = richChars(parseRichRuns(raw));
  if (on ? chars.every((c) => c.b) : !chars.some((c) => c.b)) return raw;
  // The bold toggle turns a mixed line all bold, and an all-bold one all regular.
  const allOn = chars.every((c) => c.b) ? raw : applyRichStyle(raw, 0, Number.MAX_SAFE_INTEGER, 'b');
  return on ? allOn : applyRichStyle(allOn, 0, Number.MAX_SAFE_INTEGER, 'b');
}

/** True when a plain title reads the same as rich text: no markers, link syntax or references in it. */
export function plainTitleReadsAsRich(title: string): boolean {
  const t = String(title || '').trim();
  return !/\n/.test(t) && formatRichTitle(t, { xref: () => '\uE002' }) === escHtml(t);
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

function sizeOfEl(el: HTMLElement): number | null {
  return clampFontSize(el.dataset.size || '') || clampFontSize(String(el.style.fontSize || '').replace(/px$/i, ''));
}

function withColor(el: HTMLElement, inner: string): string {
  const hex = colorOfEl(el);
  return hex ? `{color:${hex}}${inner}{/color}` : inner;
}

// The next few characters of link text after a text node, within its link.
function labelTextAfter(node: Node): string {
  const a = node.parentElement?.closest('a');
  if (!a) return '';
  const walk = a.ownerDocument.createTreeWalker(a, 4);
  let after = '';
  let seen = false;
  for (let t = walk.nextNode(); t && after.length < 5; t = walk.nextNode()) {
    if (seen) after += t.textContent || '';
    else if (t === node) seen = true;
  }
  return after;
}

export function serializeRichNode(node: Node, inLink = false): string {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent || '';
    return inLink ? escapeLinkText(text, true, /&(?:a|am|amp|amp;)?$/.test(text) ? labelTextAfter(node) : '') : text;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return '';
  const el = node as HTMLElement;
  if (el.dataset?.xref !== undefined && xrefToken(el.dataset.xref)) return xrefToken(el.dataset.xref);
  const tag = el.tagName.toLowerCase();
  const href = tag === 'a' ? safeLinkHref(el.getAttribute('href') || '') : null;
  const inner = [...el.childNodes].map((child) => serializeRichNode(child, inLink || !!href)).join('');
  if (tag === 'a') {
    if (href) return `[${inner || escapeLinkText(linkDisplayText(href))}](${markerHref(href)})`;
    return inner;
  }
  if (tag === 'font' || tag === 'span') {
    let marked = inner;
    const hex = colorOfEl(el);
    if (hex) marked = `{color:${hex}}${stripColorMarkers(inner)}{/color}`;
    const px = sizeOfEl(el);
    if (px) marked = `{size:${px}}${marked}{/size}`;
    if (hex || px) return marked;
    if (tag === 'font') return inner;
  }
  if (tag === 'strong' || tag === 'b' || el.classList.contains('om-b')) {
    return withColor(el, `${BOLD_OPEN}${inner}${BOLD_CLOSE}`);
  }
  if (tag === 'em' || tag === 'i' || el.classList.contains('om-i')) {
    return withColor(el, `${ITAL_OPEN}${inner}${ITAL_CLOSE}`);
  }
  if (tag === 'sub' || tag === 'sup') {
    // Nested marks read back with the innermost one winning, so the two never nest.
    return withColor(el, `{${tag}}${inner}{/${tag}}`);
  }
  if (tag === 'u' || el.classList.contains('om-u') || el.style.textDecoration === 'underline') {
    return withColor(el, `{u}${inner}{/u}`);
  }
  if (tag === 'br') return '';
  if (tag === 'div' || tag === 'p' || tag === 'li') return inner;
  return withColor(el, inner);
}

export function serializeLineEl(el: HTMLElement): string {
  return [...el.childNodes].map((child) => serializeRichNode(child)).join('');
}


// Splits at a visible offset. An offset inside a link label moves to the nearer end of the
// link, so a link is never cut in two.
export function splitRichTextAt(raw: string, at: number): { before: string; after: string } {
  const runs = parseRichRuns(raw);
  const total = runs.reduce((n, run) => n + run.text.length, 0);
  let cut = Math.max(0, Math.min(total, at));
  let seen = 0;
  for (let n = 0; n < runs.length; ) {
    const link = runs[n].link;
    let width = 0;
    let k = n;
    do {
      width += runs[k].text.length;
      k += 1;
    } while (link !== undefined && k < runs.length && runs[k].link === link);
    if (link !== undefined && cut > seen && cut < seen + width) {
      cut = cut - seen <= seen + width - cut ? seen : seen + width;
    }
    seen += width;
    n = k;
  }
  const head: RichRun[] = [];
  const tail: RichRun[] = [];
  seen = 0;
  runs.forEach((run) => {
    if (!run.text) return;
    const end = seen + run.text.length;
    if (end <= cut) head.push(run);
    else if (seen >= cut) tail.push(run);
    else {
      const n = cut - seen;
      head.push({ ...run, text: run.text.slice(0, n) });
      tail.push({ ...run, text: run.text.slice(n) });
    }
    seen = end;
  });
  return { before: serializeRichRuns(head), after: serializeRichRuns(tail) };
}

// Replaces the visible range [start, end) with plain text. Text typed inside a link label
// joins that label; text at either end of a link stays outside it.
export function insertRichText(raw: string, start: number, end: number, text: string): string {
  const runs = parseRichRuns(raw);
  if (!runs.some((run) => run.link !== undefined)) {
    return splitRichTextAt(raw, start).before + text + splitRichTextAt(raw, end).after;
  }
  const chars = richChars(runs);
  const from = Math.max(0, Math.min(chars.length, start));
  const to = Math.max(from, Math.min(chars.length, end));
  const left = chars[from - 1];
  const right = chars[to];
  const inLink = left && right && left.link !== undefined && left.link === right.link ? left : null;
  const typed: RichChar[] = Array.from(text).map((ch) => ({
    ch: !inLink ? ch : /[\]{}]/.test(ch) ? heldLabelChar(ch.charCodeAt(0), false) : ch.length === 1 && /[\ud800-\udfff]/.test(ch) ? '\ufffd' : ch,
    b: false,
    i: false,
    u: false,
    color: null,
    size: null,
    ...(inLink ? { link: inLink.link, href: inLink.href, outer: inLink.outer } : {}),
  }));
  return serializeRichRuns(runsFromChars([...chars.slice(0, from), ...typed, ...chars.slice(to)]));
}

const HANG_MARK =
  /^((?:[A-Z]\.|[0-9]+(?:\.[0-9]+)*\.|[0-9]+\)|[\u2022\u00B7\u25E6\u25CB\u25CF\u25AA\u25A0]|[-\u2013\u2014])(?:[ \t\u00a0]+))([\s\S]+)$/;

function splitLead(line: string): { lead: string; rest: string } {
  const m = String(line || '').match(/^([ \t\u00a0]*)([\s\S]*)$/);
  return { lead: m ? m[1] : '', rest: m ? m[2] : line };
}

function renderSpecLine(
  line: string,
  linkColor: string,
  align: 'left' | 'center' | 'right' | 'justify',
  xref?: XrefRender
): string {
  const { lead, rest } = splitLead(line);
  const level = indentLevelOf(lead);
  const leadPx = level * INDENT_PX;
  const hang = rest.match(HANG_MARK);
  const marked = (chunk: string) => applyMarkers(escHtml(chunk), linkColor, true, xref) || '&nbsp;';
  if (hang) {
    const label = hang[1].replace(/\t/g, ' ');
    const body = hang[2].replace(/^\t+/, '');
    return (
      `<div class="om-indent om-hang" style="margin:0 0 2px ${leadPx}px;padding:0 0 0 ${HANG_PX}px;` +
      `line-height:1.2;text-indent:-${HANG_PX}px;white-space:pre-wrap;tab-size:4;text-align:${align} !important;` +
      `box-decoration-break:clone;-webkit-box-decoration-break:clone;">` +
      `<span class="om-list-label">${marked(label)}</span>${marked(body)}</div>`
    );
  }
  return (
    `<div class="om-indent" style="margin:0 0 2px ${leadPx}px;padding:0;` +
    `line-height:1.2;white-space:pre-wrap;tab-size:4;text-align:${align} !important;` +
    `box-decoration-break:clone;-webkit-box-decoration-break:clone;">${marked(rest)}</div>`
  );
}

export function formatRichText(
  raw: string,
  opts: FormatRichTextOptions = {}
): string {
  const linkColor = opts.linkColor || '#00468B';
  const forced = opts.align === 'center' || opts.align === 'right' || opts.align === 'justify' || opts.align === 'left'
    ? opts.align
    : undefined;
  const fallback = opts.fallbackAlign === 'center' || opts.fallbackAlign === 'right' || opts.fallbackAlign === 'justify'
    ? opts.fallbackAlign
    : 'left';
  const keepRuns = !!opts.keepBlankRuns;
  const lines = keepFieldText(raw)
    .replace(/\r\n|\r/g, '\n')
    .split('\n');
  const out: string[] = [];
  const blankParaHtml =
    '<div class="om-blank" style="height:4px;margin:0;padding:0;line-height:0;"></div>';
  const blankLineHtml =
    '<div class="om-blank om-blank-line" style="height:1.2em;margin:0;padding:0;line-height:1.2;"></div>';
  if (keepRuns) {
    // Body + cells: first empty = 4px para spacer; each additional = full 1.2em line.
    let blankRun = 0;
    lines.forEach((line) => {
      if (!line.trim()) {
        if (!out.length) return;
        blankRun += 1;
        out.push(blankRun === 1 ? blankParaHtml : blankLineHtml);
        return;
      }
      blankRun = 0;
      const { lead, rest } = splitLead(line);
      const marked = splitLineAlign(rest);
      const align = forced || (marked.align !== 'left' ? marked.align : fallback);
      out.push(renderSpecLine(lead + marked.text, linkColor, align, opts.xref));
    });
    return out.join('');
  }
  // Default (safety callouts): collapse a blank run to one 4px spacer — main parity.
  let blank = false;
  lines.forEach((line) => {
    if (!line.trim()) {
      blank = true;
      return;
    }
    if (blank && out.length) out.push(blankParaHtml);
    blank = false;
    const { lead, rest } = splitLead(line);
    const marked = splitLineAlign(rest);
    const align = forced || (marked.align !== 'left' ? marked.align : fallback);
    out.push(renderSpecLine(lead + marked.text, linkColor, align, opts.xref));
  });
  return out.join('');
}

export const OM_RICH_PRINT_CSS = `
.om-indent, .om-hang {
  white-space: pre-wrap !important;
  tab-size: 4 !important;
}
.om-b, strong.om-b { font-weight: 700 !important; }
.om-i, em.om-i { font-style: italic !important; }
u.om-u, .om-u {
  text-decoration: none !important;
  border-bottom: 1px solid currentColor !important;
}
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
  // Typed markup keeps its {b} markers; only `]` would end the label early.
  const label = escapeLinkText(selected.trim() || labelFallback, false);
  const href = safeLinkHref(url);
  if (!href) return { next: value, selStart: start, selEnd: end };
  const insertion = `[${label}](${markerHref(href)})`;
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
