import type { CustomSection } from '@/components/OmSectionInsert';
import type { FixedSection } from './om-template';
import type { BuilderEdit } from './om-builder-edits';
import { isSoloPage } from './om-solo-page';
import {
  compareSectionNums,
  depthOf,
  displaySectionNum,
  inferReservedParents,
  numberRowsInOrder,
  parentSlotId,
  sectionRowsInOrder,
  type NumberingRow,
} from './om-section-numbering';

/**
 * Where each removed section sat: removed id -> id of the numbered row printed just before it when it
 * was removed ('' when it was first). Kept in sectionOverrides.removedAfter so a restore puts the
 * section back in its own place even when custom sections around it were renumbered. The custom
 * sections a removed section owns (removedUnder) are recorded the same way, by custom id, so each
 * comes back to its own place too. Print never reads it. Books saved before it existed have none;
 * their sections are restored by template order.
 */
export type RemovedAfter = Record<string, string>;

/**
 * The custom sections that sat under each removed section when it was removed: removed id -> custom
 * ids in print order. Kept in sectionOverrides.removedUnder so a restore takes back only its own
 * customs, not ones added after its anchor while it was removed. Editor-only; print never reads it.
 */
export type RemovedUnder = Record<string, string[]>;

type NumberOverrides = Record<string, string>;

export type RestoreLayout = {
  fixed: FixedSection[];
  customs: CustomSection[];
  numberOverrides: NumberOverrides;
  parentTitles?: Record<string, string>;
};

/** A removed section as the restore list shows it. */
export type RemovedItem = {
  id: string;
  num: string;
  title: string;
  depth: number;
  /** A parent heading with no body ('parent:1.3'), off the page because all its subsections are removed. Its Restore brings them all back. */
  heading?: boolean;
  /** How many added sections were hidden with this major and come back with it. */
  added?: number;
  /** How many full pages were hidden with this major and come back with it. */
  pages?: number;
  /** A major's row as the Delete confirm names it: "Section 4.0 — Maintenance", with the number the book showed when it was deleted. */
  label?: string;
};

/** The template number of a template section or of a reserved parent heading ('parent:5.12'). */
function templateNumOf(id: string, fixed: FixedSection[]): string {
  if (id.startsWith('parent:')) return id.slice(7);
  const hit = fixed.find(([fid]) => fid === id);
  if (hit) return hit[2];
  const m = /^s(\d+(?:_\d+)*)$/.exec(id);
  return m ? m[1].replace(/_/g, '.') : '';
}

/**
 * The removedAfter record after hiding more sections: each row that leaves the page records the row
 * printed just before it. Rows still on the page keep no record. Returns undefined when nothing is
 * recorded, so a book that never removed a section keeps no field.
 */
export function recordRemoved(
  layout: RestoreLayout,
  hiddenBefore: string[],
  hiddenAfter: string[],
  prev?: RemovedAfter
): RemovedAfter | undefined {
  const before = sectionRowsInOrder(layout.fixed, layout.customs, layout.numberOverrides, hiddenBefore, layout.parentTitles);
  const afterIds = new Set(
    sectionRowsInOrder(layout.fixed, layout.customs, layout.numberOverrides, hiddenAfter, layout.parentTitles).map((r) => r.id)
  );
  const next: RemovedAfter = { ...(prev || {}) };
  const earlier = prev || {};
  const wasHidden = new Set(hiddenBefore);
  const liveIds = new Set(layout.customs.map((c) => c.id));
  /** From `at`, follows rows removed earlier that were recorded right after it (the last in template order). */
  const pastRemovedEarlier = (at: string, self: string) => {
    const seen = new Set<string>([self]);
    for (;;) {
      const after = Object.keys(earlier).filter(
        (id) => earlier[id] === at && !seen.has(id) && (wasHidden.has(id) || id.startsWith('parent:') || liveIds.has(id))
      );
      if (!after.length) return at;
      const tpl = after.filter((id) => !liveIds.has(id)).sort((a, b) => compareSectionNums(templateNumOf(a, layout.fixed), templateNumOf(b, layout.fixed)));
      at = tpl.length ? tpl[tpl.length - 1] : after[after.length - 1];
      seen.add(at);
    }
  };
  // Rows above the current one: a removed row owns the custom sections under it (as recordRemovedUnder).
  const stack: { removed: boolean; depth: number }[] = [];
  before.forEach((row, i) => {
    while (stack.length && stack[stack.length - 1].depth >= row.depth) stack.pop();
    const at = i > 0 ? before[i - 1].id : '';
    if (row.kind !== 'custom') {
      stack.push({ removed: !afterIds.has(row.id), depth: row.depth });
      if (!afterIds.has(row.id)) next[row.id] = at;
      return;
    }
    // A custom under a removed row records where it sat, unless an earlier removal already did. When
    // rows removed earlier sat right after that row, they were before this custom: it records the last
    // of them, so a restore puts them back ahead of it.
    if (stack.length && stack[stack.length - 1].removed && !(row.id in next)) next[row.id] = pastRemovedEarlier(at, row.id);
  });
  // Records of sections no longer hidden are dropped; a custom's record stays while the custom exists.
  const hidden = new Set(hiddenAfter);
  Object.keys(next).forEach((id) => {
    if (!hidden.has(id) && !id.startsWith('parent:') && !liveIds.has(id)) delete next[id];
  });
  Object.keys(next).forEach((id) => {
    if (id.startsWith('parent:') && afterIds.has(id)) delete next[id];
  });
  return Object.keys(next).length ? next : undefined;
}

