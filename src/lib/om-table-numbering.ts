

import { type MediaMap, type SectionTable, getMedia, ensureBlockOrder } from './om-media';

export function isGridTable(t: SectionTable): boolean {
  return (t.variant || 'grid') === 'grid';
}

/** Grid tables take a "Table M-N" number unless they are set not to. */
export function isNumberedTable(t: SectionTable): boolean {
  return isGridTable(t) && t.numbered !== false;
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
      if (isNumberedTable(t)) n += 1;
    });
  });
  return n;
}

export function nextTableCaption(major: number, map: MediaMap, keys: string[]): string {
  return formatTableNumber(major, countGridTables(map, keys) + 1);
}

/** Shown major for a media key after renumber (overrides), not the template id digit. */
export function majorFromMediaKey(
  key: string,
  customByMajor: Record<number, { id: string }[]>,
  numberOverrides?: Record<string, string>
): number | null {
  for (const [maj, list] of Object.entries(customByMajor)) {
    const hit = (list || []).find((s) => s.id === key) as { id: string; sectionNum?: string } | undefined;
    if (!hit) continue;
    const fromNum = parseInt(String(hit.sectionNum || '').split('.')[0], 10);
    if (Number.isFinite(fromNum) && fromNum > 0) return fromNum;
    return parseInt(maj, 10);
  }
  const m = /^s(\d+)(?:_|$)/.exec(key);
  if (!m) return null;
  const templateMajor = parseInt(m[1], 10);
  const majorId = 's' + templateMajor;
  const raw =
    (numberOverrides?.[key] || '').trim() ||
    (numberOverrides?.[majorId] || '').trim();
  if (raw) {
    const shown = parseInt(raw.split('.')[0], 10);
    if (Number.isFinite(shown) && shown > 0) return shown;
  }
  return templateMajor;
}

export function nextTableCaptionForMajor(
  major: number,
  mediaMap: MediaMap,
  customSections: { id: string }[],
  fieldId?: string,
  /** Shown major after renumber; caption uses this while keys still use template/bucket major. */
  shownMajor?: number
): string {
  const keys = mediaKeysForMajor(
    major,
    Object.keys(mediaMap),
    { [major]: customSections },
    fieldId ? [fieldId] : []
  );
  const captionMajor = shownMajor && shownMajor > 0 ? shownMajor : major;
  return nextTableCaption(captionMajor, mediaMap, keys);
}


/**
 * Tables in PRINT order for M-N numbering: ensureBlockOrder table refs (matches
 * renderMediaHtml). When blockOrder matches tables[] this is byte-identical to
 * walking tables[]. Does not mutate tables[] / titles.
 */
export function tablesInPrintOrder(m: Parameters<typeof ensureBlockOrder>[0] | undefined): SectionTable[] {
  if (!m) return [];
  const tables = ((m as { tables?: SectionTable[] }).tables || []).filter((t): t is SectionTable => !!t && !!t.id);
  if (!tables.length) return [];
  const byId = new Map(tables.map((t) => [t.id, t]));
  const order = ensureBlockOrder(m).filter((ref) => ref.kind === 'table');
  const out: SectionTable[] = [];
  const seen = new Set<string>();
  for (const ref of order) {
    const t = byId.get(ref.id);
    if (!t || seen.has(t.id)) continue;
    seen.add(t.id);
    out.push(t);
  }
  for (const t of tables) {
    if (seen.has(t.id)) continue;
    out.push(t);
  }
  return out;
}

export function buildTableCaptionMap(
  mediaMap: MediaMap,
  orderedKeys: string[],
  customByMajor: Record<number, { id: string }[]>,
  numberOverrides?: Record<string, string>
): Map<string, string> {
  const counters = new Map<number, number>();
  const out = new Map<string, string>();
  orderedKeys.forEach((sectionKey) => {
    const major = majorFromMediaKey(sectionKey, customByMajor, numberOverrides);
    if (!major) return;
    tablesInPrintOrder(getMedia(mediaMap, sectionKey)).forEach((tbl) => {
      if (!isNumberedTable(tbl)) return;
      const next = (counters.get(major) || 0) + 1;
      counters.set(major, next);
      out.set(`${sectionKey}::${tbl.id}`, applyTableNumber(tbl.title || '', major, next));
    });
  });
  return out;
}
