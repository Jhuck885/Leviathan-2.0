/**
 * The document strip keeps a book's revision in view at any width (Designer S4 on #227): the number
 * is shown as a head that may truncate and a revision tail ("–REV0.2") that never does.
 */
export function splitRevisionTail(shown: string): { head: string; tail: string } {
  const s = String(shown || '');
  const m = s.match(/([\u2013\u2014-]\s*REV[\w.]*)$/i);
  if (!m || m.index === undefined || m.index === 0) return { head: s, tail: '' };
  return { head: s.slice(0, m.index), tail: m[1] };
}
