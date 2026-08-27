export function isWetBoilerplate(text: string): boolean {
  const t = String(text || '');
  if (!t.trim()) return false;
  if (/Water Equipment Technologies/i.test(t)) return true;
  if (/\bWET\b.*division of Motor Controls/i.test(t)) return true;
  if (/Reverse Osmosis \(RO\) water purification systems/i.test(t)) return true;
  if (/MMF\s+FILTER/i.test(t)) return true;
  if (/FILTER MEDIA MAINTENANCE/i.test(t)) return true;
  if (/FLTR\s*MAINT/i.test(t)) return true;
  return false;
}

export function isStaleWetProjectPhrase(text: string): boolean {
  const t = String(text || '').trim();
  if (!t) return false;
  if (/MMF/i.test(t)) return true;
  if (/FILTER MEDIA/i.test(t)) return true;
  if (/FLTR\s*MAINT/i.test(t)) return true;
  if (/^WET\b/i.test(t)) return true;
  if (/SWRO|PX\s*\+|RO\s*\+|UF\s*\+/i.test(t) && /MAINT/i.test(t)) return true;
  return false;
}
