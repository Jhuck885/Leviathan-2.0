/** Per-major grid-table captions: Table 1-1, Table 1-2, Table 2-1 … */

import { type MediaMap, type SectionTable, getMedia } from './om-media';

export function isGridTable(t: SectionTable): boolean {
  return (t.variant || 'grid') === 'grid';
}

export function formatTableNumber(major: number, index: number): string {
  return `Table ${major}-${index}`;
}

const TABLE_PREFIX_RE = /^table\s+\d+\s*[-–—]\s*\d+\b/i;

export function stripTableNumberPrefix(title: string): string {
  const t = (title || '').trim();
  const m = t.match(TABLE_PREFIX_RE);
  if (!m) return t;
  return t.slice(m[0].length).replace(/^\s*[-–—:]\s*/, '').trim();
}

export function applyTableNumber(title: string, major: number, index: number): string {
  const rest = stripTableNumberPrefix(title);
  const num = formatTableNumber(major, index);
  return rest ? `${num} – ${rest}` : num;
}

export function mediaKeysForMajor(
  major: number,
  fixedIds: string[],
  customByMajor: Record<number, { id: string }[]>,
  extraKeys: string[] = []
): string[] {
  const keys: string[] = [];
  const seen = new Set<string>();
  const push = (k: string) => {
    if (!k || seen.has(k)) return;
    seen.add(k);
    keys.push(k);
  };
  fixedIds
    .filter((id) => id === 's' + major || id.startsWith('s' + major + '_'))
    .forEach(push);
  (customByMajor[major] || []).forEach((s) => push(s.id));
  extraKeys.forEach(push);
  return keys;
}

export function countGridTables(map: MediaMap, keys: string[]): number {
  let n = 0;
  keys.forEach((k) => {
    (getMedia(map, k).tables || []).forEach((t) => {
      if (isGridTable(t)) n += 1;
    });
  });
  return n;
}

export function nextTableCaption(major: number, map: MediaMap, keys: string[]): string {
  return formatTableNumber(major, countGridTables(map, keys) + 1);
}

export function majorFromMediaKey(
  key: string,
  customByMajor: Record<number, { id: string }[]>
): number | null {
  const m = /^s(\d+)(?:_|$)/.exec(key);
  if (m) return parseInt(m[1], 10);
  for (const [maj, list] of Object.entries(customByMajor)) {
    if ((list || []).some((s) => s.id === key)) return parseInt(maj, 10);
  }
  return null;
}

export function nextTableCaptionForMajor(
  major: number,
  mediaMap: MediaMap,
  customSections: { id: string }[],
  fieldId?: string
): string {
  const keys = mediaKeysForMajor(
    major,
    Object.keys(mediaMap),
    { [major]: customSections },
    fieldId ? [fieldId] : []
  );
  return nextTableCaption(major, mediaMap, keys);
}

export function buildTableCaptionMap(
  mediaMap: MediaMap,
  orderedKeys: string[],
  customByMajor: Record<number, { id: string }[]>
): Map<string, string> {
  const counters = new Map<number, number>();
  const out = new Map<string, string>();
  orderedKeys.forEach((sectionKey) => {
    const major = majorFromMediaKey(sectionKey, customByMajor);
    if (!major) return;
    (getMedia(mediaMap, sectionKey).tables || []).forEach((tbl) => {
      if (!isGridTable(tbl)) return;
      const next = (counters.get(major) || 0) + 1;
      counters.set(major, next);
      out.set(`${sectionKey}::${tbl.id}`, applyTableNumber(tbl.title || '', major, next));
    });
  });
  return out;
}
