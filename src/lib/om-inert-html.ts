// Copies of the book's HTML shown in the builder's own page (page pictures, the TOC count's
// measuring host): markup, inline styles and pictures only.

import { OM_GRID_STYLE } from './om-print-table-css';

const DROP = new Set([
  'script', 'noscript', 'template', 'iframe', 'frame', 'frameset', 'object', 'embed', 'applet', 'portal',
  'base', 'meta', 'link', 'style', 'form',
]);
const URL_ATTRS = new Set(['href', 'xlink:href', 'src', 'action', 'formaction', 'data', 'poster', 'background', 'ping', 'cite', 'longdesc', 'manifest', 'codebase', 'lowsrc', 'dynsrc']);
const SET_ATTRS = new Set(['srcset', 'imagesrcset']);

/** The one <style> the book's own HTML carries (the revision table grid). */
export function isAppStyle(el: Element): boolean {
  return el.localName.toLowerCase() === 'style' && el.attributes.length === 0 && el.textContent === OM_GRID_STYLE;
}

function squash(v: string): string {
  return v.replace(/[\u0000-\u0020\u007f-\u009f]+/g, '').toLowerCase();
}

/** A URL that may stay: not script, and data: only for pictures. */
export function isSafeUrl(v: string): boolean {
  const s = squash(v);
  if (s.startsWith('javascript:') || s.startsWith('vbscript:')) return false;
  if (s.startsWith('data:')) return /^data:image\/(png|jpe?g|gif|webp|bmp|svg\+xml|avif|x-icon)[;,]/.test(s);
  return true;
}

/** A URL inside a style attribute: same-origin paths and picture data only. */
function isSafeStyleUrl(v: string): boolean {
  const s = squash(v.replace(/^['"]|['"]$/g, ''));
  if (s.startsWith('data:')) return isSafeUrl(s);
  if (s.startsWith('//') || /^[a-z][a-z0-9+.-]*:/.test(s)) {
    if (typeof location === 'undefined' || !/^https?:/.test(s)) return false;
    try {
      return new URL(s).origin === location.origin;
    } catch {
      return false;
    }
  }
  return true;
}

const URL_RE = /url\(\s*("[^"]*"|'[^']*'|[^)"'\s]*)\s*\)/gi;

/** `css` (a style attribute or rule) with each unsafe url(...) set to none; null when it has a URL written in a way not checked here. */
export function cleanStyleText(css: string): string | null {
  const plain = css.includes('\\')
    ? css
        .replace(/\\([0-9a-f]{1,6})\s?/gi, (_, h: string) => String.fromCodePoint(Math.min(parseInt(h, 16), 0x10ffff)))
        .replace(/\\([\s\S])/g, '$1')
    : css;
  if (/image-set\s*\(|@import|expression\s*\(/i.test(plain)) return null;
  if (plain !== css) return /url\s*\(/i.test(plain) ? null : css;
  // Every url( must be one this reads.
  if ((css.match(/url\s*\(/gi) || []).length !== (css.match(URL_RE) || []).length) return null;
  return css.replace(URL_RE, (m, u: string) => (isSafeStyleUrl(u) ? m : 'none'));
}

function dropElement(el: Element): boolean {
  const name = el.localName.toLowerCase();
  if (name === 'style') return !isAppStyle(el);
  if (DROP.has(name)) return true;
  if ((name === 'set' || name === 'animate') && /href/i.test(el.getAttribute('attributeName') || '')) return true;
  return false;
}

function cleanAttributes(el: Element): void {
  Array.from(el.attributes).forEach((a) => {
    const name = a.name.toLowerCase();
    const local = a.localName.toLowerCase();
    if (name.startsWith('on') || name === 'srcdoc' || SET_ATTRS.has(name)) el.removeAttributeNode(a);
    else if ((URL_ATTRS.has(name) || local === 'href') && !isSafeUrl(a.value)) el.removeAttributeNode(a);
    else if (name === 'style') {
      const clean = cleanStyleText(a.value);
      if (clean === null) el.removeAttributeNode(a);
      else if (clean !== a.value) el.setAttribute('style', clean);
    }
  });
}

/** Cleans `node` and its subtree in place; false when `node` itself is to be left out. */
export function makeInert(node: Node): boolean {
  if (node.nodeType === 1) {
    const el = node as Element;
    if (dropElement(el)) return false;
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
