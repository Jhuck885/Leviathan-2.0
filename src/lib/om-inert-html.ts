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

const URL_RE = /url\(\s*("[^"]*"|'[^']*'|[^)"'\s]*)\s*\)/gi;

/**
 * CSS functions the thumbnail copies may keep: the print CSS and the books' inline styles use calc(),
 * rgb() and :not()/:has(); the rest are their plain relatives. A declaration or rule using any other
 * function is left out.
 */
export const CSS_VALUE_FUNCTIONS: ReadonlySet<string> = new Set(['url', 'var', 'calc', 'min', 'max', 'clamp', 'rgb', 'rgba', 'hsl', 'hsla']);
export const CSS_SELECTOR_FUNCTIONS: ReadonlySet<string> = new Set(['not', 'has', 'is', 'where', 'nth-child', 'nth-of-type', 'nth-last-child', 'nth-last-of-type', 'lang']);

/** CSS text with escapes decoded and comments removed: what the CSS parser reads. */
function cssPlain(css: string): string {
  return css
    .replace(/\\([0-9a-f]{1,6})[ \t\n\r\f]?/gi, (_, h: string) => {
      const n = parseInt(h, 16);
      return n === 0 || n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff) ? '\ufffd' : String.fromCodePoint(n);
    })
    .replace(/\\([\s\S])/g, '$1')
    .replace(/\/\*[\s\S]*?(\*\/|$)/g, ' ');
}

/** True when every "(" in `plain` (strings left out) opens one of `allowed`. */
function functionsAllowed(plain: string, allowed: ReadonlySet<string>): boolean {
  const bare = plain.replace(/"(?:[^"\\\n]|\\[\s\S])*"?|'(?:[^'\\\n]|\\[\s\S])*'?/g, '""');
  for (let i = bare.indexOf('('); i >= 0; i = bare.indexOf('(', i + 1)) {
    const name = /[-\w\u0080-\uffff]*$/.exec(bare.slice(0, i))![0].toLowerCase();
    if (!allowed.has(name)) return false;
  }
  return true;
}

/** `text` split at top-level `sep` (not inside strings, parentheses, comments or after a backslash). */
function splitTop(text: string, sep: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote = '';
  let from = 0;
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
    else if (c === '(') depth++;
    else if (c === ')') depth = Math.max(0, depth - 1);
    else if (c === sep && depth === 0) {
      out.push(text.slice(from, i));
      from = i + 1;
    }
  }
  out.push(text.slice(from));
  return out;
}

/** One declaration as kept: unchanged, with its url()s made absolute on this page (or none), or null to leave it out. */
function cleanDeclaration(decl: string): string | null {
  const plain = cssPlain(decl);
  if (/@import|[{}]/i.test(plain)) return null;
  if (!functionsAllowed(plain, CSS_VALUE_FUNCTIONS)) return null;
  const urls = plain.match(/url\s*\(/gi) || [];
  if (!urls.length) return decl;
  // Every url( must be one this reads.
  if (urls.length !== (plain.match(URL_RE) || []).length) return null;
  return plain.replace(URL_RE, (_m, raw: string) => {
    const u = raw.replace(/^['"]|['"]$/g, '');
    const s = squash(u);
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
  // CSS with a comment or an @import is not kept at all.
  if (css.includes('/*') || /@import/i.test(cssPlain(css))) return null;
  const open = splitTop(css, '{');
  if (open.length === 1) {
    const out = cleanDeclarations(css);
    return out.trim() || !css.trim() ? out : null;
  }
  // A rule: "selector { declarations }".
  if (open.length !== 2) return null;
  const [selector, rest] = open;
  const sel = cssPlain(selector);
  if (/^\s*@/.test(sel) || /[;}]/.test(sel) || !functionsAllowed(sel, CSS_SELECTOR_FUNCTIONS)) return null;
  const close = rest.lastIndexOf('}');
  if (close < 0 || rest.slice(close + 1).trim() || splitTop(rest.slice(0, close), '}').length !== 1) return null;
  return selector + '{' + cleanDeclarations(rest.slice(0, close)) + '}';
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
