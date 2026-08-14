import type { CustomSection } from '@/components/OmSectionInsert';
import type { FixedSection } from './om-template';

/** Parse "1.2.7" → [1, 2, 7] */
export function parseSectionNum(s: string): number[] {
  return String(s || '')
    .split('.')
    .map((p) => parseInt(p, 10))
    .filter((n) => !Number.isNaN(n));
}

export function formatSectionNum(parts: number[]): string {
  return parts.join('.');
}

/** Numeric compare for section numbers (1.2.9 < 1.2.10). */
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

/** Same parent for level-3 (e.g. 4.1.5 → 4.1). */
export function parentOf(num: string): string {
  const p = parseSectionNum(num);
  if (p.length <= 1) return String(p[0] || '');
  return formatSectionNum(p.slice(0, -1));
}

/** True if `num` is under `parent` (direct child). */
export function isDirectChildOf(num: string, parent: string): boolean {
  const pn = parseSectionNum(num);
  const pp = parseSectionNum(parent);
  if (pn.length !== pp.length + 1) return false;
  return pp.every((v, i) => pn[i] === v);
}

export type NumberOverrides = Record<string, string>; // fixed field id → display num

export type InsertResult = {
  customs: CustomSection[];
  numberOverrides: NumberOverrides;
  newSectionNum: string;
};

/**
 * Resolve display number for a fixed field: override wins, else template num.
 */
export function resolveFixedNum(
  id: string,
  templateNum: string,
  numberOverrides: NumberOverrides
): string {
  return (numberOverrides[id] || '').trim() || templateNum;
}

/**
 * Depth of a section number: 1 → major, 2 → subsection, 3 → sub-subsection.
 */
function depthOf(num: string): number {
  return parseSectionNum(num).length;
}

type Sibling =
  | { kind: 'fixed'; id: string; num: string; templateNum: string }
  | { kind: 'custom'; id: string; num: string; section: CustomSection };

/**
 * Collect every fixed + custom that is a direct child of `parent` at the given depth.
 * Uses display numbers (overrides applied). Dedupes by id.
 */
function collectSiblings(
  parent: string,
  depth: number,
  fixed: FixedSection[],
  customs: CustomSection[],
  numberOverrides: NumberOverrides
): Sibling[] {
  const seen = new Set<string>();
  const items: Sibling[] = [];

  fixed.forEach(([id, , templateNum]) => {
    if (seen.has('f:' + id)) return;
    const display = resolveFixedNum(id, templateNum, numberOverrides);
    if (depthOf(display) !== depth) return;
    if (parent) {
      if (!isDirectChildOf(display, parent) && !isDirectChildOf(templateNum, parent)) return;
    }
    seen.add('f:' + id);
    items.push({ kind: 'fixed', id, num: display, templateNum });
  });

  customs.forEach((s) => {
    if (seen.has('c:' + s.id)) return;
    if (depthOf(s.sectionNum) !== depth) return;
    if (parent && !isDirectChildOf(s.sectionNum, parent)) return;
    // Level filter: depth 1 ↔ level 1, depth 2 ↔ level 2, depth 3 ↔ level 3
    if (s.level !== depth && !(s.level === 2 && depth === 2) && !(s.level === 3 && depth === 3)) {
      // Allow level/depth mismatch only if sectionNum depth matches (renamed customs)
      if (s.level !== depth) {
        // still include if num depth matches — already checked depthOf
      }
    }
    seen.add('c:' + s.id);
    items.push({ kind: 'custom', id: s.id, num: s.sectionNum, section: s });
  });

  items.sort((a, b) => compareSectionNums(a.num, b.num));
  return items;
}

/**
 * Assign sequential numbers under parent: parent.1, parent.2, ... (or 1,2,3 for depth 1).
 * Returns updated customs + numberOverrides. Guarantees unique numbers.
 */