/**
 * The removedUnder record after hiding more sections: each custom section under a row that leaves the
 * page (and under no row that stays) is recorded with the deepest such row. A custom already recorded
 * with a section still removed keeps that record. Returns undefined when nothing is recorded.
 */
export function recordRemovedUnder(
  layout: RestoreLayout,
  hiddenBefore: string[],
  hiddenAfter: string[],
  prev?: RemovedUnder
): RemovedUnder | undefined {
  const before = sectionRowsInOrder(layout.fixed, layout.customs, layout.numberOverrides, hiddenBefore, layout.parentTitles);
  const afterIds = new Set(
    sectionRowsInOrder(layout.fixed, layout.customs, layout.numberOverrides, hiddenAfter, layout.parentTitles).map((r) => r.id)
  );
  const hidden = new Set(hiddenAfter);
  const next: RemovedUnder = {};
  Object.entries(prev || {}).forEach(([id, list]) => {
    if (hidden.has(id) || (id.startsWith('parent:') && !afterIds.has(id))) next[id] = list.slice();
  });
  const taken = new Set(Object.values(next).flat());
  // Rows above the current one: a removed row owns the customs under it; a row that stays (id null) owns none.
  const stack: { id: string | null; depth: number }[] = [];
  before.forEach((row) => {
    while (stack.length && stack[stack.length - 1].depth >= row.depth) stack.pop();
    if (row.kind !== 'custom') {
      stack.push({ id: afterIds.has(row.id) ? null : row.id, depth: row.depth });
      return;
    }
    const owner = stack.length ? stack[stack.length - 1].id : null;
    if (!owner || taken.has(row.id)) return;
    (next[owner] = next[owner] || []).push(row.id);
    taken.add(row.id);
  });
  return Object.keys(next).length ? next : undefined;
}

/**
 * The hidden ids a restore of `ids` brings back: each id, the hidden sections above it (a subsection
 * cannot print without its section) and the hidden sections under it (a section comes back whole).
 * A parent heading with no body ('parent:1.3') brings back its removed subsections and the sections above it.
 */
export function restoreClosure(ids: string[], hiddenIds: string[], fixed: FixedSection[]): string[] {
  const hidden = new Set(hiddenIds);
  const out = new Set<string>();
  ids.forEach((id) => {
    if (hidden.has(id)) out.add(id);
    else if (!id.startsWith('parent:')) return;
    const num = templateNumOf(id, fixed);
    if (!num) return;
    hiddenIds.forEach((other) => {
      if (out.has(other)) return;
      const o = templateNumOf(other, fixed);
      if (!o) return;
      // Same template num (s1_7 and parent:1.7) or a dotted prefix (parent/child).
      if (o === num || num.startsWith(o + '.') || o.startsWith(num + '.')) out.add(other);
    });
  });
  return hiddenIds.filter((id) => out.has(id));
}

/**
 * Restores removed sections to their own places. Each row that comes back goes just after the row
 * recorded before it when it was removed (following the record through rows still removed); with no
 * usable record it goes right after the template row before it. Then the whole book is renumbered in that order, the same way a
 * delete renumbers it, so the TOC, print and the canvas show the new numbers.
 */
