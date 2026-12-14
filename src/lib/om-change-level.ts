import type { CustomSection } from '@/components/OmSectionInsert';
import type { FixedSection, SectionLevel } from './om-template';
import { isSoloPage } from './om-custom-buckets';
import {
  compareSectionNums,
  deleteCustomAndResequence,
  depthOf,
  inferReservedParents,
  insertCustomAfter,
  parentHasKids,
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
  /** The level the section is actually placed at (capped below the requested level when needed). */
  placedLevel?: SectionLevel;
  /** The section number after the change, in the same numbering print uses. */
  placedNum?: string;
};

export type LevelPlacement = { level: SectionLevel; num: string };

const anchorOf = (s: CustomSection) => String(s.insertAfter || s.sectionNum || '').trim();

/** Numbered custom sections under a custom section (2.2.1 and 2.2.1.1 under 2.2), not text boxes or pages. */
export function customSubsections(target: CustomSection, customs: CustomSection[]): CustomSection[] {
  const prefix = target.sectionNum + '.';
  return customs.filter(
    (s) => s.id !== target.id && !s.box && !s.page && !isSoloPage(s) && s.sectionNum.startsWith(prefix)
  );
}


/**
 * The added sections a delete of `target` takes with it: every numbered section under it, except that deleting a
 * made-movable copy (unlockedFrom) takes only the copies under it, as deleting its template section would. The
 * sections the user added themselves stay.
 */
export function deletedWithSection(target: CustomSection, customs: CustomSection[]): CustomSection[] {
  const under = customSubsections(target, customs);
  return target.unlockedFrom ? under.filter((s) => s.unlockedFrom) : under;
}

/** Singular/plural copy for one or more subsections that move with a level change. */
export function subsectionMoveText(count: number, dir: 'up' | 'down'): string {
  if (count === 1) return `Its subsection moves with it, one level ${dir}, and keeps its text.`;
  return `Its ${count} subsections move with it, one level ${dir} each, and keep their text.`;
}

export function subsectionRefuseClause(count: number, kind: 'level-1' | 'too-deep'): string {
  if (kind === 'level-1') {
    if (count === 1) {
      return "it has a subsection, and a level-1 major can't take it along. Move or delete the subsection first.";
    }
    return `it has ${count} subsections, and a level-1 major can't take them along. Move or delete the subsections first.`;
  }
  if (count === 1) {
    return 'it has a subsection, and the deepest would go below Level 4. Move or delete that subsection first.';
  }
  return `it has ${count} subsections, and the deepest would go below Level 4. Move or delete those subsections first.`;
}

export function deleteSectionConfirmText(num: string, title: string, childCount: number, keptCount = 0): string {
  const kept = keptCount > 0 ? ` The ${keptCount === 1 ? 'section' : `${keptCount} sections`} you added under it stay${keptCount === 1 ? 's' : ''}.` : '';
  if (childCount <= 0) return `Delete section ${num} "${title}"? TOC and numbering will update.${kept}`;
  if (childCount === 1) return `Delete section ${num} "${title}" and its subsection? TOC and numbering will update.${kept}`;
  return `Delete section ${num} "${title}" and ${childCount} subsections? TOC and numbering will update.${kept}`;
}

/**
 * Confirm copy for a planned level change. Both the builder and the section-row
 * handler use this, and both pass `placed` from the edit already planned
 * (`changeCustomLevel` / `changeLevelEdit`), so the question names the level
 * that will actually be applied. A cap (requested L3, placed L2) says so. The resulting number comes right after the question
 * ('It becomes 1.1.'), including lower-level demotes. The heading drops the section number (the card
 * already shows the number) so a stored "2" is not quoted when the card says 2.0.
 */
