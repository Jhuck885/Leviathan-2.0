import { OM_SYMBOLS } from './om-symbols';
import { applyHeaderDocNumberBreaks } from './om-unnumbered';
import { normalizePrintLigatures } from './om-print-ligatures';

/** Non-ASCII characters offered by the editor's Symbol menu; they print as shown. */
export const PRINT_SYMBOL_CHARS: readonly string[] = Array.from(
  new Set(OM_SYMBOLS.flatMap((s) => Array.from(s.value)).filter((c) => c.charCodeAt(0) > 0x7e))
);

/** Escapes the characters that are special inside a regex character class. */
export const escapeClassChar = (c: string) => c.replace(/[\\\]\[^-]/g, '\\$&');

const SYMBOL_SPLIT_RE = new RegExp(`([${PRINT_SYMBOL_CHARS.map(escapeClassChar).join('')}])`, 'u');

/** Print text: Symbol-menu characters are kept, everything else goes through the ASCII rule. */
export function printText(s: string): string {
  return normalizePrintLigatures(String(s || ''))
    .split(SYMBOL_SPLIT_RE)
    .map((part, i) => (i % 2 ? part : asciiText(part)))
    .join('');
}

function asciiText(s: string): string {
  return String(s || '')
    .replace(/[\u2013\u2014\u2212]/g, '-')
    // \u2192 and \u2190 are Symbol-menu characters and never reach this rule; these arrows still do.
    .replace(/[\u21d2\u2794\u279c]/g, '->')
    .replace(/[\u00a0\u202f]/g, ' ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/[^\t\n\r\x20-\x7e\u2022\u00B7\u25E6\u25CB\u25CF\u25AA\u25A0]/g, ' ');
}

function flattenToText(el: Element): void {
  const text = printText(el.textContent || '').replace(/[ \t]+/g, ' ');
  // Cross-reference targets (empty spans) stay, so internal links keep their destination.
  const anchors = [...el.querySelectorAll('span[id^="om-x-"]')];
  while (el.firstChild) el.removeChild(el.firstChild);
  anchors.forEach((a) => el.appendChild(a));
  el.appendChild(el.ownerDocument.createTextNode(text));
}

const FLATTEN_SEL = [
  '.om-cover-line',
  '.om-cover-banner',
  '.om-cover-spacer',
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
    t.nodeValue = printText(t.nodeValue || '');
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
  // Flatten drops <wbr>; put hyphen breaks back so a long header number wraps at a hyphen.
  root.querySelectorAll('.om-doc-number').forEach((el) => applyHeaderDocNumberBreaks(el));
}
