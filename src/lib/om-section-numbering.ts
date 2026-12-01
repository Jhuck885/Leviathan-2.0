import type { CustomSection } from '@/components/OmSectionInsert';
import type { FixedSection, SectionLevel } from './om-template';
import { isSoloPage } from './om-solo-page';
import { newCustomId } from './om-new-id';

export function parseSectionNum(s: string): number[] {
  return String(s || '')
    .split('.')
    .map((p) => parseInt(p, 10))
    .filter((n) => !Number.isNaN(n));
}

export function formatSectionNum(parts: number[]): string {
  return parts.join('.');
}

export function compareSectionNums(a: string, b: string): number {
  const pa = parseSectionNum(a);
  const pb = parseSectionNum(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const da = pa[i] ?? -1;
    const db = pb[i] ?? -1;
    if (da !== db) return da - db;
  }
  return 0;
}


export function customsBetween(
  sections: CustomSection[],
  afterNum: string,
  beforeNum: string | null
): CustomSection[] {
  const boxes = sections.filter(
    (s) => s.box && (s.insertAfter || s.sectionNum) === afterNum
  );
  const rest = sections
    .filter((s) => !s.box)
    .filter((s) => s.level !== 1)
    .filter((s) => {
      if (compareSectionNums(s.sectionNum, afterNum) <= 0) return false;
      if (beforeNum && compareSectionNums(s.sectionNum, beforeNum) >= 0) return false;
      return true;
    })
    .sort((a, b) => compareSectionNums(a.sectionNum, b.sectionNum));
  return [...boxes, ...rest];
}

export function maxSecondDigit(major: number, nums: string[]): number {
  let max = 0;
  nums.forEach((n) => {
    const p = parseSectionNum(n);
    if (p.length >= 2 && p[0] === major) max = Math.max(max, p[1]);
  });
  return max;
}

export function maxThirdDigit(major: number, second: number, nums: string[]): number {
  let max = 0;
  nums.forEach((n) => {
    const p = parseSectionNum(n);
    if (p.length >= 3 && p[0] === major && p[1] === second) {
      max = Math.max(max, p[2]);
    }
  });
  return max;
}

export function parentOf(num: string): string {
  const p = parseSectionNum(num);
  if (p.length <= 1) return String(p[0] || '');
  return formatSectionNum(p.slice(0, -1));
}

export function isDirectChildOf(num: string, parent: string): boolean {
  const pn = parseSectionNum(num);
  const pp = parseSectionNum(parent);
  if (pn.length !== pp.length + 1) return false;
  return pp.every((v, i) => pn[i] === v);
}

export type NumberOverrides = Record<string, string>;

/** Strip trailing .0 so "2" and "2.0" compare as the same major. */
function templateNumKey(n: string): string {
  return String(n || '').replace(/\.0$/, '');
}

/**
 * True when every densified fixed/parent override matches its template number (no renumber).
 * Open-time densify of a pristine book is identity; callers can keep empty numbers so AutoSave
 * does not persist a densified identity map.
 */
export function numberOverridesAreIdentity(
  fixed: FixedSection[],
  densified: NumberOverrides
): boolean {
  for (const [id, , templateNum] of fixed) {
    const n = densified[id];
    if (n == null || n === '') continue;
    if (templateNumKey(n) !== templateNumKey(templateNum)) return false;
  }
  for (const [id, n] of Object.entries(densified)) {
    if (!id.startsWith('parent:')) continue;
    const t = id.slice('parent:'.length);
    if (templateNumKey(n) !== templateNumKey(t)) return false;
  }
  return true;
}

