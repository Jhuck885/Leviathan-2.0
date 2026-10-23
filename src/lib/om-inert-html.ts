// Copies of the book's HTML shown in the builder's own page (page pictures, the TOC count's
// measuring host). Only the elements and attributes the print DOM is built from are copied
// (om-document-html and the modules it renders with, plus what the print layout adds); anything
// else is left out. Links and pictures keep only same-origin or picture-data addresses.

import { OM_GRID_STYLE } from './om-print-table-css';

const HTML_NS = 'http://www.w3.org/1999/xhtml';

/** Elements the print DOM uses. */
export const INERT_ELEMENTS: ReadonlySet<string> = new Set([
  'a', 'br', 'col', 'colgroup', 'div', 'em', 'font', 'h2', 'h3', 'h4', 'img', 'li', 'p', 'span', 'strong',
  'style', 'sub', 'sup', 'table', 'tbody', 'td', 'th', 'thead', 'tr', 'u', 'ul',
]);

/** Attributes any of them may carry. */
const GLOBAL_ATTRS = new Set([
  'class', 'id', 'style',
  'data-sec', 'data-color', 'data-size', 'data-xref', 'data-label',
  'data-om-orient', 'data-pdf-before', 'data-pdf-gap', 'data-toc-override', 'data-toc-sec', 'data-om-pp-gap', 'data-om-pp-head',
]);

/** Attributes only these elements carry. */
const ELEMENT_ATTRS: Readonly<Record<string, ReadonlySet<string>>> = {
  a: new Set(['href', 'rel', 'target']),
  img: new Set(['src', 'alt', 'width', 'height', 'crossorigin']),
  table: new Set(['border']),
  td: new Set(['colspan', 'rowspan']),
  th: new Set(['colspan', 'rowspan', 'scope']),
  font: new Set(['color']),
};

/** Count of attribute names allowed anywhere (for the report and tests). */
export const INERT_ATTR_COUNT = new Set([...GLOBAL_ATTRS, ...Object.values(ELEMENT_ATTRS).flatMap((s) => [...s])]).size;

/** The one <style> the book's own HTML carries (the revision table grid). */
export function isAppStyle(el: Element): boolean {
  return el.localName.toLowerCase() === 'style' && el.attributes.length === 0 && el.textContent === OM_GRID_STYLE;
}

function squash(v: string): string {
  return v.replace(/[\u0000-\u0020\u007f-\u009f]+/g, '');
}

const DATA_IMAGE_RE = /^data:image\/[a-z0-9.+-]+[;,]/i;

function pageOrigin(): string | null {
  if (typeof location === 'undefined') return null;
  const o = location.origin;
  return o && o !== 'null' ? o : null;
}

/** `v` resolved against this page (its own URL; no other base applies): a URL on this page's own origin, else null. */
function sameOrigin(v: string): URL | null {
  const s = squash(v);
  const origin = pageOrigin();
  if (!s || !origin || s.startsWith('//') || s.includes('\\')) return null;
  try {
    const u = new URL(s, location.href);
    return u.origin === origin ? u : null;
  } catch {
    return null;
  }
}

/** A URL that may stay: this page's own origin, or picture data. */
export function isSafeUrl(v: string): boolean {
  return DATA_IMAGE_RE.test(squash(v)) || sameOrigin(v) !== null;
}

/** A picture source that may stay: picture data, or the app's own static images. */
function isSafeImageSrc(v: string): boolean {
  if (DATA_IMAGE_RE.test(squash(v))) return true;
  const u = sameOrigin(v);
  return !!u && /^\/(branding|om-presets)\//.test(u.pathname);
}

