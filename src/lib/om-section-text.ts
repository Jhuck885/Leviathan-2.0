/**
 * Level 1 / 2 / 3 text corpus for O&M Search and Spell Check.
 * Body sections only — not cover, TOC chrome, or pack attachment rows.
 */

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
  const hits: SectionSearchHit[] = [];

  for (const e of entries) {
    const title = e.title || '';
    const body = e.body || '';
    const ti = title.toLowerCase().indexOf(lower);
    if (ti >= 0) {
      hits.push({
        key: e.key,
        major: e.major,
        sectionNum: e.sectionNum,
        title: e.title,
        level: e.level,
        where: 'title',
        snippet: snippetAround(title, ti, q.length),
      });
    }
    let from = 0;
    const bl = body.toLowerCase();
    while (from < bl.length) {
      const bi = bl.indexOf(lower, from);
      if (bi < 0) break;
      hits.push({
        key: e.key,
        major: e.major,
        sectionNum: e.sectionNum,
        title: e.title,
        level: e.level,
        where: 'body',
        snippet: snippetAround(body, bi, q.length),
      });
      from = bi + Math.max(q.length, 1);
      if (hits.length > 200) return hits;
    }
  }
  return hits;
}

/** Rough token list for spell-check review (skips URLs, numbers, markdown markers). */
export function tokenizeForSpell(text: string): string[] {
  const raw = (text || '')
    .replace(/\[[^\]]*\]\([^)]+\)/g, ' ') // markdown links
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/[*_`#]/g, ' ');
  const words = raw.match(/[A-Za-z][A-Za-z'\-]{1,}/g) || [];
  return words;
}
