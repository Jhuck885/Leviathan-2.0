import type { CustomSection } from '@/components/OmSectionInsert';
import type { FixedSection } from './om-template';
import {
  compareSectionNums,
  depthOf,
  numberRowsInOrder,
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

type NumberOverrides = Record<string, string>;

export type RestoreLayout = {
  fixed: FixedSection[];
  customs: CustomSection[];
  numberOverrides: NumberOverrides;
  parentTitles?: Record<string, string>;
};

/** A removed section as the restore list shows it. */
export type RemovedItem = { id: string; num: string; title: string; depth: number };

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
 * The hidden ids a restore of `ids` brings back: each id, the hidden sections above it (a subsection
 * cannot print without its section) and the hidden sections under it (a section comes back whole).
 */
export function restoreClosure(ids: string[], hiddenIds: string[], fixed: FixedSection[]): string[] {
  const hidden = new Set(hiddenIds);
  const out = new Set<string>();
  ids.forEach((id) => {
    if (!hidden.has(id)) return;
    out.add(id);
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
  removedAfter?: RemovedAfter
): { customs: CustomSection[]; numberOverrides: NumberOverrides; hidden: string[]; removedAfter?: RemovedAfter; restored: string[] } {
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

  /**
   * From `at`, steps past template rows that come before `row` in the template (restored earlier
   * from the same spot) and the custom sections under them, so rows sharing an anchor keep template order.
   */
  const pastEarlier = (row: NumberingRow, at: number) => {
    let under = -1;
    while (at < order.length) {
      const r = order[at];
      const t = tNum(r);
      if (t && compareSectionNums(t, row.num) < 0) {
        under = r.depth;
        at += 1;
      } else if (!t && under >= 0 && r.depth > under) at += 1;
      else break;
    }
    return at;
  };

  back.forEach((row) => {
    let anchor: string | undefined = record[row.id];
    const seen = new Set<string>();
    while (anchor && !order.some((r) => r.id === anchor) && !seen.has(anchor)) {
      seen.add(anchor);
      anchor = anchor in record ? record[anchor] : undefined;
    }
    if (anchor === '') {
      order.splice(pastEarlier(row, 0), 0, row);
      return;
    }
    if (anchor) {
      const at = order.findIndex((r) => r.id === anchor);
      if (at >= 0) {
        order.splice(pastEarlier(row, at + 1), 0, row);
        return;
      }
    }
    // No record (a book saved before the record existed): right after the template row before it
    // (after that row's own subsections unless it is this row's parent).
    let prev = -1;
    order.forEach((r, i) => {
      const t = tNum(r);
      if (t && compareSectionNums(t, row.num) < 0) prev = i;
    });
    let at = prev + 1;
    if (prev >= 0 && order[prev].depth >= row.depth) {
      const depth = order[prev].depth;
      while (at < order.length && order[at].depth > depth && !tNum(order[at])) at += 1;
    }
    order.splice(at, 0, row);
  });

  const numbered = numberRowsInOrder(customs, order);
  let nextRecord: RemovedAfter | undefined = { ...record };
  Object.keys(nextRecord).forEach((id) => {
    if (restoredSet.has(id) || (id.startsWith('parent:') && order.some((r) => r.id === id))) delete nextRecord![id];
  });
  if (!Object.keys(nextRecord).length) nextRecord = undefined;
  return { ...numbered, hidden, removedAfter: nextRecord, restored };
}

/** The removed sections in template order with the number each would print with if restored now. */
export function removedItems(
  layout: RestoreLayout,
  hiddenIds: string[],
  titleOf: (id: string) => string,
  removedAfter?: RemovedAfter
): RemovedItem[] {
  const seen = new Set<string>();
  return hiddenIds
    .filter((id) => {
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    })
    .map((id) => {
      const t = templateNumOf(id, layout.fixed);
      const res = restoreRemoved(layout, hiddenIds, [id], removedAfter);
      const num = res.numberOverrides[id] || t;
      return { id, num, title: titleOf(id), depth: depthOf(t) || 1, t };
    })
    .sort((a, b) => compareSectionNums(a.t, b.t))
    .map(({ id, num, title, depth }) => ({ id, num, title, depth }));
}

/** The overrides with removedAfter set, or without the field when there is no record. */
export function withRemovedAfter<T extends { removedAfter?: RemovedAfter }>(overrides: T, removedAfter: RemovedAfter | undefined): T {
  const out = { ...overrides };
  if (removedAfter && Object.keys(removedAfter).length) out.removedAfter = removedAfter;
  else delete out.removedAfter;
  return out;
}
