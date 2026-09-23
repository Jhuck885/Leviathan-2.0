/** Flatten print text into single runs so Acrobat Edit PDF does not explode glyphs. */

function asciiText(s: string): string {
  return String(s || '')
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/[\u2192\u21d2\u2794\u279c]/g, '->')
    .replace(/[\u2190]/g, '<-')
    .replace(/[\u00a0\u202f]/g, ' ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/\u00b0/g, ' deg')
    .replace(/[\u2022\u25cf\u25e6\u25a0\u25aa\u00b7]/gi, '-')
    .replace(/[^\t\n\r\x20-\x7e]/g, ' ');
}

function flattenToText(el: Element): void {
  const text = asciiText(el.textContent || '').replace(/[ \t]+/g, ' ');
  while (el.firstChild) el.removeChild(el.firstChild);
  el.appendChild(el.ownerDocument.createTextNode(text));
}

const FLATTEN_SEL = [
  '.om-cover-line',
  '.om-cover-banner',
  '.om-cover-spacer',
  '.toc-page',
  '.toc-title',
  '.toc-num',
  '.om-attach-page',
  '.om-attach-title',
  '.om-doc-number',
  'h2.om-major-heading',
  'h3.om-sub-heading',
  'h4.om-sub-heading',
  '.om-print-thead-header span',
  '.om-cover-foot p',
  '.om-cover-top p',
].join(', ');

export function sanitizePrintForAcrobat(doc: Document): void {
  const root = doc.getElementById('om-root') || doc.body;
  if (!root) return;

  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  let node: Node | null = walker.nextNode();
  while (node) {
    nodes.push(node as Text);
    node = walker.nextNode();
  }
  nodes.forEach((t) => {
    t.nodeValue = asciiText(t.nodeValue || '');
  });

  root.querySelectorAll<HTMLElement>('.om-color, span[data-color], a.om-link, font').forEach((el) => {
    el.style.removeProperty('-webkit-text-fill-color');
    el.style.removeProperty('print-color-adjust');
    el.style.removeProperty('-webkit-print-color-adjust');
    el.style.letterSpacing = '0';
    el.style.wordSpacing = '0';
    el.style.fontKerning = 'none';
  });

  root.querySelectorAll(FLATTEN_SEL).forEach((el) => flattenToText(el));
}
