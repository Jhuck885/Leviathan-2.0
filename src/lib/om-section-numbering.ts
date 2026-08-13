import type { CustomSection } from '@/components/OmSectionInsert';
import type { FixedSection } from './om-template';

/** Parse "1.2.7" → [1, 2, 7] */
export function parseSectionNum(s: string): number[] {
  return s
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
  /** Fixed field id → new display section number after shift */
  numberOverrides: NumberOverrides;
  /** The new section number assigned to the inserted custom */
  newSectionNum: string;
};

function mergeNumberOverrides(
  prev: NumberOverrides,
  next: NumberOverrides
): NumberOverrides {
  return { ...prev, ...next };
}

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
 * Insert a custom section immediately AFTER contextNum and renumber everything
 * that follows under the same parent (fixed via numberOverrides, customs via sectionNum).
 *
 * Level 1 = major section (brand blue). Assigned as next whole number after context major.
 * Level 2 / 3 = existing subsection logic.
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

  // ── Level 1 major (brand blue heading) ──────────────────────────────────
  if (level === 1) {
    const ctxParts = parseSectionNum(contextNum);
    const base = ctxParts[0] || major;
    // Collect existing whole-number customs + fixed majors to pick next free major num
    const used = new Set<number>();
    fixed.forEach(([, lvl, num]) => {
      if (lvl === 1) {
        const p = parseSectionNum(num);
        if (p.length === 1) used.add(p[0]);
      }
    });
    customs.forEach((s) => {
      if (s.level === 1) {
        const p = parseSectionNum(s.sectionNum);
        if (p.length === 1) used.add(p[0]);
      }
    });
    let next = base + 1;
    while (used.has(next)) next += 1;
    const newSectionNum = String(next);
    const newId = 'c' + Date.now();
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
    return {
      customs: nextCustoms,
      numberOverrides: prevOverrides,
      newSectionNum,
    };
  }

  // ── Level 2 / 3 ─────────────────────────────────────────────────────────
  type Item =
    | { kind: 'fixed'; id: string; num: string }
    | { kind: 'custom'; id: string; num: string; section: CustomSection };

  const ctxParts = parseSectionNum(contextNum);

  let parent: string;
  if (level === 3) {
    if (ctxParts.length >= 2) {
      parent = formatSectionNum(ctxParts.slice(0, 2));
    } else {
      parent = `${major}.1`;
    }
  } else {
    parent = String(major);
  }

  const items: Item[] = [];

  fixed.forEach(([id, lvl, num]) => {
    if (lvl === 1) return;
    const display = resolveFixedNum(id, num, prevOverrides);
    if (level === 3) {
      if (isDirectChildOf(display, parent) || isDirectChildOf(num, parent)) {
        items.push({ kind: 'fixed', id, num: display });
      }
    } else {
      const p = parseSectionNum(display);
      if (p.length === 2 && p[0] === major) {
        items.push({ kind: 'fixed', id, num: display });
      }
    }
  });

  customs.forEach((s) => {
    if (s.level !== level) return;
    if (level === 3) {
      if (isDirectChildOf(s.sectionNum, parent)) {
        items.push({ kind: 'custom', id: s.id, num: s.sectionNum, section: s });
      }
    } else {
      const p = parseSectionNum(s.sectionNum);
      if (p.length === 2 && p[0] === major) {
        items.push({ kind: 'custom', id: s.id, num: s.sectionNum, section: s });
      }
    }
  });

  items.sort((a, b) => compareSectionNums(a.num, b.num));

  let insertAt = items.findIndex((it) => it.num === contextNum);
  if (insertAt < 0) {
    insertAt = -1;
    for (let i = 0; i < items.length; i++) {
      if (compareSectionNums(items[i].num, contextNum) <= 0) insertAt = i;
    }
  }
  const place = insertAt + 1;

  const newId = 'c' + Date.now();
  const newSection: CustomSection = {
    id: newId,
    sectionNum: 'PENDING',
    title: title.trim() || 'Untitled',
    content: content || '',
    level,
    insertAfter: contextNum,
  };

  const ordered: Item[] = [
    ...items.slice(0, place),
    { kind: 'custom', id: newId, num: 'PENDING', section: newSection },
    ...items.slice(place),
  ];

  const numberOverrides: NumberOverrides = { ...prevOverrides };
  const customNumMap: Record<string, string> = {};
  let newSectionNum = '';

  ordered.forEach((it, idx) => {
    const seq = idx + 1;
    const num = level === 3 ? `${parent}.${seq}` : `${major}.${seq}`;

    if (it.kind === 'fixed') {
      numberOverrides[it.id] = num;
    } else {
      customNumMap[it.id] = num;
      if (it.id === newId) newSectionNum = num;
    }
  });

  const nextCustoms = customs.map((s) => {
    if (customNumMap[s.id]) {
      return { ...s, sectionNum: customNumMap[s.id] };
    }
    return s;
  });

  nextCustoms.push({
    ...newSection,
    sectionNum: newSectionNum || `${parent}.1`,
  });

  nextCustoms.sort((a, b) => compareSectionNums(a.sectionNum, b.sectionNum));

  return {
    customs: nextCustoms,
    numberOverrides: mergeNumberOverrides(prevOverrides, numberOverrides),
    newSectionNum: newSectionNum || `${parent}.1`,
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

  // Level 1 majors — just remove, no fixed renumber
  if (target.level === 1) {
    return {
      customs: opts.customs.filter((s) => s.id !== idToDelete),
      numberOverrides: opts.numberOverrides,
    };
  }

  let remaining = opts.customs.filter((s) => s.id !== idToDelete);
  if (target.level === 2) {
    const prefix = target.sectionNum + '.';
    remaining = remaining.filter((s) => !s.sectionNum.startsWith(prefix));
  }

  const level = target.level;
  const parent = parentOf(target.sectionNum);
  const prevOverrides = { ...opts.numberOverrides };

  type Item =
    | { kind: 'fixed'; id: string; num: string }
    | { kind: 'custom'; id: string; num: string; section: CustomSection };

  const items: Item[] = [];

  fixed.forEach(([id, lvl, num]) => {
    if (lvl === 1) return;
    const display = resolveFixedNum(id, num, prevOverrides);
    if (level === 3 && isDirectChildOf(display, parent)) {
      items.push({ kind: 'fixed', id, num: display });
    } else if (level === 2) {
      const p = parseSectionNum(display);
      if (p.length === 2 && p[0] === major) items.push({ kind: 'fixed', id, num: display });
    }
  });

  remaining.forEach((s) => {
    if (s.level !== level) return;
    if (level === 3 && isDirectChildOf(s.sectionNum, parent)) {
      items.push({ kind: 'custom', id: s.id, num: s.sectionNum, section: s });
    } else if (level === 2) {
      const p = parseSectionNum(s.sectionNum);
      if (p.length === 2 && p[0] === major) {
        items.push({ kind: 'custom', id: s.id, num: s.sectionNum, section: s });
      }
    }
  });

  items.sort((a, b) => compareSectionNums(a.num, b.num));

  const numberOverrides = { ...prevOverrides };
  const customNumMap: Record<string, string> = {};

  items.forEach((it, idx) => {
    const seq = idx + 1;
    const num = level === 3 ? `${parent}.${seq}` : `${major}.${seq}`;
    if (it.kind === 'fixed') numberOverrides[it.id] = num;
    else customNumMap[it.id] = num;
  });

  const nextCustoms = remaining.map((s) =>
    customNumMap[s.id] ? { ...s, sectionNum: customNumMap[s.id] } : s
  );
  nextCustoms.sort((a, b) => compareSectionNums(a.sectionNum, b.sectionNum));

  return { customs: nextCustoms, numberOverrides };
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