// An unquoted URL stops at the first space, quote or parenthesis (as Chrome reads it: `url(var(--a))` is
// no URL at all), so a url( this does not read whole leaves its declaration out.
const URL_RE = /url\(\s*("[^"]*"|'[^']*'|[^()"'\s]*)\s*\)/gi;

/**
 * CSS functions the thumbnail copies may keep: the print CSS and the books' inline styles use calc(),
 * rgb() and :not()/:has(); the rest are their plain relatives. A declaration or rule using any other
 * function is left out.
 */
export const CSS_VALUE_FUNCTIONS: ReadonlySet<string> = new Set(['url', 'var', 'calc', 'min', 'max', 'clamp', 'rgb', 'rgba', 'hsl', 'hsla']);
export const CSS_SELECTOR_FUNCTIONS: ReadonlySet<string> = new Set(['not', 'has', 'is', 'where', 'nth-child', 'nth-of-type', 'nth-last-child', 'nth-last-of-type', 'lang']);

/**
 * A backslash, any control character, or U+FFFD (what a NUL in the book's HTML becomes): Chrome reads
 * these (escapes, line breaks ending strings) differently from the checks here.
 */
const NOT_PLAIN_CSS = /[\\\x00-\x1f\x7f\ufffd]/;

/** True when every "(" in `css` (strings left out) opens one of `allowed`. */
function functionsAllowed(css: string, allowed: ReadonlySet<string>): boolean {
  const bare = css.replace(/"(?:[^"\\\n]|\\[\s\S])*"?|'(?:[^'\\\n]|\\[\s\S])*'?/g, '""');
  for (let i = bare.indexOf('('); i >= 0; i = bare.indexOf('(', i + 1)) {
    const name = /[-\w\u0080-\uffff]*$/.exec(bare.slice(0, i))![0].toLowerCase();
    if (!allowed.has(name)) return false;
  }
  return true;
}

/**
 * Walks `text` as Chrome nests it: strings, comments and escapes are skipped, and each "(" or "[" opens a
 * block that only its own ")" or "]" closes (other closers inside it are plain text). `at` is called for
 * each character outside any string, comment or block. Returns true when no block is left open.
 */
function walkTop(text: string, at: (c: string, i: number) => void): boolean {
  const open: string[] = [];
  let quote = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\\') {
      i++;
      continue;
    }
    if (quote) {
      if (c === quote) quote = '';
      continue;
    }
    if (c === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      i = end < 0 ? text.length : end + 1;
      continue;
    }
    if (c === '"' || c === "'") quote = c;
    else if (c === '(' || c === '[') open.push(c === '(' ? ')' : ']');
    else if (open.length && c === open[open.length - 1]) open.pop();
    else if (!open.length) at(c, i);
  }
  return open.length === 0;
}

/** `text` split at top-level `sep` (not inside strings, (...) or [...] blocks, comments or after a backslash). */
function splitTop(text: string, sep: string): string[] {
  const out: string[] = [];
  let from = 0;
  walkTop(text, (c, i) => {
    if (c === sep) {
      out.push(text.slice(from, i));
      from = i + 1;
    }
  });
  out.push(text.slice(from));
  return out;
}

/** True when every "(" and "[" in `text` is closed (so nothing after it is read as part of it). */
const allClosed = (text: string) => walkTop(text, () => {});

