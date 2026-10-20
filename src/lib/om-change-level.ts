import type { CustomSection } from '@/components/OmSectionInsert';
import type { FixedSection, SectionLevel } from './om-template';
import { isSoloPage } from './om-custom-buckets';
import {
  compareSectionNums,
  deleteCustomAndResequence,
  depthOf,
  inferReservedParents,
  insertCustomAfter,
  parentSlotId,
  reflowSectionNumbers,
  resolveFixedNum,
  type NumberOverrides,
} from './om-section-numbering';

export type LevelChangeResult = {
  customs: CustomSection[];
  numberOverrides: NumberOverrides;
  /** Set when the change is refused; customs and numberOverrides are then unchanged. */
  refused?: string;
};

const anchorOf = (s: CustomSection) => String(s.insertAfter || s.sectionNum || '').trim();

/** Numbered custom sections under a custom section (2.2.1 and 2.2.1.1 under 2.2), not text boxes or pages. */
export function customSubsections(target: CustomSection, customs: CustomSection[]): CustomSection[] {
  const prefix = target.sectionNum + '.';
  return customs.filter(
    (s) => s.id !== target.id && !s.box && !s.page && !isSoloPage(s) && s.sectionNum.startsWith(prefix)
  );
}

export function levelChangeConfirmText(target: CustomSection, nextLevel: SectionLevel, subsectionCount: number): string {
  const head = `Change ${target.sectionNum} "${target.title}" to Level ${nextLevel}?`;
  if (!subsectionCount) return `${head} TOC and numbering will update.`;
  const dir = nextLevel < target.level ? 'up' : 'down';
  return `${head} Its ${subsectionCount} subsection(s) move with it, one level ${dir} each, and keep their text. TOC and numbering will update.`;
}

/** The section printed just before `num` (fixed, template parent or custom), skipping `skip`. */
function previousShownNum(
  num: string,
  fixed: FixedSection[],
  customs: CustomSection[],
  numberOverrides: NumberOverrides,
  hiddenIds: string[],
  skip: Set<string>
): string | null {
  const hidden = new Set(hiddenIds);
  const nums: string[] = [];
  fixed.forEach(([id, , templateNum]) => {
    if (!hidden.has(id)) nums.push(resolveFixedNum(id, templateNum, numberOverrides));
  });
  inferReservedParents(fixed).forEach((templateNum) => {
    const kids = fixed.filter(([, , n]) => n.startsWith(templateNum + '.'));
    if (!kids.length || kids.every(([id]) => hidden.has(id))) return;
    nums.push(resolveFixedNum(parentSlotId(templateNum), templateNum, numberOverrides));
  });
  customs.forEach((s) => {
    if (s.box || s.page || isSoloPage(s) || skip.has(s.id)) return;
    nums.push(s.sectionNum);
  });
  let best: string | null = null;
  nums.forEach((n) => {
    if (compareSectionNums(n, num) >= 0) return;
    if (best === null || compareSectionNums(n, best) > 0) best = n;
  });
  return best;
}

/**
 * Changes the level of one custom section. Only the target changes level: its subsections and the
 * text boxes on it move with it and keep their content, one level up or down each, renumbered under
 * its new number. Going down, it becomes the last part of the section printed above it, so the text
 * keeps its place in the manual. The change is refused (with the subsection count) when a subsection
 * would go below level 4, when a section with subsections would become (or stop being) a level-1
 * major, or when there is no section above to put it under.
 */