export function restoreRemoved(
  layout: RestoreLayout,
  hiddenIds: string[],
  ids: string[],
  removedAfter?: RemovedAfter,
  removedUnder?: RemovedUnder
): {
  customs: CustomSection[];
  numberOverrides: NumberOverrides;
  hidden: string[];
  removedAfter?: RemovedAfter;
  removedUnder?: RemovedUnder;
  restored: string[];
} {
  const { fixed, customs, numberOverrides, parentTitles } = layout;
  const restored = restoreClosure(ids, hiddenIds, fixed);
  const restoredSet = new Set(restored);
  const hidden = hiddenIds.filter((id) => !restoredSet.has(id));
  const current = sectionRowsInOrder(fixed, customs, numberOverrides, hiddenIds, parentTitles);
  const currentIds = new Set(current.map((r) => r.id));
  const back = sectionRowsInOrder(fixed, customs, {}, hidden, parentTitles)
    .filter((r) => r.kind !== 'custom' && !currentIds.has(r.id))
    .map((r) => {
      const t = templateNumOf(r.id, fixed) || r.num;
      return { ...r, num: t, depth: depthOf(t) || r.depth };
    })
    .sort((a, b) => compareSectionNums(a.num, b.num) || (a.kind === 'parent' ? -1 : 1));

  const order: NumberingRow[] = current.slice();
  const tNum = (row: NumberingRow) => (row.kind === 'custom' ? '' : templateNumOf(row.id, fixed));
  const record = removedAfter || {};
  const under = removedUnder || {};

  const ownerOf = new Map<string, string>();
  Object.entries(under).forEach(([owner, list]) => list.forEach((id) => ownerOf.set(id, owner)));
  const ownedElsewhere = (id: string, owner: string) => ownerOf.has(id) && ownerOf.get(id) !== owner;
  const backIds = new Set(back.map((r) => r.id));
  /** Customs owned by a section that stays removed: parked away from their place until it comes back. */
  const parked = new Set([...ownerOf].filter(([, owner]) => !backIds.has(owner)).map(([id]) => id));

  /**
   * From `at`, steps past template rows that come before `row` in the template (restored earlier
   * from the same spot) and the custom sections under them, so rows sharing an anchor keep template order,
   * and past custom sections deeper than `row` that are not its own (they stay under the row before).
   */
  const pastEarlier = (row: NumberingRow, at: number, atStart = false) => {
    let under = -1;
    while (at < order.length) {
      const r = order[at];
      const t = tNum(r);
      if (t && compareSectionNums(t, row.num) < 0) {
        under = r.depth;
        at += 1;
      } else if (!t && ((under >= 0 && r.depth > under) || (!atStart && r.depth > row.depth))) at += 1;
      // At the start of the book there is no row before for deeper customs to stay under.
      else break;
    }
    return at;
  };

  /**
   * The row an anchor stands for now: the anchor itself when it is on the page in its place, else the
   * row recorded before it (followed through rows still removed, and through custom sections parked
   * elsewhere because the section that owns them is still removed).
   */
  const resolveAnchor = (start: string | undefined) => {
    let anchor = start;
    const seen = new Set<string>();
    while (anchor && (parked.has(anchor) || !order.some((r) => r.id === anchor)) && !seen.has(anchor)) {
      seen.add(anchor);
      anchor = anchor in record ? record[anchor] : undefined;
    }
    return anchor;
  };

  /** Where the record puts `row`, or -1 without a usable record. */
  const anchoredAt = (row: NumberingRow) => {
    const anchor = resolveAnchor(record[row.id]);
    if (anchor === '') return pastEarlier(row, 0, true);
    const at = anchor ? order.findIndex((r) => r.id === anchor) : -1;
    if (at < 0) return -1;
    // L1 intercalate can promote the pin custom to a major while this section is still
    // removed. That major is no longer a valid "after" pin — use template order instead.
    const arow = order[at];
    if (row.kind !== 'custom' && arow.kind === 'custom' && arow.depth === 1) return -1;
    return pastEarlier(row, at + 1);
  };

  /**
   * Its own custom sections come back with it (removedUnder), each with the custom sections nested
   * under it now (added or kept while it was removed). One that was changed to a level that cannot sit
   * under it (not deeper than it, or deeper than its level + 1 when it did not sit right after it)
   * stays where it is. Any other custom stays where it is.
   */
  const blocks = new Map<string, NumberingRow[][]>();
  const taken = new Set<string>();
  back.forEach((row) => {
    const own = new Set(under[row.id] || []);
    if (!own.size) return;
    const list: NumberingRow[][] = [];
    order.forEach((r, i) => {
      if (r.kind !== 'custom' || !own.has(r.id) || taken.has(r.id)) return;
      // (A custom that sat right after the row it is under was recorded that deep and goes back as it was.)
      if (r.depth <= row.depth || (r.depth > row.depth + 1 && record[r.id] !== row.id)) return;
      const block = [r];
      // Nested customs come along. One owned by another section coming back in this restore stays (with
      // the customs nested under it) for that section to take, and the scan goes on, so the customs after
      // it still come along. One whose section stays removed comes along too, so it is never left without
      // its parent; that section takes it back when it is restored.
      for (let j = i + 1; j < order.length && order[j].kind === 'custom' && order[j].depth > r.depth; j += 1) {
        if (ownedElsewhere(order[j].id, row.id) && backIds.has(ownerOf.get(order[j].id)!)) {
          const d = order[j].depth;
          while (j + 1 < order.length && order[j + 1].kind === 'custom' && order[j + 1].depth > d) j += 1;
          continue;
        }
        block.push(order[j]);
      }
      block.forEach((b) => taken.add(b.id));
      list.push(block);
    });
    if (list.length) blocks.set(row.id, list);
  });
  for (let i = order.length - 1; i >= 0; i -= 1) if (taken.has(order[i].id)) order.splice(i, 1);

  back.forEach((row) => {
    let at = anchoredAt(row);
    // A stale anchor (one that would put this row after a template section that follows it, or before
    // one that comes ahead of it, such as its own section) is not used: template sections keep their order.
    if (at >= 0 && order.slice(0, at).some((r) => tNum(r) && compareSectionNums(tNum(r), row.num) > 0)) at = -1;
    if (at >= 0 && order.slice(at).some((r) => tNum(r) && compareSectionNums(tNum(r), row.num) < 0)) at = -1;
    if (at < 0) {
      // No usable record (a book saved before the record existed): right after the template row
      // before it and the custom sections deeper than this row that follow it.
      let prev = -1;
      order.forEach((r, i) => {
        const t = tNum(r);
        if (t && compareSectionNums(t, row.num) < 0) prev = i;
      });
      at = prev + 1;
      while (at < order.length && !tNum(order[at]) && order[at].depth > row.depth) at += 1;
    }
    order.splice(at, 0, row);
  });

  // Then each own custom goes back to its own place: just after the row recorded before it (past the
  // rows nested under that row), inside its section. Template rows and earlier customs are back by now,
  // so a one-by-one restore puts it where Restore all does.
  back.forEach((row) => {
    (blocks.get(row.id) || []).forEach((block) => {
      const head = block[0];
      const ownerAt = order.findIndex((r) => r.id === row.id);
      let end = ownerAt + 1;
      while (end < order.length && order[end].depth > row.depth) end += 1;
      const anchor = resolveAnchor(record[head.id]);
      const a = anchor ? order.findIndex((r) => r.id === anchor) : -1;
      let at: number;
      if (a >= ownerAt && a < end) {
        at = a + 1;
        while (at < end && order[at].depth > head.depth) at += 1;
      } else {
        // No record of its own (a record kept before customs had one): just before the template row
        // that was recorded after it, else at the end of its section.
        const next = order.findIndex((r, i) => i > ownerAt && i < end && backIds.has(r.id) && record[r.id] === head.id);
        at = next >= 0 ? next : end;
      }
      order.splice(at, 0, ...block);
    });
  });

  const numbered = numberRowsInOrder(customs, order);
  const live = new Set(customs.map((c) => c.id));
  let nextUnder: RemovedUnder | undefined = {};
  Object.entries(under).forEach(([id, list]) => {
    if (restoredSet.has(id) || (id.startsWith('parent:') && order.some((r) => r.id === id))) return;
    const kept = list.filter((c) => live.has(c));
    if (kept.length) nextUnder![id] = kept;
  });
  // A custom keeps its record only while a removed section still owns it.
  const stillOwned = new Set(Object.values(nextUnder).flat());
  let nextRecord: RemovedAfter | undefined = { ...record };
  Object.keys(nextRecord).forEach((id) => {
    if (restoredSet.has(id) || (id.startsWith('parent:') && order.some((r) => r.id === id))) delete nextRecord![id];
    else if (live.has(id) && !stillOwned.has(id)) delete nextRecord![id];
  });
  if (!Object.keys(nextRecord).length) nextRecord = undefined;
  if (!Object.keys(nextUnder).length) nextUnder = undefined;
  return { ...numbered, hidden, removedAfter: nextRecord, removedUnder: nextUnder, restored };
}

