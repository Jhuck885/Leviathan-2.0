import type { CustomSection } from '@/components/OmSectionInsert';
import type { FixedSection } from './om-template';
import { nextVisibleMajor, readHiddenSectionIds } from './om-visible-majors';
import { isSoloPage } from './om-custom-buckets';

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

/** Customs whose number sits after `afterNum` and before `beforeNum` (builder interleave). */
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

export type InsertResult = {
  customs: CustomSection[];
  numberOverrides: NumberOverrides;
  newSectionNum: string;
};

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
      if (!isDirectChildOf(display, parent) && !isDirectChildOf(templateNum, parent)) return;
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
      if (!isDirectChildOf(display, parent) && !isDirectChildOf(templateNum, parent)) return;
    }
    seen.add('p:' + templateNum);
    items.push({ kind: 'fixed', id: slot, num: display, templateNum });
  });

  customs.forEach((s) => {
    if (s.box) return;
    if (s.id === 'c_gap_5_11') return;
    if (isParentBodyDuplicate(s, parentTitles)) return;
    if (seen.has('c:' + s.id)) return;
    if (depthOf(s.sectionNum) !== depth) return;
    if (parent && !isDirectChildOf(s.sectionNum, parent)) return;
    seen.add('c:' + s.id);
    items.push({ kind: 'custom', id: s.id, num: s.sectionNum, section: s });
  });

  items.sort((a, b) => compareSectionNums(a.num, b.num));
  return items;
}