export function changeCustomLevel(opts: {
  id: string;
  nextLevel: SectionLevel;
  major: number;
  fixed: FixedSection[];
  customs: CustomSection[];
  numberOverrides: NumberOverrides;
  hiddenIds?: string[];
}): LevelChangeResult | null {
  const target = opts.customs.find((s) => s.id === opts.id);
  if (!target) return null;
  const unchanged = (refused?: string): LevelChangeResult => ({
    customs: opts.customs,
    numberOverrides: opts.numberOverrides,
    ...(refused ? { refused } : {}),
  });
  if (target.level === opts.nextLevel) return unchanged();
  const nextLevel = opts.nextLevel;
  if (![1, 2, 3, 4].includes(nextLevel)) return unchanged(`Level ${nextLevel} is not a section level (1 to 4).`);

  const hiddenIds = opts.hiddenIds || [];
  const oldNum = target.sectionNum;
  const prefix = oldNum + '.';
  const curDepth = target.level === 1 ? 1 : depthOf(oldNum) || target.level;
  const kids = target.box ? [] : customSubsections(target, opts.customs);
  const label = `${oldNum} "${target.title}"`;

  if (kids.length) {
    if (curDepth === 1 || nextLevel === 1) {
      return unchanged(
        `Can't change ${label} to Level ${nextLevel}: it has ${kids.length} subsection(s), and a level-1 major can't take them along. Move or delete the subsections first.`
      );
    }
    const delta = nextLevel - curDepth;
    const deepest = Math.max(...kids.map((s) => depthOf(s.sectionNum)));
    if (deepest + delta > 4) {
      return unchanged(
        `Can't change ${label} to Level ${nextLevel}: it has ${kids.length} subsection(s), and the deepest would go below Level 4. Move or delete those subsections first.`
      );
    }
  }

  const kidIds = new Set(kids.map((s) => s.id));
  const carriedBoxes = target.box
    ? []
    : opts.customs.filter((s) => s.box && (anchorOf(s) === oldNum || anchorOf(s).startsWith(prefix)));
  const boxIds = new Set(carriedBoxes.map((s) => s.id));

  // Going down: after the section printed just above (2.2 -> last part of 2.1; 2.1.11 -> under 2.1.10).
  let contextNum = oldNum;
  if (nextLevel > curDepth && curDepth >= 2) {
    const skip = new Set([target.id, ...kidIds]);
    const prev = previousShownNum(oldNum, opts.fixed, opts.customs, opts.numberOverrides, hiddenIds, skip);
    if (!prev || depthOf(prev) < nextLevel - 1) {
      return unchanged(
        `Can't change ${label} to Level ${nextLevel}: there is no Level ${nextLevel - 1} section above it to put it under.`
      );
    }
    contextNum = prev;
  }

  const afterRemove = deleteCustomAndResequence({
    major: opts.major,
    idToDelete: opts.id,
    fixed: opts.fixed,
    customs: opts.customs.filter((s) => !boxIds.has(s.id)),
    numberOverrides: opts.numberOverrides,
    hiddenIds,
  });

  const inserted = insertCustomAfter({
    major: opts.major,
    contextNum,
    level: nextLevel,
    title: target.title,
    content: target.content,
    fixed: opts.fixed,
    customs: afterRemove.customs,
    numberOverrides: afterRemove.numberOverrides,
    hiddenIds,
  });
  if (inserted.refused) return unchanged(inserted.refused);

  const created = inserted.customs.find((s) => !afterRemove.customs.some((x) => x.id === s.id));
  if (!created) return { customs: inserted.customs, numberOverrides: inserted.numberOverrides };
  const newNum = created.sectionNum;
  const move = (n: string) => (n === oldNum ? newNum : n.startsWith(prefix) ? newNum + n.slice(oldNum.length) : n);

  const placed = inserted.customs.map((s) => (s.id === created.id ? { ...target, ...s, id: target.id } : s));
  if (!kids.length && !carriedBoxes.length) {
    return { customs: placed, numberOverrides: inserted.numberOverrides };
  }
  const movedKids = kids.map((s) => {
    const sectionNum = move(s.sectionNum);
    return {
      ...s,
      sectionNum,
      level: depthOf(sectionNum) as SectionLevel,
      ...(s.insertAfter ? { insertAfter: move(s.insertAfter) } : {}),
    };
  });
  const movedBoxes = carriedBoxes.map((s) => ({
    ...s,
    sectionNum: move(s.sectionNum),
    ...(s.insertAfter ? { insertAfter: move(s.insertAfter) } : {}),
  }));
  return reflowSectionNumbers(opts.fixed, [...placed, ...movedKids, ...movedBoxes], inserted.numberOverrides, hiddenIds);
}
