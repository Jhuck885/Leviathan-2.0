// Navigation pane (Word-style): flag, outline tree, search-hit order and keyboard helpers.
// Pure functions only; the pane component is src/components/OmNavPane.tsx.

import type { XrefTarget } from './om-xref';
import type { SectionSearchHit } from './om-section-text';
import { compareSectionNums, displaySectionNum } from './om-section-numbering';
import { fieldIdFromSectionNum } from './om-parent-body';

// ---- Feature flag (default off) ----
// OM_NAV_PANE_ENABLED is the flag: flip it to true in code to turn the pane on for everyone.
// For review while it is off, ?navpane=1 turns it on in one browser (remembered in localStorage)
// and ?navpane=0 turns that browser override off again.
export const OM_NAV_PANE_ENABLED = false;
export const NAV_PANE_FLAG_KEY = 'mci_om_nav_pane';

type KV = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function navPaneFlagOn(enabled: boolean, storage?: KV | null, search?: string): boolean {
  const param = search ? new URLSearchParams(search).get('navpane') : null;
  try {
    if (param === '1') storage?.setItem(NAV_PANE_FLAG_KEY, '1');
    if (param === '0') storage?.removeItem(NAV_PANE_FLAG_KEY);
  } catch {
    // No storage: the URL still decides for this page.
  }
  if (param === '0') return false;
  if (param === '1') return true;
  if (enabled) return true;
  try {
    return storage?.getItem(NAV_PANE_FLAG_KEY) === '1';
  } catch {
    return false;
  }
}

// ---- Pane width and layout mode ----
export const NAV_W_MIN = 240;
export const NAV_W_MAX = 400;
export const NAV_W_DEFAULT = 280;
export const NAV_W_STEP = 16;

export function clampNavWidth(w: number): number {
  if (!Number.isFinite(w)) return NAV_W_DEFAULT;
  return Math.min(NAV_W_MAX, Math.max(NAV_W_MIN, Math.round(w)));
}

/** docked from 1024px (canvas narrows), overlay 768-1023px, drawer on phones. */
export type NavPaneMode = 'docked' | 'overlay' | 'drawer';
export function navPaneMode(viewportWidth: number): NavPaneMode {
  if (viewportWidth >= 1024) return 'docked';
  if (viewportWidth >= 768) return 'overlay';
  return 'drawer';
}

/** Open by default at 1280px and up, closed below; a remembered choice wins when docked. */
export function navPaneInitiallyOpen(viewportWidth: number, remembered: string | null): boolean {
  if (navPaneMode(viewportWidth) !== 'docked') return false;
  if (remembered === '1') return true;
  if (remembered === '0') return false;
  return viewportWidth >= 1280;
}

// ---- Headings outline ----
export type NavNode = {
  id: string;
  num: string;
  title: string;
  level: number;
  label: string;
  children: NavNode[];
  parentId: string | null;
};

/** Row text: the document's own number and title ("2.1.2 MMF Filter Tanks", majors "3.0 Installation"). */
export function headingLabel(t: Pick<XrefTarget, 'num' | 'title'>): string {
  const num = displaySectionNum(t.num);
  const title = String(t.title || '').trim();
  return title ? `${num} ${title}` : num;
}

/** Nests the visible sections (already in document order) by level: each row hangs under the last shallower row. */
export function buildHeadingTree(targets: XrefTarget[]): NavNode[] {
  const roots: NavNode[] = [];
  const stack: NavNode[] = [];
  for (const t of targets) {
    const node: NavNode = {
      id: t.id,
      num: t.num,
      title: t.title,
      level: t.level,
      label: headingLabel(t),
      children: [],
      parentId: null,
    };
    while (stack.length && stack[stack.length - 1].level >= node.level) stack.pop();
    const parent = stack[stack.length - 1];
    if (parent) {
      node.parentId = parent.id;
      parent.children.push(node);
    } else roots.push(node);
    stack.push(node);
  }
  return roots;
}

export type NavRow = { node: NavNode; depth: number };

/** Rows on screen, top to bottom, skipping the children of collapsed rows. */
export function visibleRows(tree: NavNode[], collapsed: ReadonlySet<string>): NavRow[] {
  const out: NavRow[] = [];
  const walk = (nodes: NavNode[], depth: number) => {
    nodes.forEach((n) => {
      out.push({ node: n, depth });
      if (n.children.length && !collapsed.has(n.id)) walk(n.children, depth + 1);
    });
  };
  walk(tree, 0);
  return out;
}

export function parentIds(tree: NavNode[]): string[] {
  const out: string[] = [];
  const walk = (nodes: NavNode[]) =>
    nodes.forEach((n) => {
      if (n.children.length) {
        out.push(n.id);
        walk(n.children);
      }
    });
  walk(tree);
  return out;
}

