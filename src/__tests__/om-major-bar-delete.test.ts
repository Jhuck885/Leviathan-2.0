import { confirmRemoveTemplateSection } from '@/components/OmFieldBlock';
// @vitest-environment jsdom
// A template major's Delete is in its bar's ⋯ menu (one section row). It asks the same confirm as a
// template section's own Delete before the major and every section under it leave the book. The
// confirm text is the section block's, so all builders show one confirm.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { emptyCover } from '@/lib/om-front-matter';
import { getOmTemplate } from '@/lib/om-template';
import { idsForMajor, majorSubsectionCount } from '@/lib/om-hide-sections';
import { RO_TEMPLATE_ID } from '@/lib/om-wet-templates';
import { majorDeleteKeeps } from '@/lib/om-major-headings';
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

/** Every hideIds call the canvas makes: the ids and the options (the major bar's Delete joins the next chapter). */
let hideCalls: [string[], { joinNext?: boolean } | undefined][] = [];
/** The custom sections the canvas renders (a test may add a text box under the major). */
let customs: Record<number, CustomSection[]> = draft.customSections;
const renderCanvas = async () => {
  act(() => root.unmount());
  root = createRoot(host);
  await act(async () => root.render(createElement(Canvas)));
};

function Canvas() {
  const [overrides, setOverrides] = useState<SectionOverrides>(draft.sectionOverrides);
  const props = {
    ctx: draft.ctx, fields: { ...tpl.emptyFieldMap(), ...draft.fields }, setField: noop,
    customSections: customs, setCustomSections: noop,
    mediaMap: draft.mediaMap, onMediaChange: noop, cover: emptyCover(), setCover: noop, revisionRows: [], setRevisionRows: noop,
    sectionOverrides: overrides, setSectionOverrides: setOverrides, setCtx: noop,
    handleDocumentNumberChange: noop, handleAddSection: noop, handleDeleteCustom: noop, handleMoveCustom: noop, canMove: () => false,
    extraMajors: [], openMajors: Object.fromEntries(Array.from({ length: 20 }, (_, i) => [i + 1, true])),
    openSubs: new Proxy({}, { get: () => true }), setOpenMajors: noop, setOpenSubs: noop,
    toggleMajor: noop, toggleSub: noop,
    hideIds: (ids: string[], opts?: { joinNext?: boolean }) => {
      hideCalls.push([ids, opts]);
      setOverrides((o) => ({ ...o, hidden: [...(o.hidden || []), ...ids] }));
    },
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
  hideCalls = [];
});

const MAJOR = 1;
// No chapter before them: they move into the next chapter, which becomes 1.0 (System Description in this preset).
const KEEP9 = '\n\nYour 9 added sections stay in the book and move into Section 1.0 "System Description", starting at 1.1.';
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
    // Its 9 added sections stay: they move into the next chapter, named with the numbers print gives them.
    expect(String(confirm.mock.calls[0][0]).endsWith(KEEP9)).toBe(true);
    expect(shown()).toEqual(before);
    expect(bar()).not.toBeNull();
  });

  it('OK removes the major and every template section under it; its custom sections stay (so they are not in the count)', async () => {
    expect(shown().length).toBeGreaterThan(3);
    const customIds = (draft.customSections[MAJOR] || []).filter((c) => !c.box).map((c) => c.id);
    expect(customIds.length).toBeGreaterThan(0);
    const customsShown = () => customIds.filter((id) => host.querySelector(`[data-om-section="${id}"]`));
    expect(customsShown()).toEqual(customIds);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    await deleteFromBar();
    expect(shown()).toEqual([]);
    expect(customsShown()).toEqual(customIds);
  });
});

