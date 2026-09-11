/** Make Chrome print text closer to a single editable run for Acrobat Edit PDF. */

function asciiText(s: string): string {
  return String(s || '')
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/[\u00a0\u202f]/g, ' ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\u2026/g, '...');
}

function flattenToText(el: Element): void {
  const text = asciiText(el.textContent || '');
  while (el.firstChild) el.removeChild(el.firstChild);
  el.appendChild(el.ownerDocument.createTextNode(text));
}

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
  });

  root
    .querySelectorAll(
      '.om-cover-line, .om-cover-banner, .toc-page, .toc-title, .om-attach-page, .om-doc-number'
    )
    .forEach((el) => flattenToText(el));
}
