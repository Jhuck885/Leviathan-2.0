

import { stripRichMarkers } from './om-rich-text';
import type { SectionLevel } from './om-template';

export type SectionTextEntry = {
  key: string;
  major: number;
  sectionNum: string;
  title: string;
  level: SectionLevel;
  body: string;
};

export type SectionSearchHit = {
  key: string;
  major: number;
  sectionNum: string;
  title: string;
  level: SectionLevel;
  where: 'title' | 'body';
  snippet: string;
  
  matchStart: number;
  matchLength: number;
  
  matchText?: string;
};

function snippetAround(text: string, idx: number, len: number, radius = 42): string {
  const start = Math.max(0, idx - radius);
  const end = Math.min(text.length, idx + len + radius);
  let s = text.slice(start, end).replace(/\s+/g, ' ').trim();
  if (start > 0) s = '\u2026' + s;
  if (end < text.length) s = s + '\u2026';
  return s;
}

export function searchSectionText(
  entries: SectionTextEntry[],
  query: string
): SectionSearchHit[] {
  const q = query.trim();
  if (!q) return [];
  const lower = q.toLowerCase();
  const qLen = q.length;
  const hits: SectionSearchHit[] = [];

  for (const e of entries) {
    const title = e.title || '';
    const body = stripRichMarkers(e.body || '');
    let sectionHits = 0;
    const push = (hit: SectionSearchHit) => {
      hits.push(hit);
      sectionHits += 1;
    };
    const ti = title.toLowerCase().indexOf(lower);
    if (ti >= 0) {
      push({
        key: e.key,
        major: e.major,
        sectionNum: e.sectionNum,
        title: e.title,
        level: e.level,
        where: 'title',
        snippet: snippetAround(title, ti, qLen),
        matchStart: ti,
        matchLength: qLen,
        matchText: title.slice(ti, ti + qLen),
      });
    }
    let from = 0;
    const bl = body.toLowerCase();
    while (from < bl.length && sectionHits < 12 && hits.length < 400) {
      const bi = bl.indexOf(lower, from);
      if (bi < 0) break;
      push({
        key: e.key,
        major: e.major,
        sectionNum: e.sectionNum,
        title: e.title,
        level: e.level,
        where: 'body',
        snippet: snippetAround(body, bi, qLen),
        matchStart: bi,
        matchLength: qLen,
        matchText: body.slice(bi, bi + qLen),
      });
      from = bi + Math.max(qLen, 1);
    }
    if (hits.length >= 400) return hits;
  }
  return hits;
}