/** The blank filler and a second copy of a heading such as Preservation are not their own sections. */
export function isParentBodyDuplicate(
  section: { id: string; title?: string; level?: number; sectionNum: string },
  parentTitles: Record<string, string>
): boolean {
  if (section.id === 'c_gap_5_11') return true;
  const title = (section.title || '').replace(/^\d+(?:\.\d+)*\s+/, '').trim().toLowerCase();
  if (!title) return false;
  if ((section.level || depthOf(section.sectionNum)) === 1) return false;
  if (depthOf(section.sectionNum) !== 2) return false;
  return Object.values(parentTitles).some((t) => (t || '').trim().toLowerCase() === title);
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
      if (it.templateNum) oldToNew[it.templateNum] = num;
    } else {
      customNumMap[it.id] = num;
    }
  });

  if (depth === 2) {
    fixed.forEach(([fid, , templateNum]) => {
      const current = (prevOverrides[fid] || '').trim() || templateNum;
      const parts = parseSectionNum(current);
      for (let len = parts.length - 1; len >= 2; len--) {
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
    if (depth === 2) {
      const p = parentOf(s.sectionNum);
      if (oldToNew[p] && oldToNew[p] !== p) {
        const tail = parseSectionNum(s.sectionNum).slice(2);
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

/** Visible headings only. 2.0 is the section, 2.1 the next heading, 2.1.1 the first part under it. */
export function reflowSectionNumbers(
  fixed: FixedSection[],
  customs: CustomSection[],
  numberOverrides: NumberOverrides,
  hiddenIds: string[] = [],
  parentTitles: Record<string, string> = {}
): { customs: CustomSection[]; numberOverrides: NumberOverrides } {
  const numbers: NumberOverrides = { ...numberOverrides };
  let nextCustoms = customs.filter((s) => s.id !== 'c_gap_5_11').map((s) => ({ ...s }));
  const hiddenSet = new Set(hiddenIds);
  const majors = new Set<number>();
  fixed.forEach(([, , num]) => {
    const m = parseSectionNum(num)[0];
    if (m) majors.add(m);
  });
  nextCustoms.forEach((s) => {
    const m = parseSectionNum(s.sectionNum)[0];
    if (m) majors.add(m);
  });

  const reservedAnchors = new Set<string>();
  resolveReserved(fixed).forEach((templateNum) => {
    const prefix = templateNum + '.';
    const visibleChild = fixed.some(([id, , num]) => num.startsWith(prefix) && !hiddenSet.has(id));
    if (!visibleChild) return;
    reservedAnchors.add((numbers[parentSlotId(templateNum)] || '').trim() || templateNum);
  });

  majors.forEach((major) => {
    type Item = {
      kind: 'fixed' | 'custom';
      level: 2 | 3;
      num: string;
      id: string;
      insertAfter?: string;
    };
    const items: Item[] = [];
    const fixedL2Seconds = new Set<number>();

    fixed.forEach(([id, , templateNum]) => {
      if (hiddenSet.has(id)) return;
      const display = (numbers[id] || '').trim() || templateNum;
      const parts = parseSectionNum(display);
      if (parts[0] !== major || parts.length < 2) return;
      const level: 2 | 3 = parts.length >= 3 ? 3 : 2;
      if (level === 2) fixedL2Seconds.add(parts[1]);
      items.push({ kind: 'fixed', level, num: display, id });
    });
    reservedAnchors.forEach((num) => {
      const parts = parseSectionNum(num);
      if (parts[0] === major && parts.length === 2) fixedL2Seconds.add(parts[1]);
    });

    nextCustoms.forEach((s) => {
      if (s.box || s.page || isSoloPage(s)) return;
      if (isParentBodyDuplicate(s, parentTitles)) return;
      const parts = parseSectionNum(s.sectionNum);
      if (parts[0] !== major) return;
      if (s.level === 1 || parts.length < 2) return;
      const level: 2 | 3 = s.level === 3 ? 3 : 2;
      items.push({ kind: 'custom', level, num: s.sectionNum, id: s.id, insertAfter: s.insertAfter });
    });

    items.sort((a, b) => compareSectionNums(a.num, b.num) || (a.kind === 'fixed' ? -1 : 1));

    const oldToNewL2 = new Map<string, string>();
    let cursor = 0;
    let lastL2 = '';
    items.forEach((it) => {
      if (it.level !== 2) return;
      if (it.kind === 'fixed') {
        cursor = parseSectionNum(it.num)[1] || cursor;
        oldToNewL2.set(it.num, it.num);
        lastL2 = it.num;
        return;
      }
      cursor += 1;
      while (fixedL2Seconds.has(cursor)) cursor += 1;
      const assigned = `${major}.${cursor}`;
      fixedL2Seconds.add(cursor);
      oldToNewL2.set(it.num, assigned);
      lastL2 = assigned;
    });

    const usedThird = new Map<string, Set<number>>();
    const takenThird = (parent: string) => {
      let set = usedThird.get(parent);
      if (set) return set;
      set = new Set<number>();
      items.forEach((it) => {
        if (it.kind !== 'fixed' || it.level !== 3) return;
        if (parentOf(it.num) !== parent) return;
        const third = parseSectionNum(it.num)[2];
        if (third) set!.add(third);
      });
      usedThird.set(parent, set);
      return set;
    };
    const nextThird = (parent: string) => {
      const set = takenThird(parent);
      let n = 1;
      while (set.has(n)) n += 1;
      set.add(n);
      return n;
    };

    const renumbered = new Map<string, string>();
    const assigned = new Map<string, string>();
    lastL2 = '';
    items.forEach((it) => {
      if (it.level === 2) {
        lastL2 = it.kind === 'fixed' ? it.num : oldToNewL2.get(it.num) || it.num;
        if (it.kind === 'custom') {
          assigned.set(it.id, lastL2);
          renumbered.set(it.num, lastL2);
        }
        return;
      }
      if (it.kind === 'fixed') {
        const parent = parentOf(it.num);
        if (oldToNewL2.has(parent) || reservedAnchors.has(parent)) lastL2 = oldToNewL2.get(parent) || parent;
        return;
      }
      const after = (it.insertAfter || '').trim();
      const afterParent = depthOf(after) >= 3 ? parentOf(after) : depthOf(after) === 2 ? after : '';
      const storedParent = depthOf(it.num) >= 3 ? parentOf(it.num) : '';
      const parent =
        (afterParent && (oldToNewL2.get(afterParent) || (reservedAnchors.has(afterParent) ? afterParent : ''))) ||
        (storedParent && (oldToNewL2.get(storedParent) || (reservedAnchors.has(storedParent) ? storedParent : ''))) ||
        lastL2 ||
        `${major}.1`;
      assigned.set(it.id, `${parent}.${nextThird(parent)}`);
      renumbered.set(it.num, assigned.get(it.id) || it.num);
    });

    nextCustoms = nextCustoms.map((s) => {
      if (s.box) {
        const anchor = (s.insertAfter || s.sectionNum || '').trim();
        const moved = renumbered.get(anchor);
        if (moved && moved !== anchor) return { ...s, insertAfter: moved, sectionNum: moved };
        return s;
      }
      const num = assigned.get(s.id);
      return num ? { ...s, sectionNum: num } : s;
    });
  });

  Object.keys(numbers).forEach((key) => {
    if (key.startsWith('parent:')) delete numbers[key];
  });
  return { customs: nextCustoms, numberOverrides: numbers };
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

  if (target.level === 1 || depthOf(target.sectionNum) === 1) {
    const majors = opts.customs
      .filter((s) => s.level === 1 || depthOf(s.sectionNum) === 1)
      .sort((a, b) => compareSectionNums(a.sectionNum, b.sectionNum));
    const idx = majors.findIndex((s) => s.id === opts.id);
    const j = idx + opts.dir;
    if (idx < 0 || j < 0 || j >= majors.length) return null;
    const numA = majors[idx].sectionNum;
    const numB = majors[j].sectionNum;
    const customs = opts.customs.map((s) => {
      if (s.id === majors[idx].id) return { ...s, sectionNum: numB };
      if (s.id === majors[j].id) return { ...s, sectionNum: numA };
      return s;
    });
    return { customs, numberOverrides: opts.numberOverrides };
  }

  const depth = depthOf(target.sectionNum) || target.level;
  const parent = parentOf(target.sectionNum);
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
  level: 1 | 2 | 3;
  title: string;
  content?: string;
  fixed: FixedSection[];
  customs: CustomSection[];
  numberOverrides: NumberOverrides;
  reservedParents?: string[];
  hiddenIds?: string[];
}): InsertResult {
  const { major, level, title, content, fixed, customs } = opts;
  const contextNum = (opts.contextNum || String(major)).trim();
  const prevOverrides = opts.numberOverrides || {};
  const reserved = resolveReserved(fixed, opts.reservedParents);

  if (level === 1) {
    const extra: number[] = [];
    customs.forEach((s) => {
      if (s.level === 1 || depthOf(s.sectionNum) === 1) {
        const p = parseSectionNum(s.sectionNum);
        if (p.length === 1) extra.push(p[0]);
      }
    });
    const hidden = opts.hiddenIds || readHiddenSectionIds();
    const base = parseSectionNum(contextNum)[0] || major;
    const next = nextVisibleMajor(fixed, hidden, extra, base);
    const newSectionNum = String(next);
    const newId = 'c' + Date.now() + Math.floor(Math.random() * 1000);
    const newSection: CustomSection = {
      id: newId,
      sectionNum: newSectionNum,
      title: title.trim() || 'Untitled',
      content: content || '',
      level: 1,
      insertAfter: contextNum,
    };
    const nextCustoms = [...customs, newSection].sort((a, b) =>
      compareSectionNums(a.sectionNum, b.sectionNum)
    );
    return { customs: nextCustoms, numberOverrides: prevOverrides, newSectionNum };
  }

  const ctxParts = parseSectionNum(contextNum);
  let parent: string;
  const depth = level;

  if (level === 3) {
    if (ctxParts.length >= 2) {
      parent = formatSectionNum(ctxParts.slice(0, 2));
    } else if (ctxParts.length === 1) {
      parent = `${ctxParts[0]}.1`;
    } else {
      parent = `${major}.1`;
    }
  } else {
    parent = String(major);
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
  const place = insertAt + 1;

  const newId = 'c' + Date.now() + Math.floor(Math.random() * 1000);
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
    return {
      customs: opts.customs.filter((s) => s.id !== idToDelete),
      numberOverrides: opts.numberOverrides,
    };
  }

  let remaining = opts.customs.filter((s) => s.id !== idToDelete);
  if (target.level === 2 || depthOf(target.sectionNum) === 2) {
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