/** Sorted JSON of number overrides — equal iff the key→value maps match. */
export function stableNumberOverridesJson(numbers: NumberOverrides): string {
  return JSON.stringify(
    Object.fromEntries(Object.entries(numbers).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
  );
}

export type InsertResult = {
  customs: CustomSection[];
  numberOverrides: NumberOverrides;
  newSectionNum: string;
  /** Set when the insert is refused; customs and numberOverrides are then unchanged. */
  refused?: string;
};

/** Why a section of this level can't go after contextNum, or null when it can. */
export function insertLevelRefusal(level: number, contextNum: string): string | null {
  if (![1, 2, 3, 4].includes(level)) return `Level ${level} is not a section level (1 to 4).`;
  if (level === 4 && depthOf(contextNum) < 3) {
    return `Level 4 (e.g. 2.2.1.1) goes under a level-3 section. Add it after a level-3 or level-4 section, not after ${displaySectionNum(contextNum)}.`;
  }
  return null;
}

export function parentSlotId(templateNum: string): string {
  return 'parent:' + templateNum;
}

export function inferReservedParents(fixed: FixedSection[]): string[] {
  const nums = new Set(fixed.map(([, , n]) => n));
  const reserved = new Set<string>();
  fixed.forEach(([, , n]) => {
    const p = parentOf(n);
    if (p && depthOf(p) >= 2 && !nums.has(p)) reserved.add(p);
  });
  return [...reserved];
}

function resolveReserved(fixed: FixedSection[], explicit?: string[]): string[] {
  if (explicit && explicit.length) return explicit;
  return inferReservedParents(fixed);
}

export function resolveFixedNum(
  id: string,
  templateNum: string,
  numberOverrides: NumberOverrides
): string {
  return (numberOverrides[id] || '').trim() || templateNum;
}

export function displaySectionNum(num: string): string {
  const parts = parseSectionNum(num);
  if (parts.length === 1) return parts[0] + '.0';
  return formatSectionNum(parts);
}

export function depthOf(num: string): number {
  return parseSectionNum(num).length;
}

type Sibling =
  | { kind: 'fixed'; id: string; num: string; templateNum: string }
  | { kind: 'custom'; id: string; num: string; section: CustomSection };

function collectSiblings(
  parent: string,
  depth: number,
  fixed: FixedSection[],
  customs: CustomSection[],
  numberOverrides: NumberOverrides,
  reservedParents: string[] = [],
  hiddenIds: string[] = [],
  parentTitles: Record<string, string> = {}
): Sibling[] {
  const seen = new Set<string>();
  const hidden = new Set(hiddenIds);
  const items: Sibling[] = [];

  fixed.forEach(([id, , templateNum]) => {
    if (hidden.has(id)) return;
    if (seen.has('f:' + id)) return;
    const display = resolveFixedNum(id, templateNum, numberOverrides);
    if (depthOf(display) !== depth) return;
    if (parent) {
      if (!isDirectChildOf(display, parent)) return;
    }
    seen.add('f:' + id);
    items.push({ kind: 'fixed', id, num: display, templateNum });
  });

  resolveReserved(fixed, reservedParents).forEach((templateNum) => {
    if (!templateNum) return;
    const prefix = templateNum + '.';
    const kids = fixed.filter(([, , num]) => num.startsWith(prefix));
    if (kids.length > 0 && kids.every(([id]) => hidden.has(id))) return;
    const slot = parentSlotId(templateNum);
    if (seen.has('f:' + slot) || seen.has('p:' + templateNum)) return;
    if (items.some((it) => it.kind === 'fixed' && it.templateNum === templateNum)) return;
    const display = resolveFixedNum(slot, templateNum, numberOverrides);
    if (depthOf(display) !== depth) return;
    if (parent) {
      if (!isDirectChildOf(display, parent)) return;
    }
    seen.add('p:' + templateNum);
    items.push({ kind: 'fixed', id: slot, num: display, templateNum });
  });

  customs.forEach((s) => {
    if (s.box || s.page || isSoloPage(s)) return;
    if (s.id === 'c_gap_5_11') return;
    if (isParentBodyDuplicate(s, parentTitles, shownParentByTemplate(parentTitles, numberOverrides))) return;
    if (seen.has('c:' + s.id)) return;
    if (depthOf(s.sectionNum) !== depth) return;
    if (parent && !isDirectChildOf(s.sectionNum, parent)) return;
    seen.add('c:' + s.id);
    items.push({ kind: 'custom', id: s.id, num: s.sectionNum, section: s });
  });

  items.sort((a, b) => compareSectionNums(a.num, b.num));
  return items;
}


/**
 * True when `section` is the stored body of a template parent heading (same title *and*
 * sitting at that parent's own number — template num, or the number it is shown as).
 * A same-title custom at another position (e.g. Warranty copied to 1.5 while 1.7 remains)
 * is a real section and must not be absorbed into the parent.
 * `shownParentByTemplate` maps template parent num → displayed num (e.g. { '1.7': '1.8' }).
 */
export function isParentBodyDuplicate(
  section: { id: string; title?: string; level?: number; sectionNum: string },
  parentTitles: Record<string, string>,
  shownParentByTemplate?: Record<string, string>
): boolean {
  if (section.id === 'c_gap_5_11') return true;
  const title = (section.title || '').replace(/^\d+(?:\.\d+)*\s+/, '').trim().toLowerCase();
  if (!title) return false;
  if ((section.level || depthOf(section.sectionNum)) === 1) return false;
  if (depthOf(section.sectionNum) !== 2) return false;
  const parentNum = parentNumForTitle(section.title || '', parentTitles);
  if (!parentNum) return false;
  const num = String(section.sectionNum || '').trim();
  const shown = (shownParentByTemplate?.[parentNum] || '').trim();
  return num === parentNum || (!!shown && num === shown);
}

/** Displayed numbers for reserved parent headings, keyed by template num. */
export function shownParentByTemplate(
  parentTitles: Record<string, string>,
  numberOverrides?: Record<string, string> | null
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const tn of Object.keys(parentTitles || {})) {
    const shown = (numberOverrides?.[parentSlotId(tn)] || '').trim();
    if (shown) out[tn] = shown;
  }
  return out;
}