export function levelChangeConfirmText(
  target: CustomSection,
  requestedLevel: SectionLevel,
  subsectionCount: number,
  placed: LevelPlacement
): string {
  const head = `Change "${target.title}" to Level ${placed.level}?`;
  const becomes = ` It becomes ${placed.num}.`;
  const cap =
    placed.level !== requestedLevel
      ? ` It can't go to Level ${requestedLevel} here: there's no Level ${requestedLevel - 1} section above it in this chapter.`
      : '';
  const kids = subsectionCount
    ? ` ${subsectionMoveText(subsectionCount, placed.level < target.level ? 'up' : 'down')}`
    : '';
  return `${head}${becomes}${cap}${kids} TOC and numbering will update.`;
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
    if (!kids.length || !parentHasKids(templateNum, fixed, hidden, customs, numberOverrides)) return;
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
 * keeps its place in the manual — including a level-1 section, which stays in the chapter it sits
 * after and never moves into the next major. An L3 is only placed under an L2 in that chapter;
 * otherwise the demote is capped at L2. A level-1 with no section printed before it in the book is refused. A level-1 takes its
 * subsections down with it. The change is also refused (with the subsection count) when a
 * subsection would go below level 4, when a section with subsections would become a
 * level-1 major, or when there is no section above to put it under.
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
    if (nextLevel === 1) {
      return unchanged(
        `Can't change ${label} to Level ${nextLevel}: ${subsectionRefuseClause(kids.length, 'level-1')}`
      );
    }
    // A level-1 takes its subsections down with it; its depth check runs once the placed level is known.
    const delta = nextLevel - curDepth;
    const deepest = Math.max(...kids.map((s) => depthOf(s.sectionNum)));
    if (curDepth > 1 && deepest + delta > 4) {
      return unchanged(
        `Can't change ${label} to Level ${nextLevel}: ${subsectionRefuseClause(kids.length, 'too-deep')}`
      );
    }
  }

  const kidIds = new Set(kids.map((s) => s.id));
  const carriedBoxes = target.box
    ? []
    : opts.customs.filter((s) => s.box && (anchorOf(s) === oldNum || anchorOf(s).startsWith(prefix)));
  const boxIds = new Set(carriedBoxes.map((s) => s.id));

  // Going down: after the section printed just above (2.2 -> last part of 2.1; 2.1.11 -> under 2.1.10).
  // A level-1 uses the same path so it stays in the chapter it sits after (1.1-1.4 + late L1 "2"
  // becomes 1.5 or 1.4.1, never 2.1 under the next template major).
  let contextNum = oldNum;
  let placeLevel = nextLevel;
  if (nextLevel > curDepth) {
    const skip = new Set([target.id, ...kidIds]);
    const prev = previousShownNum(oldNum, opts.fixed, opts.customs, opts.numberOverrides, hiddenIds, skip);
    if (curDepth >= 2) {
      if (!prev || depthOf(prev) < nextLevel - 1) {
        return unchanged(
          `Can't change ${label} to Level ${nextLevel}: there is no Level ${nextLevel - 1} section above it to put it under.`
        );
      }
      contextNum = prev;
    } else {
      // Stay in the chapter that prints before this L1. Cap at L2 when that chapter
      // has no L2. If nothing prints before it, refuse — placing after its own number
      // would jump the section into the next (or stand-in) major.
      if (!prev) {
        return unchanged(
          `Can't change "${target.title}" to Level ${nextLevel}: there is no section above it to put it under.`
        );
      }
      while (placeLevel > 2 && depthOf(prev) < placeLevel - 1) placeLevel -= 1;
      contextNum = prev;
      if (kids.length && Math.max(...kids.map((s) => depthOf(s.sectionNum))) + placeLevel - 1 > 4) {
        return unchanged(
          `Can't change ${label} to Level ${placeLevel}: ${subsectionRefuseClause(kids.length, 'too-deep')}`
        );
      }
    }
  }

  const placedOf = (customs: CustomSection[], numbers: NumberOverrides): LevelChangeResult => {
    const s = customs.find((c) => c.id === target.id);
    return {
      customs,
      numberOverrides: numbers,
      placedLevel: (s && [1, 2, 3, 4].includes(s.level) ? s.level : placeLevel) as SectionLevel,
      placedNum: s?.sectionNum || '',
    };
  };

  const afterRemove = deleteCustomAndResequence({
    major: opts.major,
    idToDelete: opts.id,
    fixed: opts.fixed,
    // The subsections go too: deleting a level-1 leaves them in the book, and they are re-added below under the new number.
    customs: opts.customs.filter((s) => !boxIds.has(s.id) && !kidIds.has(s.id)),
    numberOverrides: opts.numberOverrides,
    hiddenIds,
  });

  const inserted = insertCustomAfter({
    major: opts.major,
    contextNum,
    level: placeLevel,
    title: target.title,
    content: target.content,
    fixed: opts.fixed,
    customs: afterRemove.customs,
    numberOverrides: afterRemove.numberOverrides,
    hiddenIds,
  });
  if (inserted.refused) return unchanged(inserted.refused);

  const created = inserted.customs.find((s) => !afterRemove.customs.some((x) => x.id === s.id));
  if (!created) return placedOf(inserted.customs, inserted.numberOverrides);
  const newNum = created.sectionNum;
  const move = (n: string) => (n === oldNum ? newNum : n.startsWith(prefix) ? newNum + n.slice(oldNum.length) : n);

  const placed = inserted.customs.map((s) => (s.id === created.id ? { ...target, ...s, id: target.id } : s));
  if (!kids.length && !carriedBoxes.length) {
    return placedOf(placed, inserted.numberOverrides);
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
  const flowed = reflowSectionNumbers(opts.fixed, [...placed, ...movedKids, ...movedBoxes], inserted.numberOverrides, hiddenIds);
  return placedOf(flowed.customs, flowed.numberOverrides);
}

