import type { CustomSection } from '@/components/OmSectionInsert';
import type { FixedSection } from './om-template';
import {
  compareSectionNums,
  depthOf,
  inferReservedParents,
  numberRowsInOrder,
  parentSlotId,
  sectionRowsInOrder,
  type NumberingRow,
} from './om-section-numbering';

/**
 * Where each removed section sat: removed id -> id of the numbered row printed just before it when it
 * was removed ('' when it was first). Kept in sectionOverrides.removedAfter so a restore puts the
 * section back in its own place even when custom sections around it were renumbered. Print never
 * reads it. Books saved before it existed have none; their sections are restored by template order.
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
  before.forEach((row, i) => {
    if (row.kind === 'custom' || afterIds.has(row.id)) return;
    next[row.id] = i > 0 ? before[i - 1].id : '';
  });
  // Records of sections no longer hidden are dropped.
  const hidden = new Set(hiddenAfter);
  Object.keys(next).forEach((id) => {
    if (!hidden.has(id) && !id.startsWith('parent:')) delete next[id];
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
      if (num.startsWith(o + '.') || o.startsWith(num + '.')) out.add(other);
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

  /**
   * From `at`, steps past template rows that come before `row` in the template (restored earlier
   * from the same spot) and the custom sections under them, so rows sharing an anchor keep template order,
   * and past custom sections deeper than `row` that are not its own (they stay under the row before).
   */
  const pastEarlier = (row: NumberingRow, at: number) => {
    let under = -1;
    while (at < order.length) {
      const r = order[at];
      const t = tNum(r);
      if (t && compareSectionNums(t, row.num) < 0) {
        under = r.depth;
        at += 1;
      } else if (!t && ((under >= 0 && r.depth > under) || r.depth > row.depth)) at += 1;
      else break;
    }
    return at;
  };

  /** Where the record puts `row`, or -1 without a usable record. */
  const anchoredAt = (row: NumberingRow) => {
    let anchor: string | undefined = record[row.id];
    const seen = new Set<string>();
    while (anchor && !order.some((r) => r.id === anchor) && !seen.has(anchor)) {
      seen.add(anchor);
      anchor = anchor in record ? record[anchor] : undefined;
    }
    if (anchor === '') return pastEarlier(row, 0);
    const at = anchor ? order.findIndex((r) => r.id === anchor) : -1;
    return at >= 0 ? pastEarlier(row, at + 1) : -1;
  };

  back.forEach((row) => {
    // Its own custom sections come back under it; any other custom stays where it is.
    const ownIds = (under[row.id] || []).filter((id) => order.some((r) => r.id === id && r.kind === 'custom'));
    const own = ownIds.map((id) => order.find((r) => r.id === id)!);
    const ownSet = new Set(ownIds);
    for (let i = order.length - 1; i >= 0; i -= 1) if (ownSet.has(order[i].id)) order.splice(i, 1);
    let at = anchoredAt(row);
    // A stale anchor (moved past a template section that follows this one) is not used.
    if (at >= 0 && order.slice(0, at).some((r) => tNum(r) && compareSectionNums(tNum(r), row.num) > 0)) at = -1;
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
    order.splice(at, 0, row, ...own);
  });

  const numbered = numberRowsInOrder(customs, order);
  let nextRecord: RemovedAfter | undefined = { ...record };
  Object.keys(nextRecord).forEach((id) => {
    if (restoredSet.has(id) || (id.startsWith('parent:') && order.some((r) => r.id === id))) delete nextRecord![id];
  });
  if (!Object.keys(nextRecord).length) nextRecord = undefined;
  const live = new Set(customs.map((c) => c.id));
  let nextUnder: RemovedUnder | undefined = {};
  Object.entries(under).forEach(([id, list]) => {
    if (restoredSet.has(id) || (id.startsWith('parent:') && order.some((r) => r.id === id))) return;
    const kept = list.filter((c) => live.has(c));
    if (kept.length) nextUnder![id] = kept;
  });
  if (!Object.keys(nextUnder).length) nextUnder = undefined;
  return { ...numbered, hidden, removedAfter: nextRecord, removedUnder: nextUnder, restored };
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
  return items.sort((a, b) => compareSectionNums(a.num, b.num) || (a.heading ? -1 : b.heading ? 1 : 0));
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