/** One declaration as kept: unchanged, with its url()s made absolute on this page (or none), or null to leave it out. */
function cleanDeclaration(decl: string): string | null {
  // Read as written: escapes, control characters and comments are not kept, so this text is the text Chrome parses.
  if (NOT_PLAIN_CSS.test(decl) || decl.includes('/*')) return null;
  if (/@import|[{}]/i.test(decl)) return null;
  if (!functionsAllowed(decl, CSS_VALUE_FUNCTIONS)) return null;
  const urls = decl.match(/url\s*\(/gi) || [];
  if (!urls.length) return decl;
  // Every url( must be one this reads.
  if (urls.length !== (decl.match(URL_RE) || []).length) return null;
  return decl.replace(URL_RE, (_m, raw: string) => {
    const u = raw.replace(/^['"]|['"]$/g, '');
    const s = squash(u);
    // A quoted URL with a parenthesis in it (e.g. one naming var()) is none of the book's pictures.
    if (/[()]/.test(s)) return 'none';
    if (DATA_IMAGE_RE.test(s)) return /["\\\n]/.test(s) ? 'none' : `url("${s}")`;
    // Resolved here, against this page, so no other base (the layout frame's) can apply later.
    const abs = sameOrigin(u);
    return abs ? `url("${abs.href.replace(/["\\]/g, (c) => '%' + c.charCodeAt(0).toString(16))}")` : 'none';
  });
}

/** Declarations (a style attribute or a rule's block) with any not allowed left out. */
function cleanDeclarations(block: string): string {
  return splitTop(block, ';')
    .map((d) => (d.trim() ? cleanDeclaration(d) : d))
    .filter((d): d is string => d !== null)
    .join(';');
}

/**
 * `css` (a style attribute, or a style rule of the thumbnail CSS) with each declaration not allowed
 * left out and kept URLs made absolute on this page; null when nothing is left, or for an at-rule or
 * a selector not allowed.
 */
export function cleanStyleText(css: string): string | null {
  // CSS with an escape, a control character (line breaks included), a comment or an @import is not kept at all.
  if (NOT_PLAIN_CSS.test(css) || css.includes('/*') || /@import/i.test(css)) return null;
  const open = splitTop(css, '{');
  if (open.length === 1) {
    const out = cleanDeclarations(css);
    return out.trim() || !css.trim() ? out : null;
  }
  // A rule: "selector { declarations }".
  if (open.length !== 2) return null;
  const [selector, rest] = open;
  if (/^\s*@/.test(selector) || /[;}]/.test(selector) || !functionsAllowed(selector, CSS_SELECTOR_FUNCTIONS)) return null;
  const close = rest.lastIndexOf('}');
  if (close < 0 || rest.slice(close + 1).trim() || splitTop(rest.slice(0, close), '}').length !== 1) return null;
  const block = cleanDeclarations(rest.slice(0, close));
  // A block left open would take the closing "}" and the rules after it.
  return allClosed(block) ? selector + '{' + block + '}' : null;
}

function keepElement(el: Element): boolean {
  if (el.namespaceURI !== HTML_NS) return false;
  const name = el.localName;
  // `is` names a custom element the copy would become; the print DOM never uses it.
  if (!INERT_ELEMENTS.has(name) || el.hasAttribute('is')) return false;
  return name !== 'style' || isAppStyle(el);
}

function cleanAttributes(el: Element): void {
  const own = ELEMENT_ATTRS[el.localName];
  Array.from(el.attributes).forEach((a) => {
    const name = a.name;
    const allowed = !a.namespaceURI && (GLOBAL_ATTRS.has(name) || !!own?.has(name));
    if (!allowed) {
      el.removeAttributeNode(a);
      return;
    }
    if (name === 'src') {
      if (!isSafeImageSrc(a.value)) el.removeAttributeNode(a);
    } else if (name === 'href') {
      if (!isSafeUrl(a.value)) el.removeAttributeNode(a);
    } else if (name === 'style') {
      const clean = cleanStyleText(a.value);
      if (clean === null) el.removeAttributeNode(a);
      else if (clean !== a.value) el.setAttribute('style', clean);
    } else if (/url\s*\(/i.test(a.value)) {
      el.removeAttributeNode(a);
    }
  });
}

/** Cleans `node` and its subtree in place; false when `node` itself is to be left out. */
export function makeInert(node: Node): boolean {
  if (node.nodeType === 1) {
    const el = node as Element;
    if (!keepElement(el)) return false;
    cleanAttributes(el);
  } else if (node.nodeType !== 11 && node.nodeType !== 9) {
    return true;
  }
  Array.from(node.childNodes).forEach((child) => {
    if (!makeInert(child)) child.parentNode?.removeChild(child);
  });
  return true;
}

/** `node` copied, cleaned, then imported into `into`; null when it is left out. */
export function importInert<T extends Node>(into: Document, node: T, deep: boolean): T | null {
  const copy = node.cloneNode(deep);
  if (!makeInert(copy)) return null;
  return into.importNode(copy, true) as T;
}

/** `html` parsed in a template, cleaned, and imported into `into` as a fragment. */
export function inertFragment(html: string, into: Document = document): DocumentFragment {
  const t = into.createElement('template');
  t.innerHTML = html;
  makeInert(t.content);
  return into.importNode(t.content, true);
}
