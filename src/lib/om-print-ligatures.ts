/**
 * Pasted text from older PDF/Word manuals can carry single-character ligatures (U+FB00-U+FB06).
 * The print sanitizer turns any character outside its allowed set into a space, so "differential"
 * printed as "di erential". Spell them out as plain letters before that rule runs.
 */
const LIGATURES: Record<string, string> = {
  '\uFB00': 'ff',
  '\uFB01': 'fi',
  '\uFB02': 'fl',
  '\uFB03': 'ffi',
  '\uFB04': 'ffl',
  '\uFB05': 'st',
  '\uFB06': 'st',
};

const LIGATURE_RE = /[\uFB00-\uFB06]/g;

export function normalizePrintLigatures(text: string): string {
  return String(text || '').replace(LIGATURE_RE, (c) => LIGATURES[c]);
}
