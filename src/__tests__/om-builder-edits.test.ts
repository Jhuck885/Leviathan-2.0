// @vitest-environment node
// The six OmBuilder handlers that renumber sections (deleteSection, hideIds, handleAddSection,
// handleChangeLevel, handleDeleteCustom, handleMoveCustom) run through om-builder-edits; each keeps a
// page placed before or after a section with that section.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getOmTemplate } from '@/lib/om-template';
import { idsExceptIntroduction } from '@/lib/om-hide-sections';
import {
  addCustomEdit,
  builderEditState,
  changeLevelEdit,
  deleteCustomEdit,
  hideSectionsEdit,
  moveCustomEdit,
  zipBuilderEdit,
  type BuilderEdit,
} from '@/lib/om-builder-edits';
import type { CustomSection } from '@/components/OmSectionInsert';

const tpl = getOmTemplate('TRT', { wetTemplateId: 'plh-goby', documentNumber: 'MCI-TRT-9999997-OMM-REV0', docType: 'OMM' } as never);
type St = { customs: Record<number, CustomSection[]>; numbers: Record<string, string>; hidden: string[] };
const page = (id: string, at: { insertBefore?: string; insertAfter?: string }) =>
  ({ id, sectionNum: '0', title: id, content: '', level: 1, page: true, ...at }) as CustomSection;
const st0 = (pages: CustomSection[]): St => ({ customs: { 0: pages }, numbers: {}, hidden: [] });
const state = (st: St) => builderEditState(st.customs, { numbers: st.numbers, hidden: st.hidden });
const apply = (st: St, e: BuilderEdit | { refused: string } | null): St => {
  if (!e || 'refused' in e) throw new Error('edit refused');
  return { customs: zipBuilderEdit(st.customs, e, tpl.fixed), numbers: e.numbers, hidden: e.hidden };
};
const at = (st: St, id: string) => {
  const p = Object.values(st.customs).flat().find((s) => s.id === id)!;
  return [p.insertBefore, p.insertAfter];
};
const withC = () => {
  const s = st0([page('pB', { insertBefore: '5.3' }), page('pA', { insertAfter: '5.3' })]);
  const st = apply(s, addCustomEdit(tpl.fixed, state(s), { major: 5, contextNum: '5.1', level: 2, title: 'New C' }));
  const c = Object.values(st.customs).flat().find((s) => s.title === 'New C')!;
  return { st, c };
};