export function tokenizeForSpell(text: string): string[] {
  const raw = (text || '')
    .replace(/\[[^\]]*\]\([^)]+\)/g, ' ')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/[*_`#]/g, ' ');
  const words = raw.match(/[A-Za-z][A-Za-z'\-]{1,}/g) || [];
  return words;
}

const WORD_HL = 'om-search-word';

function highlightSet(): { set: (name: string, value: unknown) => void; delete: (name: string) => void } | null {
  const css = (globalThis as { CSS?: { highlights?: { set: (name: string, value: unknown) => void; delete: (name: string) => void } } }).CSS;
  return css?.highlights || null;
}

function paintRange(range: Range): void {
  const set = highlightSet();
  const Ctor = (globalThis as { Highlight?: new (...ranges: Range[]) => unknown }).Highlight;
  if (set && Ctor) {
    set.set(WORD_HL, new Ctor(range));
    return;
  }
  const sel = window.getSelection();
  if (!sel) return;
  sel.removeAllRanges();
  sel.addRange(range);
}

function clearWordHighlight(): void {
  highlightSet()?.delete(WORD_HL);
}

function textMap(root: HTMLElement): { text: string; boxes: { node: Text; start: number }[] } {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const boxes: { node: Text; start: number }[] = [];
  let text = '';
  let n: Node | null = walker.nextNode();
  while (n) {
    const node = n as Text;
    const parent = node.parentElement;
    if (parent && !parent.closest('button, select, script, style')) {
      const value = node.data || '';
      if (value) {
        boxes.push({ node, start: text.length });
        text += value;
      }
    }
    n = walker.nextNode();
  }
  return { text, boxes };
}

function rangeFor(text: string, boxes: { node: Text; start: number }[], index: number, len: number): Range | null {
  const end = index + len;
  let startNode: Text | null = null;
  let startOff = 0;
  let endNode: Text | null = null;
  let endOff = 0;
  for (let i = 0; i < boxes.length; i++) {
    const box = boxes[i];
    const next = i + 1 < boxes.length ? boxes[i + 1].start : text.length;
    if (!startNode && index >= box.start && index < next) {
      startNode = box.node;
      startOff = index - box.start;
    }
    if (end > box.start && end <= next) {
      endNode = box.node;
      endOff = end - box.start;
    }
    if (startNode && endNode) break;
  }
  if (!startNode || !endNode) return null;
  try {
    const range = document.createRange();
    range.setStart(startNode, Math.min(startOff, startNode.data.length));
    range.setEnd(endNode, Math.min(endOff, endNode.data.length));
    return range;
  } catch {
    return null;
  }
}

function findNeedle(root: HTMLElement, needle: string, preferStart: number): Range | null {
  const n = needle.toLowerCase();
  if (!n) return null;
  const { text, boxes } = textMap(root);
  const lower = text.toLowerCase();
  if (lower.slice(preferStart, preferStart + n.length) === n) {
    return rangeFor(text, boxes, preferStart, n.length);
  }
  let best = -1;
  let from = 0;
  while (from < lower.length) {
    const i = lower.indexOf(n, from);
    if (i < 0) break;
    if (best < 0 || Math.abs(i - preferStart) < Math.abs(best - preferStart)) best = i;
    from = i + Math.max(n.length, 1);
  }
  if (best < 0) return null;
  return rangeFor(text, boxes, best, n.length);
}

function selectField(el: HTMLInputElement | HTMLTextAreaElement, needle: string): boolean {
  const value = el.value || '';
  const i = value.toLowerCase().indexOf(needle.toLowerCase());
  if (i < 0) return false;
  el.focus({ preventScroll: true });
  try {
    el.setSelectionRange(i, i + needle.length);
  } catch {
    
  }
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  return true;
}

export function clearSearchHighlight(): void {
  if (typeof document === 'undefined') return;
  document.querySelectorAll('.om-search-hit').forEach((el) => {
    el.classList.remove('om-search-hit');
  });
  clearWordHighlight();
}


// One jump outline at a time; its own class, so a search highlight is never cleared by it.
let flashing: { el: HTMLElement; margin: string; timer: number } | null = null;

function endFlash(): void {
  if (!flashing) return;
  window.clearTimeout(flashing.timer);
  flashing.el.classList.remove('om-xref-hit');
  flashing.el.style.scrollMarginTop = flashing.margin;
  flashing = null;
}

/** Gap left between the sticky chrome and a section that a jump lands. */
export const STICKY_JUMP_GAP_PX = 8;

/**
 * Where a jumped-to section should land: the bottom edge of the sticky document strip (which sits under
 * the app header), or of the header when there is no strip, plus a small gap. Falls back to 64px.
 */
export function stickyTopOffset(): number {
  const bottom = stickyChromeBottom();
  return bottom > 0 ? Math.ceil(bottom) + STICKY_JUMP_GAP_PX : 64;
}

/**
 * Where the bottom of the sticky document strip (or of the header when there is no strip) sits
 * once it is pinned, 0 if none. A sticky strip still in the flow (at the top of the page on a
 * phone, under a header that scrolls away) measures from its sticky top, not from where it is now.
 */
function stickyChromeBottom(): number {
  if (typeof document === 'undefined') return 0;
  const chrome = document.getElementById('om-doc-strip') || document.querySelector('header');
  if (!chrome) return 0;
  const r = chrome.getBoundingClientRect();
  const cs = getComputedStyle(chrome);
  const top = parseFloat(cs.top);
  return cs.position === 'sticky' && Number.isFinite(top) ? top + r.height : r.bottom;
}

/** The dark bar over a canvas major's card, when `el` is the first section in that card. */
function majorBarOf(el: HTMLElement): HTMLElement | null {
  const card = el.closest('[data-om-major]');
  if (!card || card.querySelector('[id^="om-sec-"]') !== el) return null;
  const bar = card.querySelector(':scope > [data-om-major-bar]');
  return bar instanceof HTMLElement ? bar : null;
}

/**
 * Scrolls the first canvas section om-sec-<key> found into view and outlines it briefly. With
 * outline: false it only scrolls (the navigation pane's heading and page clicks). With bar: true, a
 * major's own section lands its card's "Section n" bar under the strip instead (level-1 heading jumps).
 */
export function flashCanvasSection(keys: string[], ms = 3000, opts: { outline?: boolean; bar?: boolean } = {}): boolean {
  if (typeof document === 'undefined') return false;
  const el = keys.map((k) => document.getElementById('om-sec-' + k)).find(Boolean);
  if (!el) return false;
  // A repeat jump restores the previous outline first, so its timer and margin cannot leak.
  endFlash();
  // Lands the section heading below the sticky app header and document strip.
  const margin = el.style.scrollMarginTop;
  const bar = opts.bar ? majorBarOf(el) : null;
  if (bar) {
    // Whole pixels down to the bar, so it lands 8px (plus under a pixel) under the strip, never less.
    const bottom = stickyChromeBottom();
    const y = window.scrollY + bar.getBoundingClientRect().top - (bottom > 0 ? bottom + STICKY_JUMP_GAP_PX : 64);
    window.scrollTo({ top: Math.max(0, Math.floor(y)), behavior: 'smooth' });
  } else {
    el.style.scrollMarginTop = stickyTopOffset() + 'px';
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  if (opts.outline !== false) el.classList.add('om-xref-hit');
  flashing = { el, margin, timer: window.setTimeout(endFlash, ms) };
  return true;
}

export function applySearchHighlight(hit: SectionSearchHit): void {
  if (typeof document === 'undefined') return;

  clearSearchHighlight();

  const root = document.getElementById('om-sec-' + hit.key);
  if (!root) return;

  root.classList.add('om-search-hit');
  const needle = hit.matchText || '';

  // A template major's title is on its bar, which sits above the section's block (#om-sec-*).
  const bar = [...document.querySelectorAll('[data-om-bar-for]')].find((el) => el.getAttribute('data-om-bar-for') === hit.key) || null;
  if (hit.where === 'title' && bar) bar.classList.add('om-search-hit');

  if (hit.where === 'title' && needle) {
    const heading = bar?.querySelector('h2') || root.querySelector<HTMLElement>('[data-om-section-row] h2') || root.querySelector('label');
    const range = (heading && findNeedle(heading, needle, hit.matchStart)) || findNeedle(root, needle, hit.matchStart);
    if (range) {
      paintRange(range);
      (range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement)?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
      return;
    }
  }

  if (hit.where === 'body' && needle) {
    const editor = root.querySelector('[contenteditable="true"]');
    if (editor instanceof HTMLElement && hit.matchStart <= (editor.textContent || '').length) {
      const range = findNeedle(editor, needle, hit.matchStart);
      if (range) {
        paintRange(range);
        (range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement)?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
        return;
      }
    }
    const fields = root.querySelectorAll('textarea, td input, th input');
    for (const el of fields) {
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
        if (selectField(el, needle)) return;
      }
    }
  }

  root.scrollIntoView({ behavior: 'smooth', block: 'center' });
}