export function parentNumForTitle(title: string, parentTitles: Record<string, string>): string {
  const want = (title || '').replace(/^\d+(?:\.\d+)*\s+/, '').trim().toLowerCase();
  const hit = Object.entries(parentTitles).find(([, t]) => (t || '').trim().toLowerCase() === want);
  return hit ? hit[0] : '';
}

function resequenceSiblings(
  parent: string,
  depth: number,
  ordered: Sibling[],
  allCustoms: CustomSection[],
  prevOverrides: NumberOverrides,
  fixed: FixedSection[] = []
): { customs: CustomSection[]; numberOverrides: NumberOverrides } {
  const numberOverrides: NumberOverrides = { ...prevOverrides };
  const customNumMap: Record<string, string> = {};
  const oldToNew: Record<string, string> = {};

  ordered.forEach((it, idx) => {
    const seq = idx + 1;
    const num = parent ? `${parent}.${seq}` : String(seq);
    oldToNew[it.num] = num;
    if (it.kind === 'fixed') {
      numberOverrides[it.id] = num;
    } else {
      customNumMap[it.id] = num;
    }
  });

  if (depth === 1 || depth === 2) {
    fixed.forEach(([fid, , templateNum]) => {
      const current = (prevOverrides[fid] || '').trim() || templateNum;
      const parts = parseSectionNum(current);
      for (let len = parts.length - 1; len >= depth; len--) {
        const oldParent = formatSectionNum(parts.slice(0, len));
        const moved = oldToNew[oldParent];
        if (!moved || moved === oldParent) continue;
        const tail = parts.slice(len);
        numberOverrides[fid] = formatSectionNum([...parseSectionNum(moved), ...tail]);
        break;
      }
    });
  }

  const nextCustoms = allCustoms.map((s) => {
    if (s.box) {
      const anchor = (s.insertAfter || s.sectionNum || '').trim();
      const moved = oldToNew[anchor];
      if (moved && moved !== anchor) return { ...s, insertAfter: moved, sectionNum: moved };
      return s;
    }
    if (customNumMap[s.id]) {
      return { ...s, sectionNum: customNumMap[s.id] };
    }
    if (depth === 1 || depth === 2 || depth === 3) {
      // Sections under a moved sibling move with it (2→3 for L1, 2.2.1 under 2.2, …).
      const parts = parseSectionNum(s.sectionNum);
      const p = formatSectionNum(parts.slice(0, depth));
      if (parts.length > depth && oldToNew[p] && oldToNew[p] !== p) {
        const tail = parts.slice(depth);
        return {
          ...s,
          sectionNum: formatSectionNum([...parseSectionNum(oldToNew[p]), ...tail]),
        };
      }
    }
    return s;
  });

  nextCustoms.sort((a, b) => compareSectionNums(a.sectionNum, b.sectionNum));
  return { customs: nextCustoms, numberOverrides };
}


