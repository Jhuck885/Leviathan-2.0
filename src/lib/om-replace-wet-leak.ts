export function isWetBoilerplate(text: string): boolean {
  const t = String(text || '');
  if (!t.trim()) return false;
  if (/Water Equipment Technologies/i.test(t)) return true;
  if (/\bWET\b.*division of Motor Controls/i.test(t)) return true;
  if (/Reverse Osmosis \(RO\) water purification systems/i.test(t)) return true;
  return false;
}
