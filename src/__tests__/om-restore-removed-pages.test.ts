// @vitest-environment node
// Restore removed keeps a page placed before or after a section with that section (#84 + #83): the
// restore is zipped as a builder edit that carries the numbers and hidden ids from before the restore.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getOmTemplate } from '@/lib/om-template';
import { builderEditState, hideSectionsEdit, zipBuilderEdit } from '@/lib/om-builder-edits';
import { recordRemoved, recordRemovedUnder, restoreRemoved, restoredEdit, type RemovedAfter, type RemovedUnder } from '@/lib/om-restore-removed';
import type { CustomSection } from '@/components/OmSectionInsert';

const tpl = getOmTemplate('TRT', { wetTemplateId: 'plh-goby', documentNumber: 'MCI-TRT-9999997-OMM-REV0', docType: 'OMM' } as never);
type St = { customs: Record<number, CustomSection[]>; numbers: Record<string, string>; hidden: string[]; removedAfter?: RemovedAfter; removedUnder?: RemovedUnder };
const page = (id: string, at: { insertBefore?: string; insertAfter?: string }) =>
  ({ id, sectionNum: '0', title: id, content: '', level: 1, page: true, ...at }) as CustomSection;
const layoutOf = (st: St) => ({ fixed: tpl.fixed, customs: Object.values(st.customs).flat(), numberOverrides: st.numbers, parentTitles: tpl.parentHeadings });
// deleteSection / hideIds as the builder runs them
const hide = (st: St, ids: string[]): St => {
  const e = hideSectionsEdit(tpl, builderEditState(st.customs, st), ids);
  return {
    customs: zipBuilderEdit(st.customs, e, tpl.fixed),
    numbers: e.numbers,
    hidden: e.hidden,
    removedAfter: recordRemoved(layoutOf(st), st.hidden, e.hidden, st.removedAfter),
    removedUnder: recordRemovedUnder(layoutOf(st), st.hidden, e.hidden, st.removedUnder),
  };
};
// restoreSections as the builder runs it
const restore = (st: St, ids: string[]): St => {
  const res = restoreRemoved(layoutOf(st), st.hidden, ids, st.removedAfter, st.removedUnder);
  const e = restoredEdit({ numbers: st.numbers, hidden: st.hidden }, res);
  return { customs: zipBuilderEdit(st.customs, e, tpl.fixed), numbers: res.numberOverrides, hidden: res.hidden, removedAfter: res.removedAfter, removedUnder: res.removedUnder };
};
const at = (st: St, id: string) => {
  const p = Object.values(st.customs).flat().find((s) => s.id === id)!;
  return [p.insertBefore, p.insertAfter];
};
const st0 = (pages: CustomSection[]): St => ({ customs: { 0: pages }, numbers: {}, hidden: [] });

describe('Restore removed keeps pages with their section', () => {
  it('delete 5.2 moves before/after 5.3 to 5.2; restoring 5.2 takes them back to 5.3', () => {
    const removed = hide(st0([page('pB', { insertBefore: '5.3' }), page('pA', { insertAfter: '5.3' })]), ['s5_2']);
    expect(at(removed, 'pB')).toEqual(['5.2', undefined]);
    expect(at(removed, 'pA')).toEqual([undefined, '5.2']);
    const back = restore(removed, ['s5_2']);
    expect(back.hidden).toEqual([]);
    expect(at(back, 'pB')).toEqual(['5.3', undefined]);
    expect(at(back, 'pA')).toEqual([undefined, '5.3']);
  });
  it('Restore all after two deletes in major 5 returns every page to its own section', () => {
    const removed = hide(hide(st0([page('pB', { insertBefore: '5.4' }), page('pA', { insertAfter: '5.6' }), page('p1', { insertBefore: '1.2' })]), ['s5_2']), ['s5_3']);
    expect(at(removed, 'pB')).toEqual(['5.2', undefined]);
    expect(at(removed, 'pA')).toEqual([undefined, '5.4']);
    const back = restore(removed, [...removed.hidden]);
    expect(at(back, 'pB')).toEqual(['5.4', undefined]);
    expect(at(back, 'pA')).toEqual([undefined, '5.6']);
    expect(at(back, 'p1')).toEqual(['1.2', undefined]);
  });
  it('restoring one of two removed sections renumbers the page only as far as that restore', () => {
    const removed = hide(hide(st0([page('pB', { insertBefore: '5.4' })]), ['s5_2']), ['s5_3']);
    expect(at(restore(removed, ['s5_3']), 'pB')).toEqual(['5.3', undefined]);
    expect(at(restore(removed, ['s5_2']), 'pB')).toEqual(['5.3', undefined]);
  });
  it('a page stored by custom id keeps the id through delete and restore', () => {
    const c = { id: 'c9999997r7', sectionNum: '5.13', title: 'C', content: '', level: 2, insertAfter: '5.12' } as unknown as CustomSection;
    const s: St = { customs: { 0: [page('pC', { insertBefore: 'c9999997r7' })], 5: [c] }, numbers: {}, hidden: [] };
    const back = restore(hide(s, ['s5_2']), ['s5_2']);
    expect(at(back, 'pC')).toEqual(['c9999997r7', undefined]);
  });
});

describe('OmBuilder restoreSections wiring', () => {
  const src = readFileSync(join(process.cwd(), 'src/components/OmBuilder.tsx'), 'utf8');
  const i = src.indexOf('const restoreSections = useCallback(');
  const body = src.slice(i, src.indexOf('\n  const ', i + 1));
  it('zips the restore with zipBuilderEdit and the numbers / hidden ids from before it', () => {
    expect(i).toBeGreaterThan(-1);
    // The builder runs the shared restore edit (om-delete-keeps), which also undoes a Delete's promotion.
    expect(body).toContain('restoreSectionsBookEdit({ tpl, customSections, sectionOverrides }, ids)');
    const lib = readFileSync(join(process.cwd(), 'src/lib/om-delete-keeps.ts'), 'utf8');
    const j = lib.indexOf('export function restoreSectionsBookEdit(');
    const fn = lib.slice(j, lib.indexOf('\n}\n', j));
    // From the numbers and places after the moves are undone (the same as before the restore when none are).
    expect(fn).toContain('let numbers = so.numbers || {};');
    expect(fn).toContain('restoredEdit({ numbers, hidden: so.hidden }, res)');
    expect(fn).toContain('zipBuilderEdit(start, e, tpl.fixed)');
  });
});