/** One numbered row of the book in print order: a template section, a reserved parent heading, or a custom section. */
export type NumberingRow = { kind: 'fixed' | 'custom' | 'parent'; id: string; num: string; depth: number };

/**
 * The numbered rows of the book (hidden sections left out) sorted by the numbers they show now, the
 * order reflowSectionNumbers numbers them in. Text boxes, standalone pages and parent-body duplicates
 * are not numbered rows.
 */
export function sectionRowsInOrder(
  fixed: FixedSection[],
  customs: CustomSection[],
  numberOverrides: NumberOverrides,
  hiddenIds: string[] = [],
  parentTitles: Record<string, string> = {}
): NumberingRow[] {
  const prior: NumberOverrides = { ...numberOverrides };
  const hiddenSet = new Set(hiddenIds);
  const shown = (id: string, fallback: string) => (prior[id] || '').trim() || fallback;
  const rows: NumberingRow[] = [];

  fixed.forEach(([id, , templateNum]) => {
    if (hiddenSet.has(id)) return;
    const num = shown(id, templateNum);
    const depth = depthOf(num);
    if (!depth) return;
    rows.push({ kind: 'fixed', id, num, depth });
  });

  resolveReserved(fixed).forEach((templateNum) => {
    const prefix = templateNum + '.';
    const kids = fixed.filter(([, , num]) => num.startsWith(prefix));
    if (!kids.length || kids.every(([id]) => hiddenSet.has(id))) return;
    const slot = parentSlotId(templateNum);
    const num = shown(slot, templateNum);
    rows.push({ kind: 'parent', id: slot, num, depth: depthOf(num) || 2 });
  });

  customs.forEach((s) => {
    if (s.id === 'c_gap_5_11') return;
    if (s.box || s.page || isSoloPage(s)) return;
    if (isParentBodyDuplicate(s, parentTitles, shownParentByTemplate(parentTitles, numberOverrides))) return;
    const num = shown(s.id, s.sectionNum);
    const depth = s.level === 1 ? 1 : depthOf(num) || s.level;
    if (!depth) return;
    rows.push({ kind: 'custom', id: s.id, num, depth });
  });

  rows.sort((a, b) => compareSectionNums(a.num, b.num) || (a.kind === 'custom' ? 1 : -1));
  return rows;
}

/**
 * Numbers rows 1, 1.1, 1.1.1, ... in the order given, each at its own depth. Template sections and
 * parent headings get number overrides; custom sections get their new sectionNum.
 */
export function numberRowsInOrder(
  customs: CustomSection[],
  rows: NumberingRow[]
): { customs: CustomSection[]; numberOverrides: NumberOverrides } {
  const numbers: NumberOverrides = {};
  const customNum = new Map<string, string>();
  let major = 0;
  let second = 0;
  let third = 0;
  let fourth = 0;
  let currentSecond = '';
  let currentThird = '';

  rows.forEach((row) => {
    let assigned = '';
    if (row.depth <= 1) {
      major += 1;
      second = 0;
      third = 0;
      fourth = 0;
      currentSecond = '';
      currentThird = '';
      assigned = String(major);
    } else if (row.depth === 2) {
      if (!major) major = 1;
      second += 1;
      third = 0;
      fourth = 0;
      currentSecond = `${major}.${second}`;
      currentThird = '';
      assigned = currentSecond;
    } else {
      if (!major) major = 1;
      if (!currentSecond) {
        second += 1;
        currentSecond = `${major}.${second}`;
      }
      if (row.depth === 3) {
        third += 1;
        fourth = 0;
        currentThird = `${currentSecond}.${third}`;
        assigned = currentThird;
      } else {
        if (!currentThird) {
          third += 1;
          currentThird = `${currentSecond}.${third}`;
        }
        fourth += 1;
        assigned = `${currentThird}.${fourth}`;
      }
    }
    if (row.kind === 'custom') customNum.set(row.id, assigned);
    else numbers[row.id] = assigned;
  });

  const packed = customs
    .filter((s) => s.id !== 'c_gap_5_11')
    .map((s) => {
      const num = customNum.get(s.id);
      if (!num || num === s.sectionNum) return { ...s };
      return { ...s, sectionNum: num };
    });

  return { customs: packed, numberOverrides: numbers };
}

