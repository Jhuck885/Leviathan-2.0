// @vitest-environment jsdom
// PR #84 round 2, the builder canvas: Page before / Page after on a renumbered major card store its
// template number (what the canvas and print look up); a page placed at a section that is not shown
// appears in the Standalone pages list (it prints at the end, as on main); a page whose section was deleted
// shows where it moved. r3: a page at a custom section renumbered onto a template major number shows once,
// at the custom; a page after a parent-only heading shows only in the Standalone list.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { emptyCover } from '@/lib/om-front-matter';
import { emptySectionOverrides, type SectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { idsForMajor } from '@/lib/om-hide-sections';
import { addCustomEdit, builderEditState, hideSectionsEdit, zipBuilderEdit } from '@/lib/om-builder-edits';
import { OmBuilderCanvas } from '@/components/OmBuilderCanvas';
import { builderExtraMajors } from '@/lib/om-custom-buckets';
import type { CustomSection, AddSectionPayload } from '@/components/OmSectionInsert';
import { chooseSectionItem } from './fixtures/section-menu';
import { buildOmDocumentHtml } from '@/lib/om-document-html';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ctx = {
  documentNumber: 'MCI-TRT-9999997-OMM-REV0', projectType: 'TRT', projectNumber: '9999997', client: 'E2E 9999997', description: '',
  docType: 'OMM', docTypeName: 'O&M Manual', revision: '0', revisionLabel: 'REV0', wetTemplateId: 'plh-goby',
};
const tpl = getOmTemplate('TRT', { wetTemplateId: 'plh-goby', documentNumber: ctx.documentNumber, docType: 'OMM' } as never);
const page = (id: string, title: string, at: { insertBefore?: string; insertAfter?: string }) =>
  ({ id, sectionNum: '0', title, content: 'Body ' + title, level: 1, page: true, ...at }) as CustomSection;
const follows = (a: Node, b: Node) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

async function mountCanvas(customSections: Record<number, CustomSection[]>, sectionOverrides: SectionOverrides, openMajors: Record<number, boolean>, added: AddSectionPayload[] = [], extraMajors: number[] = [], openSubs: Record<string, boolean> = {}) {
  const noop = () => {};
  const props = {
    ctx, fields: tpl.emptyFieldMap(), setField: noop, customSections, setCustomSections: noop,
    mediaMap: {}, onMediaChange: noop, cover: emptyCover(), setCover: noop, revisionRows: [], setRevisionRows: noop,
    sectionOverrides, setSectionOverrides: noop, setCtx: noop,
    handleDocumentNumberChange: noop, handleAddSection: (_m: number, data: AddSectionPayload) => added.push(data), handleDeleteCustom: noop, handleMoveCustom: noop, canMove: () => false,
    extraMajors, openMajors, openSubs, setOpenMajors: noop, setOpenSubs: noop,
    toggleMajor: noop, toggleSub: noop, hideIds: noop, renameSection: noop, deleteSection: noop,
    showPreview: false, previewRef: { current: null }, buildPreviewHTML: () => '', generatePreview: noop, generatePdf: noop, saveDraft: noop,
    saveBusy: false, pdfBusy: false, draftStatus: '',
  };
  await act(async () => root.render(createElement(OmBuilderCanvas as never, props as never)));
}
const standaloneList = () =>
  [...host.querySelectorAll('p')].find((p) => p.textContent === 'Standalone pages')!.closest('div.mb-3') as HTMLElement;

/** State after an edit, as OmBuilder applies it. */
function afterHide(customs: Record<number, CustomSection[]>, ids: string[]) {
  const ov = emptySectionOverrides();
  const e = hideSectionsEdit(tpl, builderEditState(customs, ov), ids);
  return { customs: zipBuilderEdit(customs, e, tpl.fixed), ov: { ...ov, hidden: e.hidden, numbers: e.numbers } };
}

describe('the canvas places pages where print puts them', () => {
  it('delete Section 1: Page before / Page after on the major shown as 4.0 store its template number 5', async () => {
    const { customs, ov } = afterHide({}, idsForMajor(tpl.fixed, 1));
    expect(ov.numbers['s5']).toBe('4');
    const added: AddSectionPayload[] = [];
    await mountCanvas(customs, ov, { 5: true }, added);
    const card = host.querySelector('[data-om-section="s5"]')!;
    expect(card).not.toBeNull();
    await chooseSectionItem(card, 'Page before');
    await chooseSectionItem(card, 'Page after');
    expect(added.map((d) => [d.insertBefore, d.insertAfter])).toEqual([['5', undefined], [undefined, '5']]);
  });

  it('Page before 5.13, delete 5.13: the page shows before Section 6, after 5.12, not in the Standalone list', async () => {
    const { customs, ov } = afterHide({ 0: [page('pgL', 'PBL', { insertBefore: '5.13' })] }, ['s5_13']);
    await mountCanvas(customs, ov, { 5: true, 6: true });
    const card = host.querySelector('#om-sec-pgL')!;
    expect(card).not.toBeNull();
    expect(standaloneList().contains(card)).toBe(false);
    expect(follows(card, host.querySelector('[data-om-section="s6"]')!)).toBe(true);
    expect(follows(host.querySelector('[data-om-section="s5"]')!, card)).toBe(true);
  });

  it('a page placed at a section that is not shown (5.99, a deleted major 7) is in the Standalone pages list', async () => {
    const hidden = idsForMajor(tpl.fixed, 7);
    const ov = { ...emptySectionOverrides(), hidden };
    await mountCanvas({ 0: [page('pgO', 'PORPH', { insertBefore: '5.99' }), page('pg7', 'PB7', { insertBefore: '7' }), page('pgK', 'PB5', { insertBefore: '5' })] }, ov, { 5: true });
    const list = standaloneList();
    expect(list.contains(host.querySelector('#om-sec-pgO'))).toBe(true);
    expect(list.contains(host.querySelector('#om-sec-pg7'))).toBe(true);
    expect(list.contains(host.querySelector('#om-sec-pgK'))).toBe(false);
    expect(host.querySelectorAll('#om-sec-pg7')).toHaveLength(1);
  });

  it('r3 M1: CMAJ 13 with Page before, delete Section 1: the page shows once, at CMAJ (now 12), not at template major 12 (11.0)', async () => {
    const e0 = addCustomEdit(tpl.fixed, builderEditState({}, emptySectionOverrides()), { major: tpl.majorSectionCount, contextNum: String(tpl.majorSectionCount), level: 1, title: 'CMAJ', content: 'x' });
    if ('refused' in e0) throw new Error('refused');
    const withC = { ...zipBuilderEdit({}, e0, tpl.fixed) };
    const c = Object.values(withC).flat().find((x) => x.title === 'CMAJ')!;
    withC[0] = [...(withC[0] || []), page('pgB', 'PBCM', { insertBefore: c.sectionNum })];
    const { customs, ov } = afterHide(withC, idsForMajor(tpl.fixed, 1));
    expect(Object.values(customs).flat().find((x) => x.id === 'pgB')!.insertBefore).toBe(c.id);
    const open = Object.fromEntries(Array.from({ length: 14 }, (_, k) => [k + 1, true]));
    await mountCanvas(customs, ov, open, [], builderExtraMajors(customs, tpl, ov.hidden));
    const cards = host.querySelectorAll('#om-sec-pgB');
    expect(cards).toHaveLength(1);
    expect(standaloneList().contains(cards[0])).toBe(false);
    expect(follows(host.querySelector('[data-om-section="s12"]')!, cards[0])).toBe(true);
    // shown in CMAJ's own block (before its heading), as a page before any custom section is
    expect(host.querySelector('#om-sec-' + c.id)!.contains(cards[0])).toBe(true);
  });

  it('r4 MUST-1: menu Page before / Page after on CMAJ renumbered to 12 store its id; print puts each page next to CMAJ and the canvas shows it once', async () => {
    const e0 = addCustomEdit(tpl.fixed, builderEditState({}, emptySectionOverrides()), { major: tpl.majorSectionCount, contextNum: String(tpl.majorSectionCount), level: 1, title: 'CMAJ', content: 'x' });
    if ('refused' in e0) throw new Error('refused');
    const { customs, ov } = afterHide(zipBuilderEdit({}, e0, tpl.fixed), idsForMajor(tpl.fixed, 1));
    const c = Object.values(customs).flat().find((x) => x.title === 'CMAJ')!;
    expect(c.sectionNum).toBe('12'); // template major 12 (HMI) is shown as 11.0 and keyed '12'
    const open = Object.fromEntries(Array.from({ length: 14 }, (_, k) => [k + 1, true]));
    const added: AddSectionPayload[] = [];
    await mountCanvas(customs, ov, open, added, builderExtraMajors(customs, tpl, ov.hidden));
    const card = host.querySelector('[data-om-section="' + c.id + '"]')!;
    await chooseSectionItem(card, 'Page before');
    await chooseSectionItem(card, 'Page after');
    expect(added.map((d) => [d.insertBefore, d.insertAfter])).toEqual([[c.id, undefined], [undefined, c.id]]);
    // the pages as OmBuilder adds them
    const withPages = { ...customs, 0: [...(customs[0] || []), page('pgNB', 'PNB', { insertBefore: added[0].insertBefore }), page('pgNA', 'PNA', { insertAfter: added[1].insertAfter })] };
    await mountCanvas(withPages, ov, open, [], builderExtraMajors(withPages, tpl, ov.hidden));
    for (const id of ['pgNB', 'pgNA']) {
      const cards = host.querySelectorAll('#om-sec-' + id);
      expect(cards).toHaveLength(1);
      expect(standaloneList().contains(cards[0])).toBe(false);
      expect(host.querySelector('#om-sec-' + c.id)!.contains(cards[0])).toBe(true);
    }
    const fields = Object.fromEntries(tpl.fixed.map(([id]) => [id, 'Body ' + id]));
    const h = buildOmDocumentHtml({ ctx, cover: emptyCover(), revisionRows: [], fields, fixed: tpl.fixed, customSections: withPages, mediaMap: {}, sectionOverrides: ov } as never);
    const b = h.slice(h.indexOf('<div class="om-body"'));
    const at = (t: string) => b.indexOf('>' + t + '<');
    const heads = [...b.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/g)].map((m) => ({ at: m.index!, t: m[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() }));
    const hmi = heads.find((x) => /^(Section )?11\.0 HMI/.test(x.t))!;
    const cm = heads.find((x) => /^(Section )?12\.0 CMAJ/.test(x.t))!;
    expect(hmi && cm).toBeTruthy();
    expect(b.split('>PNB<').length - 1).toBe(1);
    expect(b.split('>PNA<').length - 1).toBe(1);
    // before: after 11.0 HMI's heading, before 12.0 CMAJ; after: after 12.0 CMAJ
    expect(at('PNB')).toBeGreaterThan(hmi.at);
    expect(at('PNB')).toBeLessThan(cm.at);
    expect(heads.filter((x) => x.at > at('PNB'))[0].t).toMatch(/12\.0 CMAJ/);
    expect(at('PNA')).toBeGreaterThan(cm.at);
  });

  for (const parent of ['3.6', '5.10']) {
    it(`r5 MUST: a page before custom ${parent}.1 (first child under the ${parent} heading) shows in the same place saved by id or by number`, async () => {
      const major = parseInt(parent, 10);
      const e0 = addCustomEdit(tpl.fixed, builderEditState({}, emptySectionOverrides()), { major, contextNum: parent, level: 3, title: 'HC', content: 'x' });
      if ('refused' in e0) throw new Error('refused');
      const customs = zipBuilderEdit({}, e0, tpl.fixed);
      const c = Object.values(customs).flat().find((x) => x.title === 'HC')!;
      expect(c.sectionNum).toBe(parent + '.1');
      const subs = Object.fromEntries(tpl.sectionGroups.flatMap((g) => g.subs.map((x) => [x.key, true])));
      const spot = async (stored: string) => {
        await mountCanvas({ ...customs, 0: [page('pgH', 'PH', { insertBefore: stored })] }, { ...emptySectionOverrides(), numbers: e0.numbers, hidden: e0.hidden }, { [major]: true }, [], [], subs);
        const cards = host.querySelectorAll('#om-sec-pgH');
        expect(cards).toHaveLength(1);
        expect(standaloneList().contains(cards[0])).toBe(false);
        expect(host.querySelector('#om-sec-' + c.id)!.contains(cards[0])).toBe(true);
        const all = [...host.querySelectorAll('[data-om-section]')].filter((x) => !x.contains(cards[0]) && follows(x, cards[0]));
        return all.at(-1)!.getAttribute('data-om-section');
      };
      const byNum = await spot(c.sectionNum);
      act(() => root.unmount()); root = createRoot(host);
      const byId = await spot(c.id);
      expect(byId).toBe(byNum);
    });
  }

  it('r3 M2: a page after a parent-only heading (5.10) shows only in the Standalone pages list', async () => {
    const subs = Object.fromEntries(tpl.sectionGroups.flatMap((g) => g.subs.map((x) => [x.key, true])));
    await mountCanvas({ 0: [page('pgP', 'PAP', { insertAfter: '5.10' })] }, emptySectionOverrides(), { 5: true }, [], [], subs);
    // the 5.10 heading's card is on screen, and the page is not shown after it
    expect(host.querySelector('[data-om-section="s5_10_1"]')).not.toBeNull();
    const cards = host.querySelectorAll('#om-sec-pgP');
    expect(cards).toHaveLength(1);
    expect(standaloneList().contains(cards[0])).toBe(true);
  });

  it('r3: a page after a renumbered custom section (stored as its id) is labelled with the section number', async () => {
    const customs = { 5: [{ id: 'cS', sectionNum: '5.13', title: 'CSUB', content: 'x', level: 2, insertAfter: '5.12' } as CustomSection], 0: [page('pgA', 'PAC', { insertAfter: 'cS' })] };
    const subs = Object.fromEntries(tpl.sectionGroups.flatMap((g) => g.subs.map((x) => [x.key, true])));
    await mountCanvas(customs, { ...emptySectionOverrides(), hidden: ['s5_13'] }, { 5: true }, [], [], subs);
    const card = host.querySelector('#om-sec-pgA')!;
    expect(card).not.toBeNull();
    expect(card.textContent).toContain('Page after 5.13');
    expect(card.textContent).not.toContain('Page after cS');
  });
});
