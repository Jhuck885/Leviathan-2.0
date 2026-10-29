export type MasterNamePeer = {
  name: string;
  publishedOn?: string;
  /** Stable id (e.g. masterNumber) used when date also collides. */
  id?: string;
};

/** Last 6 alnum chars of id — stable, short, collision-resistant enough for picker. */
export function shortMasterId(id: string | undefined): string {
  const cleaned = String(id || '').replace(/[^A-Za-z0-9]/g, '');
  if (cleaned.length >= 6) return cleaned.slice(-6);
  return cleaned || '';
}

/**
 * Picker label for a Master among peers in the same division.
 * Unique name → name only.
 * Name collision → `name · YYYY-MM-DD` when publishedOn is set.
 * Same-day or empty publishedOn still colliding → append `·` + short id.
 */
export function masterPickerLabel(m: MasterNamePeer, peers: MasterNamePeer[]): string {
  const sameName = peers.filter((x) => x.name === m.name);
  if (sameName.length <= 1) return m.name;

  const dateOf = (x: MasterNamePeer) => String(x.publishedOn || '').trim();
  const baseOf = (x: MasterNamePeer) => {
    const d = dateOf(x);
    return d ? `${x.name} · ${d}` : x.name;
  };

  const base = baseOf(m);
  const sameBase = sameName.filter((x) => baseOf(x) === base);
  if (sameBase.length <= 1) return base;

  const sid = shortMasterId(m.id);
  if (!sid) return base;
  return `${base} · ${sid}`;
}