/**
 * A restore as a builder edit: the sections after it and the numbers and hidden ids it started from,
 * so zipBuilderEdit keeps a page placed before or after a section with that section as the restore
 * renumbers it (a page before 5.3 stored as 5.2 while 5.2 was removed goes back to 5.3).
 */
export function restoredEdit(
  was: { numbers: NumberOverrides; hidden: string[] },
  res: { customs: CustomSection[]; numberOverrides: NumberOverrides; hidden: string[] }
): BuilderEdit {
  return { customs: res.customs, numbers: res.numberOverrides, hidden: res.hidden, was };
}

/**
 * The removed sections in template order with their master (template) numbers, the numbers people
 * know them by. A restore can land under another number; the list says numbers update.
 */
export function removedItems(fixed: FixedSection[], hiddenIds: string[], titleOf: (id: string) => string): RemovedItem[] {
  const seen = new Set<string>();
  const items: RemovedItem[] = hiddenIds
    .filter((id) => {
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    })
    .map((id) => {
      const num = templateNumOf(id, fixed);
      return { id, num, title: titleOf(id), depth: depthOf(num) || 1 };
    });
  // Parent headings with no body leave with their last subsection: each gets its own row, so no
  // subsection row shows without the row of its parent above it.
  inferReservedParents(fixed).forEach((num) => {
    const kids = fixed.filter(([, , n]) => n.startsWith(num + '.'));
    if (!kids.length || !kids.every(([id]) => seen.has(id))) return;
    const id = parentSlotId(num);
    if (seen.has(id)) return;
    seen.add(id);
    items.push({ id, num, title: titleOf(id), depth: depthOf(num) || 2, heading: true });
  });
  items.sort((a, b) => compareSectionNums(a.num, b.num) || (a.heading ? -1 : b.heading ? 1 : 0));
  // sN and parent:N share a template num: one list row (the reserved-parent heading when all kids are off the page).
  const hiddenSet = new Set(hiddenIds);
  const reserved = inferReservedParents(fixed);
  const nums: string[] = [];
  const byNum = new Map<string, RemovedItem[]>();
  items.forEach((item) => {
    const group = byNum.get(item.num);
    if (group) group.push(item);
    else {
      byNum.set(item.num, [item]);
      nums.push(item.num);
    }
  });
  return nums.map((num) => {
    const group = byNum.get(num) as RemovedItem[];
    const kids = fixed.filter(([, , n]) => n.startsWith(num + '.'));
    const allKidsHidden = kids.length > 0 && kids.every(([id]) => hiddenSet.has(id));
    if (reserved.includes(num) && allKidsHidden) {
      const id = parentSlotId(num);
      const titled = group.find((g) => g.id === id) || group[0];
      return { id, num, title: titleOf(id) || titled.title, depth: depthOf(num) || titled.depth || 2, heading: true };
    }
    if (group.length === 1) return group[0];
    return group.find((g) => g.heading || g.id === parentSlotId(num)) || group[0];
  });
}

