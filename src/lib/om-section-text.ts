/**
 * Search and spell corpus for the open book.
 * Titles, body, tables, captions, and alerts. Not text inside PDF images.
 */

import { stripRichMarkers } from './om-rich-text';

export type SectionTextEntry = {
  key: string;
  major: number;
  sectionNum: string;
  title: string;
  level: 1 | 2 | 3;
  body: string;
};

export type SectionSearchHit = {
  key: string;
  major: number;
  sectionNum: string;
  title: string;
  level: 1 | 2 | 3;
  where: 'title' | 'body';
  snippet: string;
  /** Character offset of the match in title or body */
  matchStart: number;
  matchLength: number;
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
      });
      from = bi + Math.max(qLen, 1);
    }
    if (hits.length >= 400) return hits;
  }
  return hits;
}

/** Rough token list for spell-check review (skips URLs, numbers, markdown markers). */
export function tokenizeForSpell(text: string): string[] {
  const raw = (text || '')
    .replace(/\[[^\]]*\]\([^)]+\)/g, ' ')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/[*_`#]/g, ' ');
  const words = raw.match(/[A-Za-z][A-Za-z'\-]{1,}/g) || [];
  return words;
}

export function clearSearchHighlight(): void {
  if (typeof document === 'undefined') return;
  document.querySelectorAll('.om-search-hit').forEach((el) => {
    el.classList.remove('om-search-hit');
  });
}

/** Clear previous search highlights and apply to the hit section + select match in textarea. */
export function applySearchHighlight(hit: SectionSearchHit): void {
  if (typeof document === 'undefined') return;

  clearSearchHighlight();

  const root = document.getElementById('om-sec-' + hit.key);
  if (!root) return;

  root.classList.add('om-search-hit');
  root.scrollIntoView({ behavior: 'smooth', block: 'center' });

  if (hit.where === 'body') {
    const ta = root.querySelector('textarea');
    if (ta instanceof HTMLTextAreaElement) {
      const start = hit.matchStart;
      const end = hit.matchStart + hit.matchLength;
      ta.focus({ preventScroll: true });
      try {
        ta.setSelectionRange(start, end);
      } catch {
        /* ignore */
      }
      try {
        const before = ta.value.slice(0, start);
        const lines = before.split('\n').length;
        const style = window.getComputedStyle(ta);
        const lineHeight = parseFloat(style.lineHeight) || 18;
        const pad = parseFloat(style.paddingTop) || 0;
        ta.scrollTop = Math.max(0, (lines - 2) * lineHeight - pad);
      } catch {
        /* ignore */
      }
    }
  }
}