describe('each handler keeps pages with their section', () => {
  it('deleteSection (one section): before 5.3 / after 5.3 follow 5.3 to 5.2 when 5.2 is deleted', () => {
    const s = st0([page('pB', { insertBefore: '5.3' }), page('pA', { insertAfter: '5.3' })]);
    const st = apply(s, hideSectionsEdit(tpl, state(s), ['s5_2']));
    expect(at(st, 'pB')).toEqual(['5.2', undefined]);
    expect(at(st, 'pA')).toEqual([undefined, '5.2']);
  });
  it('deleteSection on the anchored section itself: before -> next shown, after -> previous shown', () => {
    const s = st0([page('pB', { insertBefore: '5.3' }), page('pA', { insertAfter: '5.3' })]);
    const st = apply(s, hideSectionsEdit(tpl, state(s), ['s5_3']));
    expect(at(st, 'pB')).toEqual(['5.3', undefined]);
    expect(at(st, 'pA')).toEqual([undefined, '5.2']);
  });
  it('hideIds (Keep Introduction only): pages before 5 / 5.3 go after Section 1', () => {
    const s = st0([page('pM', { insertBefore: '5' }), page('pB', { insertBefore: '5.3' })]);
    const st = apply(s, hideSectionsEdit(tpl, state(s), idsExceptIntroduction(tpl.fixed)));
    expect(at(st, 'pM')).toEqual([undefined, '1']);
    expect(at(st, 'pB')).toEqual([undefined, '1']);
  });
  it('handleAddSection: a section added ahead moves the pages to 5.4', () => {
    const s = st0([page('pB', { insertBefore: '5.3' }), page('pA', { insertAfter: '5.3' })]);
    const st = apply(s, addCustomEdit(tpl.fixed, state(s), { major: 5, contextNum: '5.1', level: 2, title: 'New C' }));
    expect(at(st, 'pB')).toEqual(['5.4', undefined]);
    expect(at(st, 'pA')).toEqual([undefined, '5.4']);
  });
  it('handleChangeLevel: the custom ahead goes to 5.1.1, the pages return to 5.3', () => {
    const { st, c } = withC();
    expect(at(st, 'pB')).toEqual(['5.4', undefined]);
    const next = apply(st, changeLevelEdit(tpl.fixed, state(st), { major: 5, id: c.id, level: 3 }));
    expect(at(next, 'pB')).toEqual(['5.3', undefined]);
    expect(at(next, 'pA')).toEqual([undefined, '5.3']);
  });
  it('handleDeleteCustom: deleting the custom ahead returns the pages to 5.3', () => {
    const { st, c } = withC();
    const next = apply(st, deleteCustomEdit(tpl.fixed, state(st), { major: 5, id: c.id }));
    expect(at(next, 'pB')).toEqual(['5.3', undefined]);
    expect(at(next, 'pA')).toEqual([undefined, '5.3']);
  });
  it('handleMoveCustom: moving the custom down past the anchored section returns the pages to 5.3', () => {
    const { st, c } = withC();
    const once = apply(st, moveCustomEdit(tpl.fixed, state(st), { id: c.id, dir: 1 }));
    expect(Object.values(once.customs).flat().find((s) => s.id === c.id)!.sectionNum).toBe('5.3');
    expect(at(once, 'pB')).toEqual(['5.4', undefined]);
    const twice = apply(once, moveCustomEdit(tpl.fixed, state(once), { id: c.id, dir: 1 }));
    expect(Object.values(twice.customs).flat().find((s) => s.id === c.id)!.sectionNum).toBe('5.4');
    expect(at(twice, 'pB')).toEqual(['5.3', undefined]);
    expect(at(twice, 'pA')).toEqual([undefined, '5.3']);
  });
  it('a refused add leaves everything as it was', () => {
    const s = st0([page('pB', { insertBefore: '5.3' })]);
    const e = addCustomEdit(tpl.fixed, state(s), { major: 5, contextNum: '5.1', level: 4, title: 'Too deep' });
    expect('refused' in e).toBe(true);
  });
});

describe('OmBuilder wiring', () => {
  const src = readFileSync(join(__dirname, '..', 'components', 'OmBuilder.tsx'), 'utf8');
  const body = (name: string) => {
    const i = src.indexOf(`const ${name} = useCallback(`);
    expect(i).toBeGreaterThan(-1);
    return src.slice(i, src.indexOf('\n  const ', i + 1));
  };
  // Deletes go through the shared book edits, which run hideSectionsEdit and zipBuilderEdit on the whole book.
  it.each([
    ['deleteSection', 'hideSectionsBookEdit'],
    ['hideIds', 'hideSectionsBookEdit'],
    ['deleteMajor', 'majorDeleteEdit'],
  ])('%s runs the shared %s', (name, edit) => {
    expect(body(name)).toContain(`${edit}(tpl, { customSections, sectionOverrides }`);
  });
  it('the shared delete edit runs hideSectionsEdit and zipBuilderEdit', () => {
    const lib = readFileSync(join(__dirname, '..', 'lib', 'om-builder-edits.ts'), 'utf8');
    const i = lib.indexOf('export function hideSectionsBookEdit(');
    const fn = lib.slice(i, lib.indexOf('\n}\n', i));
    expect(fn).toContain('hideSectionsEdit(tpl, st, ids)');
    expect(fn).toContain('zipBuilderEdit(full, e, tpl.fixed)');
    expect(lib.slice(lib.indexOf('export function majorDeleteEdit('))).toContain('hideSectionsBookEdit(tpl, book, ids,');
  });
  it.each([
    ['handleAddSection', 'addCustomShownEdit'],
    ['handleChangeLevel', 'changeLevelEdit'],
    ['handleDeleteCustom', 'deleteCustomEdit'],
    ['handleMoveCustom', 'moveCustomEdit'],
  ])('%s runs %s and zipBuilderEdit', (name, edit) => {
    const b = body(name);
    expect(b).toContain(`${edit}(`);
    expect(b).toContain('zipBuilderEdit(');
  });
  it('no handler zips custom sections without the state before the edit', () => {
    expect(src).not.toMatch(/zipCustomSections\(/);
  });
});
