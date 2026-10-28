export type MasterNamePeer = { name: string; publishedOn?: string };

/** Append published date when two Masters in the same division share a name. */
export function masterPickerLabel(m: MasterNamePeer, peers: MasterNamePeer[]): string {
  const dup = peers.filter((x) => x.name === m.name).length > 1 && !!m.publishedOn;
  return dup ? `${m.name} · ${m.publishedOn}` : m.name;
}
