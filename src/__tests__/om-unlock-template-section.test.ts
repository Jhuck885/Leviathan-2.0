// @vitest-environment node
// A template section is locked to its level and place. "Make movable" turns it into an added section with the
// same title, text, media and number, so the level and ↑/↓ controls work on it like on any added section.
import { describe, expect, it } from 'vitest';
import { builderStateForBook, renderLoadedBook } from '@/lib/drafts-import/open-render';
import { addCustomShownEdit, changeLevelShownEdit, moveCustomEdit, builderEditState, zipBuilderEdit } from '@/lib/om-builder-edits';
import { getOmTemplate } from '@/lib/om-template';
import { unlockTemplateSection } from '@/lib/om-unlock-template-section';
import { printHeadings, loadedBook, type SavedBook } from './fixtures/number-surfaces';

const DOC = 'MCI-CP-9999997-UNLOCK-OMM-REV0';
const TEXT = (id: string) => `Synthetic text for ${id}, long enough to be its own paragraph.`;
const IDS = ['s1_1', 's1_1_1', 's1_1_2', 's1_1_3', 's1_1_4', 's2_1', 's2_2'];
const book = (): SavedBook => ({
  documentNumber: DOC,
  ctx: { projectType: 'CP', psTemplateId: 'cp-vms-omm', docType: 'OMM', sourceOutline: true, documentNumber: DOC, num: DOC },
  fields: {
    ...Object.fromEntries(IDS.map((id) => [id, TEXT(id)])),
    s2_2: `See {xref:s1_1_3} for the apparel.`,
  },
  customSections: {},
  mediaMap: { s1_1_3: { images: [], tables: [], alerts: [], pdfs: [], hmiPlates: [], startOnNewPage: true } },
});

const open = (d: SavedBook) => {
  const s = builderStateForBook(loadedBook(d) as never, d.documentNumber);
  const tpl = getOmTemplate(String(s.ctx.projectType), s.ctx as never);
  return { tpl, customSections: s.customSections, sectionOverrides: s.sectionOverrides, fields: s.fields as Record<string, string>, mediaMap: s.mediaMap };
};
const unlocked = (d: SavedBook, id: string) => {
  const st = open(d);
  const next = unlockTemplateSection(st, id, (x) => 'c' + x)!;
  const after = { ...d, fields: next.fields, customSections: next.customSections, mediaMap: next.mediaMap, sectionOverrides: next.sectionOverrides, ctx: { ...d.ctx, sectionOverrides: next.sectionOverrides } };
  return { st, next, after: after as unknown as SavedBook };
};
const outline = (d: SavedBook) => printHeadings(renderLoadedBook(loadedBook(d) as never)).map((h) => `${h.num} ${h.title}`);

