import { confirmRemoveTemplateSection } from '@/components/OmFieldBlock';
// @vitest-environment jsdom
// A template major's Delete is in its bar's ⋯ menu (one section row). It asks the same confirm as a
// template section's own Delete before the major and every section under it leave the book, with the
// sections added under it (an added level-1 section stays). The confirm text is the section block's, so all
// builders show one confirm, and the canvas runs the builder's one shared edit (majorDeleteEdit).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { emptyCover } from '@/lib/om-front-matter';
import { getOmTemplate } from '@/lib/om-template';
import { idsForMajor, majorSubsectionCount } from '@/lib/om-hide-sections';
import { RO_TEMPLATE_ID } from '@/lib/om-wet-templates';
import { majorDeletePlan } from '@/lib/om-major-headings';
import { majorDeleteEdit, restoreSectionsBookEdit, withBookEditOverrides } from '@/lib/om-builder-edits';
import { removedItems, removedItemsWithAdded } from '@/lib/om-restore-removed';
import { roTemplateDraft, type RoTemplateSnapshot } from '@/lib/om-ro-template';
import snap from '@/lib/om-presets/wet-ro-template.json';
import { OmBuilderCanvas } from '@/components/OmBuilderCanvas';
import { applySearchHighlight, clearSearchHighlight } from '@/lib/om-section-text';
import type { SectionOverrides } from '@/lib/om-section-overrides';
import type { CustomSection } from '@/components/OmSectionInsert';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const num = 'MCI-TRT-9999997-OMM-REV0';
const baseCtx = {
  documentNumber: num, projectType: 'TRT', projectNumber: '9999997', client: 'E2E 9999997', description: '',
  docType: 'OMM', docTypeName: 'O&M Manual', revision: '0', revisionLabel: 'REV0',
};
const draft = roTemplateDraft(num, baseCtx, snap as unknown as RoTemplateSnapshot) as {
  ctx: typeof baseCtx & { wetTemplateId: string };
  fields: Record<string, string>;
  customSections: Record<number, CustomSection[]>;
  sectionOverrides: SectionOverrides;
  mediaMap: Record<string, unknown>;
};
const tpl = getOmTemplate('TRT', { wetTemplateId: RO_TEMPLATE_ID, documentNumber: num, docType: 'OMM' } as never);
const noop = () => {};

/** The custom sections the canvas renders (a test may add a text box under the major). */
let customs: Record<number, CustomSection[]> = draft.customSections;
const renderCanvas = async () => {
  act(() => root.unmount());
  root = createRoot(host);
  await act(async () => root.render(createElement(Canvas)));
};

function Canvas() {
  const [overrides, setOverrides] = useState<SectionOverrides>(draft.sectionOverrides);
  const [cs, setCs] = useState(customs);
  const apply = (next: { customSections: Record<number, CustomSection[]>; sectionOverrides: SectionOverrides }) => {
    setCs(next.customSections);
    setOverrides((o) => withBookEditOverrides(o, next.sectionOverrides));
  };
  const titles = Object.fromEntries(tpl.fixed.map(([id, , , title]) => [id, title]));
  const items = removedItemsWithAdded(removedItems(tpl.fixed, overrides.hidden || [], (id) => titles[id] || id), overrides);
  const props = {
    ctx: draft.ctx, fields: { ...tpl.emptyFieldMap(), ...draft.fields }, setField: noop,
    customSections: cs, setCustomSections: noop,
    mediaMap: draft.mediaMap, onMediaChange: noop, cover: emptyCover(), setCover: noop, revisionRows: [], setRevisionRows: noop,
    sectionOverrides: overrides, setSectionOverrides: setOverrides, setCtx: noop,
    handleDocumentNumberChange: noop, handleAddSection: noop, handleDeleteCustom: noop, handleMoveCustom: noop, canMove: () => false,
    extraMajors: [], openMajors: Object.fromEntries(Array.from({ length: 20 }, (_, i) => [i + 1, true])),
    openSubs: new Proxy({}, { get: () => true }), setOpenMajors: noop, setOpenSubs: noop,
    toggleMajor: noop, toggleSub: noop,
    hideIds: (ids: string[]) => setOverrides((o) => ({ ...o, hidden: [...(o.hidden || []), ...ids] })),
    deleteMajor: (m: number) => apply(majorDeleteEdit(tpl, { customSections: cs, sectionOverrides: overrides }, m)),
    removedItems: items,
    restoreSections: (ids: string[]) => apply(restoreSectionsBookEdit(tpl, { customSections: cs, sectionOverrides: overrides }, ids)),
    renameSection: noop, deleteSection: noop,
    showPreview: false, previewRef: { current: null }, buildPreviewHTML: () => '', generatePreview: noop, generatePdf: noop, saveDraft: noop,
    saveBusy: false, pdfBusy: false, draftStatus: '',
  };
  return createElement(OmBuilderCanvas as never, props as never);
}