export function reflowSectionNumbers(
  fixed: FixedSection[],
  customs: CustomSection[],
  numberOverrides: NumberOverrides,
  hiddenIds: string[] = [],
  parentTitles: Record<string, string> = {}
): { customs: CustomSection[]; numberOverrides: NumberOverrides } {
  return numberRowsInOrder(customs, sectionRowsInOrder(fixed, customs, numberOverrides, hiddenIds, parentTitles));
}

export function moveCustomSibling(opts: {
  id: string;
  dir: -1 | 1;
  fixed: FixedSection[];
  customs: CustomSection[];
  numberOverrides: NumberOverrides;
  reservedParents?: string[];
  hiddenIds?: string[];
}): { customs: CustomSection[]; numberOverrides: NumberOverrides } | null {
  const target = opts.customs.find((s) => s.id === opts.id);
  if (!target) return null;
  const reserved = resolveReserved(opts.fixed, opts.reservedParents);

  const depth = depthOf(target.sectionNum) || target.level;
  // Majors have no parent digit string; parentOf("5") returns "5", which is wrong for collectSiblings.
  const parent = depth <= 1 ? '' : parentOf(target.sectionNum);
  const siblings = collectSiblings(
    parent,
    depth,
    opts.fixed,
    opts.customs,
    opts.numberOverrides || {},
    reserved,
    opts.hiddenIds || []
  );

  const idx = siblings.findIndex((it) => it.kind === 'custom' && it.id === opts.id);
  if (idx < 0) return null;

  const j = idx + opts.dir;
  if (j < 0 || j >= siblings.length) return null;

  const ordered = [...siblings];
  const tmp = ordered[idx];
  ordered[idx] = ordered[j];
  ordered[j] = tmp;

  const moved = resequenceSiblings(
    parent,
    depth,
    ordered,
    opts.customs,
    opts.numberOverrides || {},
    opts.fixed
  );
  return reflowSectionNumbers(opts.fixed, moved.customs, moved.numberOverrides, opts.hiddenIds || []);
}

export function canMoveCustomSibling(opts: {
  id: string;
  dir: -1 | 1;
  fixed: FixedSection[];
  customs: CustomSection[];
  numberOverrides: NumberOverrides;
  reservedParents?: string[];
  hiddenIds?: string[];
}): boolean {
  return moveCustomSibling(opts) !== null;
}

