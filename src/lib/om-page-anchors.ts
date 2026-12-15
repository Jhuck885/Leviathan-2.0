import type { CustomSection } from '@/components/OmSectionInsert';
import type { FixedSection } from './om-template';
import { isSoloPage } from './om-solo-page';
import { compareSectionNums, inferReservedParents, parentHasKids, parentSlotId } from './om-section-numbering';

/**
 * A section a page can be placed before or after. key is the number a page stores for it: the
 * template number for a template major (the major card, the canvas and print use it), the shown
 * number for anything else. A custom section is also known by its id (custom: true), which a page
 * stores once the section's number changes, so it cannot be mistaken for a template major that
 * still uses the same number. A parent-only heading (5.10, 1.3, parent: true) takes pages before
 * it only: a page after it has always printed at the end.
 */
export type PageAnchorSlot = { id: string; key: string; custom?: boolean; parent?: boolean };

/** The parts of a custom section the anchors read. */
type AnchorCustom = { id: string; sectionNum: string; box?: boolean; page?: boolean; insertAfter?: string; insertBefore?: string };

export type PageAnchorsBefore = { numberOverrides?: Record<string, string>; hiddenIds?: string[] };

/** Every shown section a page can be placed at, in document order. */
export function pageAnchorSlots(
  fixed: FixedSection[],
  customs: AnchorCustom[],
  numbers: Record<string, string>,
  hiddenIds: string[]
): PageAnchorSlot[] {
  const hidden = new Set(hiddenIds || []);
  const shown = (id: string, fallback: string) => (numbers[id] || '').trim() || fallback;
  const rows: (PageAnchorSlot & { num: string })[] = [];
  fixed.forEach(([id, level, num]) => {
    if (hidden.has(id)) return;
    const major = level === 1 ? /^s(\d+)$/.exec(id) : null;
    const at = shown(id, num);
    rows.push({ id, key: major ? major[1] : at, num: at });
  });
  inferReservedParents(fixed).forEach((templateNum) => {
    const prefix = templateNum + '.';
    const kids = fixed.filter(([, , n]) => n.startsWith(prefix));
    if (!kids.length || !parentHasKids(templateNum, fixed, hidden, customs, numbers)) return;
    const slot = parentSlotId(templateNum);
    const at = shown(slot, templateNum);
    rows.push({ id: slot, key: at, num: at, parent: true });
  });
  customs.forEach((s) => {
    if (s.box || isSoloPage(s)) return;
    const at = String(s.sectionNum || '');
    if (!at) return;
    rows.push({ id: s.id, key: at, num: at, custom: true });
  });
  // Same order as the renumbering: by shown number, a template section before a custom on a tie.
  rows.sort((a, b) => compareSectionNums(a.num, b.num) || (!!a.custom === !!b.custom ? 0 : a.custom ? 1 : -1));
  return rows.map(({ id, key, custom, parent }) => ({ id, key, ...(custom ? { custom } : {}), ...(parent ? { parent } : {}) }));
}

/** What a page can be placed before, and after. */
export type PageAnchorKeys = { before: Set<string>; after: Set<string> };

export function pageAnchorKeys(
  fixed: FixedSection[],
  customs: AnchorCustom[],
  numbers: Record<string, string>,
  hiddenIds: string[]
): PageAnchorKeys {
  const before = new Set<string>();
  const after = new Set<string>();
  pageAnchorSlots(fixed, customs, numbers, hiddenIds).forEach((s) => {
    before.add(s.key);
    if (s.custom) before.add(s.id);
    if (s.parent) return;
    after.add(s.key);
    if (s.custom) after.add(s.id);
  });
  return { before, after };
}

/**
 * The page's anchor is gone, unknown, or a parent-only heading it is placed after: the canvas
 * shows it in the Standalone pages list and print puts it at the end, as before.
 */
export function isOrphanPage(page: { insertBefore?: string; insertAfter?: string }, keys: PageAnchorKeys): boolean {
  if (page.insertBefore) return !keys.before.has(page.insertBefore);
  const anchor = String(page.insertAfter || 'front');
  return anchor !== 'front' && !keys.after.has(anchor);
}

/** The shown number of the section a stored anchor names (a custom id reads as its number). */
export function pageAnchorNum(anchor: string, customs: { id: string; sectionNum: string }[]): string {
  const c = anchor ? customs.find((s) => s.id === anchor) : undefined;
  return c ? String(c.sectionNum || '') : anchor;
}

/** A page placed at this section: the section's number, or (custom sections) its id. */
export function pageIsAt(stored: string | undefined, num: string, id?: string): boolean {
  const v = String(stored || '');
  return v === num || (!!id && v === id);
}

/**
 * A page's insertBefore / insertAfter names a section. When sections renumber, the page moves
 * to the new number of the section it was placed at (a custom section: its id). When that
 * section is removed, a page before it goes before the next section still shown (after the
 * last one shown when none follows), and a page after it goes after the previous section still
 * shown (the front when none). A page whose anchor named no section is left as it is.
 */
export function followPageAnchors(
  prev: CustomSection[],
  next: CustomSection[],
  layout: { fixed: FixedSection[]; numberOverrides?: Record<string, string>; hiddenIds?: string[]; before?: PageAnchorsBefore }
): CustomSection[] {
  if (!layout.before) return next;
  const was = pageAnchorSlots(layout.fixed, prev, layout.before.numberOverrides || {}, layout.before.hiddenIds || []);
  const now = new Map(
    pageAnchorSlots(layout.fixed, next, layout.numberOverrides || {}, layout.hiddenIds || []).map((s) => [s.id, s])
  );
  /** Index in `was` of the section a stored anchor names (a custom id, else the first with that number). */
  const find = (stored: string, after: boolean): number => {
    const ok = (s: PageAnchorSlot) => !(after && s.parent);
    const byId = was.findIndex((s) => s.custom && s.id === stored && ok(s));
    return byId >= 0 ? byId : was.findIndex((s) => s.key === stored && ok(s));
  };
  /** What a page now stores for was[j]: its number; a custom section that renumbered, its id. */
  const keyAt = (j: number, stored: string | null): string | null => {
    const n = now.get(was[j].id);
    if (!n) return null;
    if (!n.custom) return n.key;
    return stored !== null && (stored === n.id || (stored === was[j].key && n.key === was[j].key)) ? stored : n.id;
  };
  const survivor = (i: number, dir: 1 | -1, after: boolean): string | null => {
    for (let j = i + dir; j >= 0 && j < was.length; j += dir) {
      if (after && was[j].parent) continue;
      const key = keyAt(j, null);
      if (key) return key;
    }
    return null;
  };
  return next.map((s) => {
    if (!isSoloPage(s)) return s;
    if (s.insertBefore) {
      const i = find(s.insertBefore, false);
      if (i < 0) return s;
      const key = keyAt(i, s.insertBefore) || survivor(i, 1, false);
      if (key) return key === s.insertBefore ? s : { ...s, insertBefore: key };
      const rest = { ...s };
      delete rest.insertBefore;
      return { ...rest, insertAfter: survivor(i, -1, true) || 'front' };
    }
    const anchor = String(s.insertAfter || '');
    if (!anchor || anchor === 'front') return s;
    const i = find(anchor, true);
    if (i < 0) return s;
    const key = keyAt(i, anchor) || survivor(i, -1, true) || 'front';
    return key === anchor ? s : { ...s, insertAfter: key };
  });
}