function resequenceSiblings(
  parent: string,
  depth: number,
  ordered: Sibling[],
  allCustoms: CustomSection[],
  prevOverrides: NumberOverrides
): { customs: CustomSection[]; numberOverrides: NumberOverrides } {
  const numberOverrides: NumberOverrides = { ...prevOverrides };
  const customNumMap: Record<string, string> = {};
  const oldToNew: Record<string, string> = {}; // for cascading children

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

  // Cascade: when a level-2 parent number changes, shift its level-3 children
  if (depth === 2) {
    Object.entries(oldToNew).forEach(([oldNum, newNum]) => {
      if (oldNum === newNum) return;
      // fixed children under oldNum
      Object.entries(numberOverrides).forEach(([fid, fnum]) => {
        if (isDirectChildOf(fnum, oldNum)) {
          const tail = parseSectionNum(fnum).slice(2);
          numberOverrides[fid] = formatSectionNum([
            ...parseSectionNum(newNum),
            ...tail,
          ]);
        }
      });
      // also need fixed that still have template nums under old parent — handled via
      // resolve at display time if override set; set overrides for template children too
    });
  }

  let nextCustoms = allCustoms.map((s) => {
    if (customNumMap[s.id]) {
      return { ...s, sectionNum: customNumMap[s.id] };
    }
    // Cascade custom children when level-2 parent renumbered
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

/**
 * Insert a custom section immediately AFTER contextNum and renumber siblings
 * so NO two sections share a number.
 */
export function insertCustomAfter(opts: {
  major: number;
  contextNum: string;
  level: 1 | 2 | 3;
  title: string;
  content?: string;
  fixed: FixedSection[];
  customs: CustomSection[];
  numberOverrides: NumberOverrides;
}): InsertResult {
  const { major, level, title, content, fixed, customs } = opts;
  const contextNum = (opts.contextNum || String(major)).trim();
  const prevOverrides = opts.numberOverrides || {};

  // ── Level 1 major ───────────────────────────────────────────────────────
  if (level === 1) {
    const used = new Set<number>();
    fixed.forEach(([, lvl, num]) => {
      if (lvl === 1) {
        const p = parseSectionNum(num);
        if (p.length === 1) used.add(p[0]);
      }
    });
    customs.forEach((s) => {
      if (s.level === 1 || depthOf(s.sectionNum) === 1) {
        const p = parseSectionNum(s.sectionNum);
        if (p.length === 1) used.add(p[0]);
      }
    });
    // Also reserve majors 1..majorSection typical range from context
    const base = parseSectionNum(contextNum)[0] || major;
    let next = base + 1;
    while (used.has(next)) next += 1;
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

  // ── Level 2 / 3 ─────────────────────────────────────────────────────────
  const ctxParts = parseSectionNum(contextNum);
  let parent: string;
  const depth = level; // 2 or 3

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

  const siblings = collectSiblings(parent, depth, fixed, customs, prevOverrides);

  // Find insert position: after contextNum (or after nearest lower num)
  let insertAt = siblings.findIndex((it) => it.num === contextNum);
  if (insertAt < 0) {
    // Context might be parent itself (e.g. insert under 4.1)
    if (contextNum === parent || depthOf(contextNum) < depth) {
      insertAt = -1; // prepend after parent → first position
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

  // Seed customs list with the new section so resequence can map it
  const customsWithNew = [...customs, newSection];
  const { customs: nextCustoms, numberOverrides } = resequenceSiblings(
    parent,
    depth,
    ordered,
    customsWithNew,
    prevOverrides
  );

  const created = nextCustoms.find((s) => s.id === newId);
  const newSectionNum =
    created?.sectionNum || (parent ? `${parent}.${place + 1}` : String(place + 1));

  return {
    customs: nextCustoms,
    numberOverrides,
    newSectionNum,
  };
}

/**
 * Renumber custom sections after a delete (legacy path — customs only).
 */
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

/**
 * Delete a custom section and close the number gap under its parent.
 * Guarantees remaining siblings are uniquely numbered 1..n.
 */
export function deleteCustomAndResequence(opts: {
  major: number;
  idToDelete: string;
  fixed: FixedSection[];
  customs: CustomSection[];
  numberOverrides: NumberOverrides;
}): { customs: CustomSection[]; numberOverrides: NumberOverrides } {
  const { major, idToDelete, fixed } = opts;
  const target = opts.customs.find((s) => s.id === idToDelete);
  if (!target) {
    return { customs: opts.customs, numberOverrides: opts.numberOverrides };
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

  const siblings = collectSiblings(parent, depth, fixed, remaining, prevOverrides);
  return resequenceSiblings(parent, depth, siblings, remaining, prevOverrides);
}

/**
 * Remove a custom section. If 2-level, also remove 3-level children.
 */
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