export function insertCustomAfter(opts: {
  major: number;
  contextNum: string;
  level: SectionLevel;
  title: string;
  content?: string;
  fixed: FixedSection[];
  customs: CustomSection[];
  numberOverrides: NumberOverrides;
  reservedParents?: string[];
  hiddenIds?: string[];
}): InsertResult {
  const { major, level, title, content, fixed } = opts;
  const contextNum = (opts.contextNum || String(major)).trim();
  const storedOverrides = opts.numberOverrides || {};
  // Plan in display-densified shown-number space (same map print/TOC use). Load stays
  // pure: this runs only on user insert, and the returned overrides are the edit result.
  const densified = reflowSectionNumbers(
    fixed,
    opts.customs,
    storedOverrides,
    opts.hiddenIds || []
  );
  const customs = densified.customs;
  const prevOverrides = densified.numberOverrides;
  const reserved = resolveReserved(fixed, opts.reservedParents);
  const refused = insertLevelRefusal(level, contextNum);
  if (refused) return { customs: opts.customs, numberOverrides: storedOverrides, newSectionNum: '', refused };

  const ctxParts = parseSectionNum(contextNum);
  let parent: string;
  const depth = level;

  if (level === 1) {
    // Intercalate among visible majors (template + custom), then resequence — same path as L2/L3.
    parent = '';
  } else if (level === 4) {
    // insertLevelRefusal: the context is a level-3 or level-4 section.
    parent = formatSectionNum(ctxParts.slice(0, 3));
  } else if (level === 3) {
    if (ctxParts.length >= 2) {
      parent = formatSectionNum(ctxParts.slice(0, 2));
    } else if (ctxParts.length === 1) {
      parent = `${ctxParts[0]}.1`;
    } else {
      parent = `${major}.1`;
    }
  } else {
    // The major the context is shown under; the template major differs when an earlier major is hidden.
    parent = String(ctxParts[0] || major);
  }

  const siblings = collectSiblings(
    parent,
    depth,
    fixed,
    customs,
    prevOverrides,
    reserved,
    opts.hiddenIds || []
  );

  let insertAt = siblings.findIndex((it) => it.num === contextNum);
  if (insertAt < 0) {
    if (contextNum === parent || depthOf(contextNum) < depth) {
      insertAt = -1;
    } else {
      insertAt = -1;
      for (let i = 0; i < siblings.length; i++) {
        if (compareSectionNums(siblings[i].num, contextNum) <= 0) insertAt = i;
      }
    }
  }
  let place = insertAt + 1;
  // L1 into a hide-compression gap: the next template major may already show as the
  // number we would take (s6 shown as 5 while s5 is removed). Keep that major before
  // the new custom so restore can put the removed section back in template order and
  // the custom lands after it (same as the pre-intercalate nextVisibleMajor append).
  if (level === 1) {
    // Hide-compression only: e.g. s5 removed → s6 shows as 5 (home 6 > shown 5).
    // Keep that compressed major before the new custom so restore matches template order.
    // Do NOT skip for a template hole (WSP has no s7; reflow may show s8 as 7 with no
    // hidden major at 7) — intercalate into that shown slot so the custom is 7 and s8
    // returns to 8.
    const gapTarget = place + 1;
    const hiddenHomes = new Set(
      fixed
        .filter(
          ([id, lvl]) =>
            lvl === 1 &&
            (opts.hiddenIds || []).includes(id) &&
            /^s\d+$/.test(id)
        )
        .map(([, , num]) => parseSectionNum(String(num))[0] || 0)
    );
    while (place < siblings.length) {
      const next = siblings[place];
      if (next.kind !== 'fixed') break;
      const shown = parseSectionNum(next.num)[0] || 0;
      const homeNum = (fixed.find(([id]) => id === next.id)?.[2] as string) || next.num;
      const home = parseSectionNum(homeNum)[0] || shown;
      if (shown === gapTarget && home > shown && hiddenHomes.has(shown)) place += 1;
      else break;
    }
  }

  const newId = newCustomId('c', [...opts.customs.map((c) => c.id), ...fixed.map(([id]) => id)]);
  const newSection: CustomSection = {
    id: newId,
    sectionNum: 'PENDING',
    title: title.trim() || 'Untitled',
    content: content || '',
    level,
    insertAfter: contextNum,
  };

  const ordered: Sibling[] = [
    ...siblings.slice(0, place),
    { kind: 'custom', id: newId, num: 'PENDING', section: newSection },
    ...siblings.slice(place),
  ];

  const customsWithNew = [...customs, newSection];
  const { customs: nextCustoms, numberOverrides } = resequenceSiblings(
    parent,
    depth,
    ordered,
    customsWithNew,
    prevOverrides,
    fixed
  );

  const created = nextCustoms.find((s) => s.id === newId);
  const placed = created?.sectionNum || (parent ? `${parent}.${place + 1}` : String(place + 1));
  const healed = reflowSectionNumbers(fixed, nextCustoms, numberOverrides, opts.hiddenIds || []);
  const healedNum = healed.customs.find((s) => s.id === newId)?.sectionNum || placed;
  return {
    customs: healed.customs,
    numberOverrides: healed.numberOverrides,
    newSectionNum: healedNum,
  };
}