let host: HTMLDivElement;
let root: Root;
beforeEach(async () => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(createElement(Canvas)));
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  customs = draft.customSections;
});

const MAJOR = 1;
const HIDE9 = '\n\nIt will drop from the body and the Table of Contents, together with the 9 sections you added under it. Restoring it later from the section list brings those sections back too.';
const majorIds = idsForMajor(tpl.fixed, MAJOR);
const bar = () => host.querySelector<HTMLElement>(`[data-om-major-bar][data-om-bar-for="${majorIds[0]}"]`) || host.querySelector<HTMLElement>('[data-om-major-bar]')!;
const shown = () => majorIds.filter((id) => host.querySelector(`[data-om-section="${id}"]`));
const deleteFromBar = async () => {
  const more = [...bar().querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') || '').startsWith('More actions'))!;
  await act(async () => more.dispatchEvent(new MouseEvent('click', { bubbles: true })));
  const del = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((b) => b.textContent === 'Delete section\u2026')!;
  await act(async () => del.dispatchEvent(new MouseEvent('click', { bubbles: true })));
};

describe("a template major's \u22ef Delete", () => {
  it('asks the section confirm; Cancel keeps the major and every section under it', async () => {
    const before = shown();
    expect(before.length).toBeGreaterThan(3);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await deleteFromBar();
    expect(confirm).toHaveBeenCalledOnce();
    // Worded with the count of sections that go with it: the template subsections still in the book.
    const subs = majorSubsectionCount(tpl.fixed, MAJOR, draft.sectionOverrides);
    const tplSubs = tpl.fixed.filter(([id, , n]) => n.startsWith(MAJOR + '.') && !(draft.sectionOverrides.hidden || []).includes(id)).length;
    expect(subs).toBe(tplSubs);
    expect(subs).toBeGreaterThan(0);
    expect(confirm.mock.calls[0][0]).toMatch(new RegExp(`^Delete Section 1\\.0 and its ${subs} subsections\\?\n\nIt will drop from the body`));
    // Its 9 added sections go with it and come back with its Restore.
    expect(String(confirm.mock.calls[0][0]).endsWith(HIDE9)).toBe(true);
    expect(shown()).toEqual(before);
    expect(bar()).not.toBeNull();
  });

  it('OK removes the major, every template section under it and the sections added under it; Restore brings them all back, listed "(with 9 added sections)"', async () => {
    expect(shown().length).toBeGreaterThan(3);
    const customIds = (draft.customSections[MAJOR] || []).filter((c) => !c.box).map((c) => c.id);
    expect(customIds.length).toBeGreaterThan(0);
    const customsShown = () => customIds.filter((id) => host.querySelector(`[data-om-section="${id}"]`));
    expect(customsShown()).toEqual(customIds);
    const before = shown();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    await deleteFromBar();
    expect(shown()).toEqual([]);
    expect(customsShown()).toEqual([]);
    // The Restore list names the major with its added sections.
    const list = host.querySelector('[data-testid="om-restore-removed"]')!;
    await act(async () => list.querySelector('button')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    const row = list.querySelector(`[data-om-removed="${majorIds[0]}"]`)!;
    expect(row.textContent).toContain('(with 9 added sections)');
    await act(async () => row.querySelector('button')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(customsShown()).toEqual(customIds);
    // Restore of the major brings back its subsections (in this preset also the ones it left out to begin with).
    expect(before.filter((id) => !shown().includes(id))).toEqual([]);
  });
});

describe("a search hit on a template major's title", () => {
  it('marks the bar and paints the title on it (the title is not inside #om-sec-*)', () => {
    const id = bar().getAttribute('data-om-bar-for')!;
    expect(document.getElementById('om-sec-' + id)!.contains(bar())).toBe(false);
    const painted: Range[] = [];
    vi.spyOn(window, 'getSelection').mockReturnValue({ removeAllRanges: noop, addRange: (r: Range) => painted.push(r) } as never);
    Element.prototype.scrollIntoView = noop;
    applySearchHighlight({ key: id, where: 'title', matchText: 'Introduction', matchStart: 0 } as never);
    expect(bar().classList.contains('om-search-hit')).toBe(true);
    expect(painted).toHaveLength(1);
    expect(bar().contains(painted[0].startContainer)).toBe(true);
    expect(painted[0].toString()).toBe('Introduction');
    clearSearchHighlight();
    expect(bar().classList.contains('om-search-hit')).toBe(false);
  });

  it('a text box under the major is not an added section: the confirm still says 9', async () => {
    const list = draft.customSections[MAJOR];
    // A text box placed after the first template subsection still shown under the major.
    const at = tpl.fixed.find(([id, , n]) => n.startsWith(MAJOR + '.') && !(draft.sectionOverrides.hidden || []).includes(id))![2];
    const box = { id: 'box-under-1', sectionNum: at, title: '', content: 'Box text', level: 2, insertAfter: at, box: true } as CustomSection;
    customs = { ...draft.customSections, [MAJOR]: [...list, box] };
    await renderCanvas();
    expect(customs[MAJOR].filter((c) => c.box)).toHaveLength(1); // the canvas's customSections carry the box
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await deleteFromBar();
    expect(confirm).toHaveBeenCalledOnce();
    expect(String(confirm.mock.calls[0][0]).endsWith(HIDE9)).toBe(true);
  });

  it('real canvas: with a late added level-1, the confirm says the 9 go with it and the level-1 stays', async () => {
    const list = draft.customSections[MAJOR];
    customs = { ...draft.customSections, [MAJOR]: [...list, { ...list.find((c) => !c.box)!, id: 'late-l1', title: 'Late L1', level: 1, sectionNum: '1.6' } as CustomSection] };
    await renderCanvas();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await deleteFromBar();
    expect(confirm).toHaveBeenCalledOnce();
    expect(String(confirm.mock.calls[0][0]).endsWith(HIDE9 + '\n\nYour added level-1 section "Late L1" stays in the book (it becomes Section 1.0).')).toBe(true);
  });

  it('the confirm copy: none added, one or many go with it, an added level-1 stays (alone or with sections under it)', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const ask = 'Delete Section 3.0 and its 4 subsections?\n\n';
    const plain = 'It will drop from the body and the Table of Contents. You can restore it later from the section list.';
    confirmRemoveTemplateSection('3.0', 'Operation', 4);
    confirmRemoveTemplateSection('3.0', 'Operation', 4, { hide: 0, stayL1: [], stayUnder: 0 });
    confirmRemoveTemplateSection('3.0', 'Operation', 4, { hide: 1, stayL1: [], stayUnder: 0 });
    confirmRemoveTemplateSection('3.0', 'Operation', 4, { hide: 9, stayL1: [], stayUnder: 0 });
    confirmRemoveTemplateSection('3.0', 'Operation', 4, { hide: 0, stayL1: ['Site Notes'], stayUnder: 0 });
    confirmRemoveTemplateSection('3.0', 'Operation', 4, { hide: 2, stayL1: ['Site Notes'], stayUnder: 1 });
    confirmRemoveTemplateSection('3.0', 'Operation', 4, { hide: 0, stayL1: ['Site Notes', 'Spares'], stayUnder: 3 });
    const texts = confirm.mock.calls.map((c) => String(c[0]));
    const go = (n: string, those: string) => `It will drop from the body and the Table of Contents, together with the ${n} you added under it. Restoring it later from the section list brings ${those} back too.`;
    expect(texts[0]).toBe(ask + plain);
    expect(texts[1]).toBe(ask + plain);
    expect(texts[2]).toBe(ask + go('1 section', 'that section'));
    expect(texts[3]).toBe(ask + go('9 sections', 'those sections'));
    expect(texts[4]).toBe(ask + plain + '\n\nYour added level-1 section "Site Notes" stays in the book.');
    expect(texts[5]).toBe(ask + go('2 sections', 'those sections') + '\n\nYour added level-1 section "Site Notes" stays in the book, with the 1 section under it.');
    expect(texts[6]).toBe(ask + plain + '\n\nYour 2 added level-1 sections stay in the book, with the 3 sections under them.');
    console.log('CONFIRM TEXTS', JSON.stringify(texts, null, 1));
  });

  it('majorDeletePlan: the non-box added sections go with the major; an added level-1 and the sections it heads stay', () => {
    const ids = idsForMajor(tpl.fixed, MAJOR);
    const input = { tpl, customSections: draft.customSections, sectionOverrides: draft.sectionOverrides };
    const nine = draft.customSections[MAJOR].filter((c) => !c.box).map((c) => c.id);
    const plan = majorDeletePlan(input, MAJOR, ids);
    expect(plan.hide.map((c) => c.id)).toEqual(nine);
    expect(plan.stayL1).toEqual([]);
    expect(plan.stayUnder).toBe(0);
    // None added: nothing goes.
    expect(majorDeletePlan({ ...input, customSections: { ...draft.customSections, [MAJOR]: [] } }, MAJOR, ids)).toEqual({ hide: [], stayL1: [], stayUnder: 0, stayAs: [] });
    // Text boxes are not sections: they stay.
    const p = draft.customSections[MAJOR].find((c) => !c.box)!;
    const one = [p, { ...p, id: 'box1', box: true }, { ...p, id: 'box2', box: true }];
    expect(majorDeletePlan({ ...input, customSections: { ...draft.customSections, [MAJOR]: one } }, MAJOR, ids).hide.map((c) => c.id)).toEqual([p.id]);
    // An added level-1 first: it heads every section after it, so all stay.
    const withL1 = [{ ...p, id: 'l1', title: 'Site Notes', level: 1 as const, sectionNum: '1' }, ...draft.customSections[MAJOR]];
    const first = majorDeletePlan({ ...input, customSections: { ...draft.customSections, [MAJOR]: withL1 } }, MAJOR, ids);
    expect(first.hide).toEqual([]);
    expect(first.stayL1.map((c) => c.title)).toEqual(['Site Notes']);
    expect(first.stayUnder).toBe(9);
    // An added level-1 last: the sections before it go, it stays.
    const lateL1 = [...draft.customSections[MAJOR], { ...p, id: 'late', title: 'Late L1', level: 1 as const, sectionNum: '1.6' }];
    const late = majorDeletePlan({ ...input, customSections: { ...draft.customSections, [MAJOR]: lateL1 } }, MAJOR, ids);
    expect(late.hide.map((c) => c.id)).toEqual(nine);
    expect(late.stayL1.map((c) => c.title)).toEqual(['Late L1']);
    expect(late.stayUnder).toBe(0);
  });

  it('the major confirm names the count: none, one, many', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    confirmRemoveTemplateSection('3.0', 'Operation', 4);
    confirmRemoveTemplateSection('3.0', 'Operation', 1);
    confirmRemoveTemplateSection('3.0', 'Operation', 0);
    expect(confirm.mock.calls.map((c) => String(c[0]).split('\n')[0])).toEqual([
      'Delete Section 3.0 and its 4 subsections?',
      'Delete Section 3.0 and its 1 subsection?',
      'Delete Section 3.0?',
    ]);
    confirm.mockRestore();
  });
});