describe('Make movable on a template section', () => {
  it('changes nothing in print: same numbers, titles and order', () => {
    const d = book();
    const { after } = unlocked(d, 's1_1_3');
    expect(outline(after)).toEqual(outline(d));
    expect(outline(d)).toContain('1.1.3 Required Safety Apparel');
  });

  it('keeps the text, the media and the cross-references that pointed at it', () => {
    const { next } = unlocked(book(), 's1_1_3');
    const c = Object.values(next.customSections).flat().find((s) => s.id === 'cs1_1_3')!;
    expect(c).toMatchObject({ title: 'Required Safety Apparel', level: 3, content: TEXT('s1_1_3') });
    expect(next.mediaMap.cs1_1_3).toMatchObject({ startOnNewPage: true });
    expect(next.mediaMap.s1_1_3).toBeUndefined();
    expect(next.fields.s2_2).toBe('See {xref:cs1_1_3} for the apparel.');
    expect(next.sectionOverrides.hidden).toContain('s1_1_3');
  });

  it('then L2 moves it out from under Purpose and the later sections close up', () => {
    const { after } = unlocked(book(), 's1_1_3');
    const st = open(after);
    const e = changeLevelShownEdit(st, { major: 1, id: 'cs1_1_3', level: 2 });
    if (!e || 'refused' in e) throw new Error('expected an edit');
    expect(e.placedNum).toBe('1.2');
    const moved = { ...after, customSections: zipBuilderEdit(st.customSections, e, st.tpl.fixed), sectionOverrides: { ...st.sectionOverrides, numbers: e.numbers } };
    const out = outline({ ...moved, ctx: { ...moved.ctx, sectionOverrides: moved.sectionOverrides } } as SavedBook);
    expect(out).toContain('1.2 Required Safety Apparel');
    expect(out).toContain('1.1.3 Chemical Safety');
    expect(out).not.toContain('1.1.4 Chemical Safety');
  });

  it('then ↓ swaps it with the template section after it', () => {
    const { after } = unlocked(book(), 's1_1_3');
    const st = open(after);
    const e = moveCustomEdit(st.tpl.fixed, builderEditState(st.customSections, { numbers: st.sectionOverrides.numbers, hidden: st.sectionOverrides.hidden }), { id: 'cs1_1_3', dir: 1 });
    if (!e) throw new Error('expected a move');
    const moved = { ...after, customSections: zipBuilderEdit(st.customSections, e, st.tpl.fixed), sectionOverrides: { ...st.sectionOverrides, numbers: e.numbers } };
    const out = outline({ ...moved, ctx: { ...moved.ctx, sectionOverrides: moved.sectionOverrides } } as SavedBook);
    expect(out.slice(out.indexOf('1.1 Purpose'), out.indexOf('1.1 Purpose') + 5)).toEqual([
      '1.1 Purpose',
      '1.1.1 Safety Information',
      '1.1.2 Safety & Information Notifications',
      '1.1.3 Chemical Safety',
      '1.1.4 Required Safety Apparel',
    ]);
  });

  it('works with an added section already in the book', () => {
    const st = open(book());
    const e = addCustomShownEdit(st, { major: 1, contextNum: '1.1.2', level: 3, title: 'Mine' });
    if ('refused' in e) throw new Error(e.refused);
    const d0 = book();
    d0.customSections = zipBuilderEdit(st.customSections, e, st.tpl.fixed) as never;
    d0.ctx = { ...d0.ctx, sectionOverrides: { ...st.sectionOverrides, numbers: e.numbers, hidden: e.hidden } };
    const { after } = unlocked(d0, 's1_1_4');
    expect(outline(after)).toEqual(outline(d0));
  });

  it('on a section with template sections under it, they become movable with it', () => {
    const d = book();
    const { next, after } = unlocked(d, 's1_1');
    expect(outline(after)).toEqual(outline(d));
    const titles = Object.values(next.customSections).flat().map((c) => `${c.level} ${c.title}`).sort();
    expect(titles).toEqual([
      '2 Purpose',
      '3 Chemical Safety',
      '3 Required Safety Apparel',
      '3 Safety & Information Notifications',
      '3 Safety Information',
    ]);
    expect(next.sectionOverrides.hidden).toEqual(expect.arrayContaining(['s1_1', 's1_1_1', 's1_1_2', 's1_1_3', 's1_1_4']));
  });

  it('replaces an added copy that print was leaving out as a repeat, so the section is not printed twice', () => {
    const d = book();
    const st = open(d);
    const e = addCustomShownEdit(st, { major: 1, contextNum: '1.1.3', level: 3, title: 'Required Safety Apparel', content: TEXT('s1_1_3') });
    if ('refused' in e) throw new Error(e.refused);
    const twin = { ...d, customSections: zipBuilderEdit(st.customSections, e, st.tpl.fixed) as never, ctx: { ...d.ctx, sectionOverrides: { ...st.sectionOverrides, numbers: e.numbers, hidden: e.hidden } } };
    expect(outline(twin).filter((h) => h.includes('Required Safety Apparel'))).toHaveLength(1);
    const { next, after } = unlocked(twin, 's1_1_3');
    expect(outline(after)).toEqual(outline(twin));
    expect(Object.values(next.customSections).flat().filter((c) => c.title === 'Required Safety Apparel')).toHaveLength(1);
  });

  it('refuses a major, a hidden section and an unknown id', () => {
    const st = open(book());
    expect(unlockTemplateSection(st, 's1', (x) => 'c' + x)).toBeNull();
    expect(unlockTemplateSection(st, 'nope', (x) => 'c' + x)).toBeNull();
    const hidden = { ...st, sectionOverrides: { ...st.sectionOverrides, hidden: ['s1_1_3'] } };
    expect(unlockTemplateSection(hidden, 's1_1_3', (x) => 'c' + x)).toBeNull();
  });
});