/** Ancestors of a row, nearest first. */
export function ancestorsOf(tree: NavNode[], id: string): string[] {
  const parentOf = new Map<string, string | null>();
  const walk = (nodes: NavNode[]) =>
    nodes.forEach((n) => {
      parentOf.set(n.id, n.parentId);
      walk(n.children);
    });
  walk(tree);
  const out: string[] = [];
  let p = parentOf.get(id) ?? null;
  while (p) {
    out.push(p);
    p = parentOf.get(p) ?? null;
  }
  return out;
}

export type TreeKeyResult =
  | { focus: string }
  | { expand: string }
  | { collapse: string }
  | { go: string }
  | null;

/** WAI-ARIA tree keys: Up/Down move, Right expands or steps in, Left collapses or steps out, Enter goes, Home/End. */
export function treeKey(key: string, rows: NavRow[], focusedId: string, collapsed: ReadonlySet<string>): TreeKeyResult {
  const i = rows.findIndex((r) => r.node.id === focusedId);
  if (i < 0) return rows.length ? { focus: rows[0].node.id } : null;
  const node = rows[i].node;
  switch (key) {
    case 'ArrowDown':
      return i + 1 < rows.length ? { focus: rows[i + 1].node.id } : null;
    case 'ArrowUp':
      return i > 0 ? { focus: rows[i - 1].node.id } : null;
    case 'Home':
      return { focus: rows[0].node.id };
    case 'End':
      return { focus: rows[rows.length - 1].node.id };
    case 'ArrowRight':
      if (!node.children.length) return null;
      return collapsed.has(node.id) ? { expand: node.id } : { focus: node.children[0].id };
    case 'ArrowLeft':
      if (node.children.length && !collapsed.has(node.id)) return { collapse: node.id };
      return node.parentId ? { focus: node.parentId } : null;
    case 'Enter':
      return { go: node.id };
    default:
      return null;
  }
}

/** Canvas element for a heading row (om-sec-<key>); a template parent heading uses its parent body slot. */
export function canvasKeyFor(id: string): string {
  return id.startsWith('parent:') ? fieldIdFromSectionNum(id.slice('parent:'.length)) : id;
}

/**
 * The section in view: the last row whose canvas element starts above the line (just under
 * the sticky chrome). Rows not on the canvas (collapsed majors) are skipped.
 */
export function currentHeadingId(ids: string[], topOf: (id: string) => number | null, line: number): string | null {
  let current: string | null = null;
  let firstShown: string | null = null;
  for (const id of ids) {
    const top = topOf(id);
    if (top === null) continue;
    if (!firstShown) firstShown = id;
    if (top <= line) current = id;
  }
  return current || firstShown;
}

// ---- Results ----
function rankOf(hit: Pick<SectionSearchHit, 'key'>): number {
  if (hit.key === 'cover') return 0;
  if (hit.key === 'revision') return 1;
  return 2;
}

/** Search hits in document order (cover, revision history, then by section number); hits in one section keep their order. */
export function hitsInDocumentOrder(hits: SectionSearchHit[]): SectionSearchHit[] {
  return hits
    .map((h, i) => ({ h, i }))
    .sort((a, b) => {
      const r = rankOf(a.h) - rankOf(b.h);
      if (r) return r;
      if (rankOf(a.h) < 2) return a.i - b.i;
      return compareSectionNums(a.h.sectionNum, b.h.sectionNum) || a.i - b.i;
    })
    .map((x) => x.h);
}

/** The heading line over a hit ("2.1.6 Media"); a section with no title of its own shows its number. */
export function hitHeading(hit: Pick<SectionSearchHit, 'key' | 'sectionNum' | 'title'>): string {
  if (hit.key === 'cover' || hit.key === 'revision') return hit.title;
  const title = String(hit.title || '').trim();
  const num = String(hit.sectionNum || '').trim();
  if (!title || title === num) return num;
  return `${num} ${title}`;
}

/** Splits a snippet around the match so the match can be set in semibold (case-insensitive, nearest the middle). */
export function splitSnippet(snippet: string, needle: string): { before: string; match: string; after: string } {
  const n = String(needle || '').trim().toLowerCase();
  if (!n) return { before: snippet, match: '', after: '' };
  const lower = snippet.toLowerCase();
  const mid = snippet.length / 2;
  let best = -1;
  let from = 0;
  while (from <= lower.length) {
    const i = lower.indexOf(n, from);
    if (i < 0) break;
    if (best < 0 || Math.abs(i + n.length / 2 - mid) < Math.abs(best + n.length / 2 - mid)) best = i;
    from = i + Math.max(n.length, 1);
  }
  if (best < 0) return { before: snippet, match: '', after: '' };
  return { before: snippet.slice(0, best), match: snippet.slice(best, best + n.length), after: snippet.slice(best + n.length) };
}

/** Next / previous result, wrapping like the bar's ↑ ↓. */
export function stepResult(index: number, count: number, dir: 1 | -1): number {
  if (count <= 0) return 0;
  return (((index + dir) % count) + count) % count;
}
