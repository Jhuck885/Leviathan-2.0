/** A full page that is not a numbered section: placed at the front, or before or after a section. */
export function isSoloPage(s: {
  page?: boolean;
  sectionNum?: string;
  insertAfter?: string;
  id?: string;
}): boolean {
  if (s.page) return true;
  if (String(s.insertAfter || '') === 'front') return true;
  if (String(s.id || '').startsWith('pg')) return true;
  const num = String(s.sectionNum || '');
  return num === '0' || num === '0.0';
}
