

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

const TABLE_PREFIX_RE = /^table\s+(\d+)\s*[-–—]\s*(\d+)\b/i;

/**
 * Titles the stock preset tables are made with. Each carries the number it had in its preset book, which is not
 * always the number it prints with, so it is taken off whatever the number (as before).
 */
export const STOCK_TABLE_TITLES: ReadonlySet<string> = new Set([
  'Table 1-1 – Pump Station Housing Unit Overview',
  'Table 1-1 – Variable Speed Pump Station Overview',
  'Table 3-1 – MPC Start Up Operations',
  'Table 3-2 – Door Switch Operation Description',
  'Table 4-1 – Maintenance Schedule',
  'Table 4-2 – Maintenance Type Definitions',
  'Table 5-1 – Preventive Maintenance',
  'Table 5-1 – Troubleshooting Common Faults',
]);

/**
 * `title` without a typed "Table M-N" at its start. With `nums` (the "M-N" numbers this table prints with now or
 * printed with before), the prefix is taken off only when it is one of them, so a typed number that is the user's
 * own text ("Table 9-9 STBL KA") is kept; a stock preset title loses its number either way. Without `nums` (an
 * unnumbered table) any such prefix is taken off.
 */
export function stripTableNumberPrefix(title: string, nums?: readonly string[]): string {
  const t = (title || '').trim();
  const m = t.match(TABLE_PREFIX_RE);
  if (!m) return t;
  if (nums && !nums.includes(`${Number(m[1])}-${Number(m[2])}`) && !STOCK_TABLE_TITLES.has(t)) return t;
  // "Table 1-1.5 …" or "Table 1-1/2 …": the number goes on, so it is not this table's number.
  if (nums && /^[.,/]\d/.test(t.slice(m[0].length))) return t;
  return t.slice(m[0].length).replace(/^\s*[-–—:]\s*/, '').trim();
}

/** The "M-N" of a caption that starts with "Table M-N", or undefined. */
export function tableNumberOf(caption: string | undefined): string | undefined {
  const m = (caption || '').trim().match(TABLE_PREFIX_RE);
  return m ? `${Number(m[1])}-${Number(m[2])}` : undefined;
}

/** `title` numbered "Table major-index"; a typed prefix goes only when it is that number or one in `alsoNums`. */
export function applyTableNumber(title: string, major: number, index: number, alsoNums: readonly string[] = []): string {
  const rest = stripTableNumberPrefix(title, [`${major}-${index}`, ...alsoNums]);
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
  numberOverrides?: Record<string, string>,
  /** Captions the tables had in list order: a typed prefix with that number is also taken off. */
  listedCaptions?: Map<string, string>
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
      const key = `${sectionKey}::${tbl.id}`;
      const listed = tableNumberOf(listedCaptions?.get(key));
      out.set(key, applyTableNumber(tbl.title || '', major, next, listed ? [listed] : []));
    });
  });
  return out;
}