/** Section number insertCustomAfter would assign. Preview and insert share this planner. */
export function previewInsertSectionNum(opts: {
  major: number;
  contextNum: string;
  level: SectionLevel;
  fixed: FixedSection[];
  customs: CustomSection[];
  numberOverrides: NumberOverrides;
  reservedParents?: string[];
  hiddenIds?: string[];
}): string | null {
  const r = insertCustomAfter({ ...opts, title: '\u0000preview', content: '' });
  if (r.refused) return null;
  return r.newSectionNum;
}

export function renumberCustomSections(
  major: number,
  fixedNums: string[],
  customs: CustomSection[]
): CustomSection[] {
  let nextSecond = maxSecondDigit(major, fixedNums);
  let parentSecond = nextSecond;
  let nextThird = parentSecond > 0 ? maxThirdDigit(major, parentSecond, fixedNums) : 0;

  return customs.map((s) => {
    if (s.level === 1) return s;
    if (s.level === 2) {
      nextSecond += 1;
      parentSecond = nextSecond;
      nextThird = 0;
      return { ...s, sectionNum: `${major}.${nextSecond}` };
    }
    if (parentSecond === 0) {
      nextSecond = 1;
      parentSecond = 1;
      nextThird = 0;
    }
    nextThird += 1;
    return { ...s, sectionNum: `${major}.${parentSecond}.${nextThird}` };
  });
}

export function deleteCustomAndResequence(opts: {
  major: number;
  idToDelete: string;
  fixed: FixedSection[];
  customs: CustomSection[];
  numberOverrides: NumberOverrides;
  reservedParents?: string[];
  hiddenIds?: string[];
}): { customs: CustomSection[]; numberOverrides: NumberOverrides } {
  const { idToDelete, fixed } = opts;
  const reserved = resolveReserved(fixed, opts.reservedParents);
  const hiddenIds = opts.hiddenIds || [];
  const target = opts.customs.find((s) => s.id === idToDelete);
  if (!target) {
    return { customs: opts.customs, numberOverrides: opts.numberOverrides };
  }
  if (target.box) {
    return {
      customs: opts.customs.filter((s) => s.id !== idToDelete),
      numberOverrides: opts.numberOverrides,
    };
  }

  if (target.level === 1 || depthOf(target.sectionNum) === 1) {
    const remaining = opts.customs.filter((s) => s.id !== idToDelete);
    return reflowSectionNumbers(fixed, remaining, opts.numberOverrides, hiddenIds);
  }

  let remaining = opts.customs.filter((s) => s.id !== idToDelete);
  if (target.level === 2 || target.level === 3 || depthOf(target.sectionNum) === 2 || depthOf(target.sectionNum) === 3) {
    const prefix = target.sectionNum + '.';
    remaining = remaining.filter((s) => !s.sectionNum.startsWith(prefix));
  }

  const depth = depthOf(target.sectionNum) || target.level;
  const parent = parentOf(target.sectionNum);
  const prevOverrides = { ...opts.numberOverrides };

  const siblings = collectSiblings(parent, depth, fixed, remaining, prevOverrides, reserved, hiddenIds);
  const packed = resequenceSiblings(parent, depth, siblings, remaining, prevOverrides, fixed);
  return reflowSectionNumbers(fixed, packed.customs, packed.numberOverrides, hiddenIds);
}

export function deleteAndRenumber(
  major: number,
  fixedNums: string[],
  customs: CustomSection[],
  idToDelete: string
): CustomSection[] {
  const target = customs.find((s) => s.id === idToDelete);
  if (!target) return customs;

  if (target.level === 1) {
    return customs.filter((s) => s.id !== idToDelete);
  }

  let remaining = customs.filter((s) => s.id !== idToDelete);
  if (target.level === 2) {
    const prefix = target.sectionNum + '.';
    remaining = remaining.filter((s) => !s.sectionNum.startsWith(prefix));
  }
  return renumberCustomSections(major, fixedNums, remaining);
}