/**
 * How many removed sections the Restore list and "N removed." count: heading rows are listed
 * for context but not counted, and sN / parent:N aliases count once (same as on main when a
 * body-less parent is off the page because its kids were removed).
 */
export function removedSectionCount(fixed: FixedSection[], hiddenIds: string[]): number {
  return removedItems(fixed, hiddenIds, () => '').filter((item) => !item.heading).length;
}

/** The overrides with removedUnder set, or without the field when there is no record. */
export function withRemovedUnder<T extends { removedUnder?: RemovedUnder }>(overrides: T, removedUnder: RemovedUnder | undefined): T {
  const out = { ...overrides };
  if (removedUnder && Object.keys(removedUnder).length) out.removedUnder = removedUnder;
  else delete out.removedUnder;
  return out;
}

/** The overrides with removedAfter set, or without the field when there is no record. */
export function withRemovedAfter<T extends { removedAfter?: RemovedAfter }>(overrides: T, removedAfter: RemovedAfter | undefined): T {
  const out = { ...overrides };
  if (removedAfter && Object.keys(removedAfter).length) out.removedAfter = removedAfter;
  else delete out.removedAfter;
  return out;
}

/**
 * The overrides without any record of these custom sections: the user changed their level or moved
 * them while their section was removed, so a restore leaves them where the user put them.
 */
