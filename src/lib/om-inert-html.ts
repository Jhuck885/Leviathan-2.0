// Copies of the book's HTML shown in the builder's own page (page pictures, the TOC count's
// measuring host): markup and styles only.

const DROP = new Set(['script', 'iframe', 'frame', 'frameset', 'object', 'embed', 'applet', 'base', 'portal']);
const URL_ATTRS = new Set(['href', 'xlink:href', 'src', 'action', 'formaction', 'data', 'poster', 'background', 'srcdoc']);

function isScriptUrl(v: string): boolean {
  const s = v.replace(/[\u0000-\u0020\u007f-\u009f]+/g, '').toLowerCase();
  return s.startsWith('javascript:') || s.startsWith('vbscript:');
}

function dropElement(el: Element): boolean {
  const name = el.localName.toLowerCase();
  if (DROP.has(name)) return true;
  if (name === 'meta' && el.hasAttribute('http-equiv')) return true;
  if ((name === 'set' || name === 'animate') && /href/i.test(el.getAttribute('attributeName') || '')) return true;
  return false;
}

function cleanAttributes(el: Element): void {
  Array.from(el.attributes).forEach((a) => {
    const name = a.name.toLowerCase();
    if (name.startsWith('on') || name === 'srcdoc' || (URL_ATTRS.has(name) && isScriptUrl(a.value))) el.removeAttributeNode(a);
    else if (a.localName.toLowerCase() === 'href' && isScriptUrl(a.value)) el.removeAttributeNode(a);
  });
}

/** Cleans `node` and its subtree in place; false when `node` itself is to be left out. */
export function makeInert(node: Node): boolean {
  if (node.nodeType === 1) {
    const el = node as Element;
    if (dropElement(el)) return false;
    cleanAttributes(el);
    if (el.localName.toLowerCase() === 'template') makeInert((el as HTMLTemplateElement).content);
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
