import type { CustomSection } from '@/components/OmSectionInsert';
import type { FixedSection } from './om-template';
import { isSoloPage } from './om-solo-page';
import { compareSectionNums, inferReservedParents, parentSlotId } from './om-section-numbering';

/** A section a page can be placed before or after: its id, and the key a page stores for it. */
export type PageAnchorSlot = { id: string; key: string };

/** The parts of a custom section the anchors read. */
type AnchorCustom = { id: string; sectionNum: string; box?: boolean; page?: boolean; insertAfter?: string; insertBefore?: string };

export type PageAnchorsBefore = { numberOverrides?: Record<string, string>; hiddenIds?: string[] };

/**
 * Every shown section a page can be placed at, in document order. The key is what a page's
 * insertBefore / insertAfter stores: the template number for a template major (the major card,
 * the canvas and print use it), the shown number for anything else, parent-only headings
 * (5.10, 1.3) included.
 */
export function pageAnchorSlots(
  fixed: FixedSection[],
  customs: AnchorCustom[],
  numbers: Record<string, string>,
  hiddenIds: string[]
): PageAnchorSlot[] {
  const hidden = new Set(hiddenIds || []);
  const shown = (id: string, fallback: string) => (numbers[id] || '').trim() || fallback;
  const rows: { id: string; key: string; num: string; custom: boolean }[] = [];
  fixed.forEach(([id, level, num]) => {
    if (hidden.has(id)) return;
    const major = level === 1 ? /^s(\d+)$/.exec(id) : null;
    const at = shown(id, num);
    rows.push({ id, key: major ? major[1] : at, num: at, custom: false });
  });
  inferReservedParents(fixed).forEach((templateNum) => {
    const prefix = templateNum + '.';
    const kids = fixed.filter(([, , n]) => n.startsWith(prefix));
    if (!kids.length || kids.every(([id]) => hidden.has(id))) return;
    const slot = parentSlotId(templateNum);
    const at = shown(slot, templateNum);
    rows.push({ id: slot, key: at, num: at, custom: false });
  });
  customs.forEach((s) => {
    if (s.box || isSoloPage(s)) return;
    const at = String(s.sectionNum || '');
    if (!at) return;
    rows.push({ id: s.id, key: at, num: at, custom: true });
  });
  // Same order as the renumbering: by shown number, a template section before a custom on a tie.
  rows.sort((a, b) => compareSectionNums(a.num, b.num) || (a.custom === b.custom ? 0 : a.custom ? 1 : -1));
  return rows.map(({ id, key }) => ({ id, key }));
}

/** Keys a page can be placed at; a page whose key is not here is shown, and printed, at the front. */
export function pageAnchorKeys(
  fixed: FixedSection[],
  customs: AnchorCustom[],
  numbers: Record<string, string>,
  hiddenIds: string[]
): Set<string> {
  return new Set(pageAnchorSlots(fixed, customs, numbers, hiddenIds).map((s) => s.key));
}

/** The page's anchor is gone or unknown: it shows and prints at the front. */
export function isOrphanPage(page: { insertBefore?: string; insertAfter?: string }, keys: Set<string>): boolean {
  if (page.insertBefore) return !keys.has(page.insertBefore);
  const anchor = String(page.insertAfter || 'front');
  return anchor !== 'front' && !keys.has(anchor);
}

/**
 * A page's insertBefore / insertAfter names a section. When sections renumber, the page moves
 * to the new number of the section it was placed at. When that section is removed, a page
 * before it goes before the next section still shown (after the last one shown when none
 * follows), and a page after it goes after the previous section still shown (the front when
 * none). A page whose anchor named no section is left as it is.
 */
export function followPageAnchors(
  prev: CustomSection[],
  next: CustomSection[],
  layout: { fixed: FixedSection[]; numberOverrides?: Record<string, string>; hiddenIds?: string[]; before?: PageAnchorsBefore }
): CustomSection[] {
  if (!layout.before) return next;
  const was = pageAnchorSlots(layout.fixed, prev, layout.before.numberOverrides || {}, layout.before.hiddenIds || []);
  const now = new Map(
    pageAnchorSlots(layout.fixed, next, layout.numberOverrides || {}, layout.hiddenIds || []).map((s) => [s.id, s.key])
  );
  const at = new Map<string, number>();
  was.forEach((s, i) => {
    if (!at.has(s.key)) at.set(s.key, i);
  });
  const survivor = (i: number, dir: 1 | -1): string | null => {
    for (let j = i + dir; j >= 0 && j < was.length; j += dir) {
      const key = now.get(was[j].id);
      if (key) return key;
    }
    return null;
  };
  return next.map((s) => {
    if (!isSoloPage(s)) return s;
    if (s.insertBefore) {
      const i = at.get(s.insertBefore);
      if (i === undefined) return s;
      const key = now.get(was[i].id) || survivor(i, 1);
      if (key) return key === s.insertBefore ? s : { ...s, insertBefore: key };
      const rest = { ...s };
      delete rest.insertBefore;
      return { ...rest, insertAfter: survivor(i, -1) || 'front' };
    }
    const anchor = String(s.insertAfter || '');
    if (!anchor || anchor === 'front') return s;
    const i = at.get(anchor);
    if (i === undefined) return s;
    const key = now.get(was[i].id) || survivor(i, -1) || 'front';
    return key === anchor ? s : { ...s, insertAfter: key };
  });
}