export function forgetRemovedCustoms<T extends { removedAfter?: RemovedAfter; removedUnder?: RemovedUnder }>(overrides: T, ids: string[]): T {
  const drop = new Set(ids);
  const under = overrides.removedUnder;
  const after = overrides.removedAfter;
  if (!drop.size || (!Object.values(under || {}).some((l) => l.some((id) => drop.has(id))) && !Object.keys(after || {}).some((id) => drop.has(id)))) return overrides;
  const nextUnder: RemovedUnder = {};
  Object.entries(under || {}).forEach(([id, list]) => {
    const kept = list.filter((c) => !drop.has(c));
    if (kept.length) nextUnder[id] = kept;
  });
  const nextAfter: RemovedAfter = {};
  Object.entries(after || {}).forEach(([id, at]) => {
    if (!drop.has(id)) nextAfter[id] = at;
  });
  return withRemovedAfter(withRemovedUnder(overrides, nextUnder), nextAfter);
}

/** What the book was right after Restore all, by identity: sections, overrides, text and images. */
export type RestoreUndoMark = { customs: unknown; overrides: unknown; fields: unknown; mediaMap: unknown };

/** Restore all's Undo still applies only while none of these changed since (any edit ends it). */
export function restoreUndoStillValid(after: RestoreUndoMark, now: RestoreUndoMark): boolean {
  return after.customs === now.customs && after.overrides === now.overrides && after.fields === now.fields && after.mediaMap === now.mediaMap;
}

/**
 * Restore all's Undo after a save attempt: a Save Draft the server kept ends it only when that save
 * sent the restored book (`sent`: the sections and overrides it sent, by identity, against `after`).
 * A Save Draft sent before Restore all (still in flight when it was clicked) keeps it: the server holds
 * the book from before. A save that failed or stayed in this browser, and an AutoSave, keep it too.
 */
export function restoreUndoAfterSave<T extends { after?: { customs: unknown; overrides: unknown } }>(
  undo: T | null,
  save: { silent: boolean; kept: boolean; sent: { customs: unknown; overrides: unknown } }
): T | null {
  if (!undo || save.silent || !save.kept) return undo;
  return undo.after && undo.after.customs === save.sent.customs && undo.after.overrides === save.sent.overrides ? null : undo;
}

/**
 * The restore list as it shows: each removed major's row named as its Delete confirm named it ("Section 4.0 —
 * Maintenance"), with the number the book showed when it was deleted (books from before that was kept: its
 * template number), and the added sections and pages hidden with it (they come back with it).
 */
export function removedItemsWithAdded(
  items: RemovedItem[],
  overrides: { hiddenCustoms?: { with: string; section: { page?: boolean; sectionNum?: string; insertAfter?: string; id?: string } }[]; removedShown?: Record<string, string> }
): RemovedItem[] {
  const added = new Map<string, number>();
  const pages = new Map<string, number>();
  (overrides.hiddenCustoms || []).forEach((h) => {
    const into = isSoloPage(h.section) ? pages : added;
    into.set(h.with, (into.get(h.with) || 0) + 1);
  });
  return items.map((item) => {
    if (item.depth !== 1 || !/^s\d+$/.test(item.id)) return item;
    const shown = (overrides.removedShown?.[item.id] || '').trim() || item.num;
    return {
      ...item,
      label: `Section ${displaySectionNum(shown)} \u2014 ${item.title}`,
      ...(added.has(item.id) ? { added: added.get(item.id) } : {}),
      ...(pages.has(item.id) ? { pages: pages.get(item.id) } : {}),
    };
  });
}