describe("a template major's Delete is the bar's only (it joins the next chapter)", () => {
  it('the major body block under the bar has no row and no Delete of its own; with an older-style text box on the major', async () => {
    // An older-style text box: anchored by its number only (no insertAfter), on the major itself.
    const box = { id: 'box-old-style', sectionNum: String(MAJOR), title: '', content: 'Old box text', level: 2, box: true } as CustomSection;
    customs = { ...draft.customSections, [MAJOR]: [...(draft.customSections[MAJOR] || []), box] };
    await renderCanvas();
    const block = host.querySelector<HTMLElement>(`[data-om-section="${majorIds[0]}"]`)!;
    expect(block).not.toBeNull();
    // OmFieldBlock with rowInBar renders no section row, so the block has no More actions / Delete.
    expect([...block.querySelectorAll('button')].filter((b) => (b.getAttribute('aria-label') || '').startsWith('More actions'))).toEqual([]);
    expect(block.contains(bar())).toBe(false);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    await deleteFromBar();
    expect(hideCalls).toEqual([[majorIds, { joinNext: true }]]);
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
    expect(String(confirm.mock.calls[0][0]).endsWith(KEEP9)).toBe(true);
  });

  it('real canvas: with a late added level-1, the 9 before it move into it (it is the next chapter)', async () => {
    const list = draft.customSections[MAJOR];
    customs = { ...draft.customSections, [MAJOR]: [...list, { ...list.find((c) => !c.box)!, id: 'late-l1', title: 'Late L1', level: 1, sectionNum: '1.6' } as CustomSection] };
    await renderCanvas();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await deleteFromBar();
    expect(confirm).toHaveBeenCalledOnce();
    expect(String(confirm.mock.calls[0][0]).endsWith('\n\nYour 9 added sections stay in the book and move into Section 1.0 "Late L1", starting at 1.1.')).toBe(true);
  });

  it('the moves-into sentence (a deleted major with no added level-1 prints its sections in the major before it): N=1 with its new number, N>1, and K of N', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const ask = 'Delete Section 11.0 and its 2 subsections?\n\nIt will drop from the body and the Table of Contents. You can restore it later from the section list.';
    confirmRemoveTemplateSection('11.0', 'Appendix', 2, { count: 1, heading: 'Drawings', listed: false, under: 1, into: 10, intoNum: '10.1' });
    confirmRemoveTemplateSection('11.0', 'Appendix', 2, { count: 2, heading: 'Drawings', listed: false, under: 2, into: 10, intoNum: null });
    confirmRemoveTemplateSection('11.0', 'Appendix', 2, { count: 3, heading: 'Drawings', listed: false, under: 2, into: 10, intoNum: null });
    confirmRemoveTemplateSection('11.0', 'Appendix', 2, { count: 3, heading: 'Drawings', listed: false, under: 1, into: 10, intoNum: '10.1' });
    const texts = confirm.mock.calls.map((c) => String(c[0]));
    expect(texts[0]).toBe(ask + '\n\nYour 1 added section stays in the book. It moves into Section 10 as 10.1.');
    expect(texts[1]).toBe(ask + '\n\nYour 2 added sections stay in the book. They move into Section 10.');
    expect(texts[2]).toBe(ask + '\n\nYour 3 added sections stay in the book. 2 of them move into Section 10.');
    expect(texts[3]).toBe(ask + '\n\nYour 3 added sections stay in the book. 1 of them moves into Section 10 as 10.1.');
  });

  it('the kept-sections sentence: left out at 0, singular at 1, plural for many; the restore tail stays', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const tail = 'It will drop from the body and the Table of Contents. You can restore it later from the section list.';
    confirmRemoveTemplateSection('3.0', 'Operation', 4, { count: 0, heading: '', listed: false });
    confirmRemoveTemplateSection('3.0', 'Operation', 4, { count: 1, heading: 'Section 3', listed: false });
    confirmRemoveTemplateSection('3.0', 'Operation', 4, { count: 9, heading: 'Section 3', listed: false });
    confirmRemoveTemplateSection('3.0', 'Operation', 4, { count: 1, heading: 'Site Notes', listed: true });
    confirmRemoveTemplateSection('3.0', 'Operation', 4, { count: 10, heading: 'Site Notes', listed: true });
    confirmRemoveTemplateSection('3.0', 'Operation', 4, { count: 11, heading: null, listed: false });
    const texts = confirm.mock.calls.map((c) => String(c[0]));
    const ask = 'Delete Section 3.0 and its 4 subsections?\n\n' + tail;
    expect(texts[0]).toBe(ask);
    expect(texts[1]).toBe(ask + '\n\nYour 1 added section stays in the book. It prints under a heading named "Section 3", which the Table of Contents does not list.');
    expect(texts[2]).toBe(ask + '\n\nYour 9 added sections stay in the book. They print under a heading named "Section 3", which the Table of Contents does not list.');
    expect(texts[3]).toBe(ask + '\n\nYour 1 added section stays in the book under a heading named "Site Notes".');
    expect(texts[4]).toBe(ask + '\n\nYour 10 added sections stay in the book under a heading named "Site Notes".');
    // More than one heading over them: no single heading is named.
    expect(texts[5]).toBe(ask + '\n\nYour 11 added sections stay in the book under their own headings.');
    // Some of them under the stand-in (an added level-1 later opens its own major): K of N.
    confirmRemoveTemplateSection('3.0', 'Operation', 4, { count: 10, heading: 'Section 3', listed: false, under: 9 });
    confirmRemoveTemplateSection('3.0', 'Operation', 4, { count: 2, heading: 'Section 3', listed: false, under: 1 });
    const parts = confirm.mock.calls.slice(6).map((c) => String(c[0]));
    expect(parts[0]).toBe(ask + '\n\nYour 10 added sections stay in the book. 9 of them print under a heading named "Section 3", which the Table of Contents does not list.');
    expect(parts[1]).toBe(ask + '\n\nYour 2 added sections stay in the book. 1 of them prints under a heading named "Section 3", which the Table of Contents does not list.');
    console.log('CONFIRM TEXTS', JSON.stringify([...texts, ...parts], null, 1));
  });

  it('majorDeleteKeeps: counts non-box added sections and names the heading print shows for them', () => {
    const ids = idsForMajor(tpl.fixed, MAJOR);
    const input = { tpl, customSections: draft.customSections, sectionOverrides: draft.sectionOverrides };
    expect(majorDeleteKeeps(input, MAJOR, ids)).toMatchObject({ count: 9, heading: 'Section 1', listed: false });
    // None added: nothing to say.
    expect(majorDeleteKeeps({ ...input, customSections: { ...draft.customSections, [MAJOR]: [] } }, MAJOR, ids).count).toBe(0);
    // Text boxes do not count.
    const plain = draft.customSections[MAJOR].find((c) => !c.box)!;
    const one = [plain, { ...plain, id: 'box1', box: true }, { ...plain, id: 'box2', box: true }];
    expect(majorDeleteKeeps({ ...input, customSections: { ...draft.customSections, [MAJOR]: one } }, MAJOR, ids).count).toBe(1);
    // An added level-1 section becomes the heading (and the TOC lists it) instead of the placeholder.
    const withL1 = [{ ...plain, id: 'l1', title: 'Site Notes', level: 1 as const, sectionNum: '1' }, ...draft.customSections[MAJOR]];
    expect(majorDeleteKeeps({ ...input, customSections: { ...draft.customSections, [MAJOR]: withL1 } }, MAJOR, ids)).toMatchObject({ count: 10, heading: 'Site Notes', listed: true });
    // Two added level-1 sections: more than one heading, so none is named. One after the others: the ones before it print under the stand-in.
    const twoL1 = [withL1[0], plain, { ...plain, id: 'l1b', title: 'Second L1', level: 1 as const, sectionNum: '1.5' }, ...draft.customSections[MAJOR].filter((c) => c.id !== plain.id)];
    expect(majorDeleteKeeps({ ...input, customSections: { ...draft.customSections, [MAJOR]: twoL1 } }, MAJOR, ids).heading).toBeNull();
    const lateL1 = [...draft.customSections[MAJOR], { ...plain, id: 'late', title: 'Late L1', level: 1 as const, sectionNum: '1.6' }];
    expect(majorDeleteKeeps({ ...input, customSections: { ...draft.customSections, [MAJOR]: lateL1 } }, MAJOR, ids)).toEqual({ count: 10, heading: 'Section 1', listed: false, under: 9 });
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
