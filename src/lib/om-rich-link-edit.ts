import { linkDisplayText, safeLinkHref } from './om-rich-text';

function linkOwning(root: HTMLElement, node: Node | null): HTMLAnchorElement | null {
  if (!node) return null;
  const el = node.nodeType === 1 ? (node as Element) : node.parentElement;
  const a = el?.closest?.('a') as HTMLAnchorElement | null | undefined;
  return a && root.contains(a) ? a : null;
}

export function linkAtRange(root: HTMLElement, range: Range): HTMLAnchorElement | null {
  const hit = linkOwning(root, range.startContainer) || linkOwning(root, range.endContainer);
  if (hit) return hit;
  if (range.collapsed) return null;
  return [...root.querySelectorAll('a')].find((a) => range.intersectsNode(a)) || null;
}

export function createLink(doc: Document, url: string, label: string): HTMLAnchorElement | null {
  const href = safeLinkHref(url);
  if (!href) return null;
  const a = doc.createElement('a');
  a.className = 'om-link';
  a.setAttribute('href', href);
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.style.color = '#1565A3';
  a.style.fontWeight = '700';
  a.style.textDecoration = 'underline';
  // Stored as the reader sees it: a label typed or defaulted as `mailto:…` is kept as the address.
  a.textContent = linkDisplayText(label);
  return a;
}

export function updateLink(a: HTMLAnchorElement, url: string, text?: string | null): boolean {
  const href = safeLinkHref(url);
  if (!href) return false;
  a.setAttribute('href', href);
  const shown = text == null ? null : linkDisplayText(text);
  if (shown != null && shown.trim() && shown !== (a.textContent || '')) a.textContent = shown;
  return true;
}

export function unlinkKeepText(a: HTMLAnchorElement): void {
  const parent = a.parentNode;
  if (!parent) return;
  while (a.firstChild) parent.insertBefore(a.firstChild, a);
  parent.removeChild(a);
}
