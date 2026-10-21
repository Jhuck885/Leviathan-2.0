// @vitest-environment jsdom
// PR #84 round 2, the builder canvas: Page before / Page after on a renumbered major card store its
// template number (what the canvas and print look up); a page placed at a section that is not shown
// appears in the Standalone pages list (it prints at the front); a page whose section was deleted
// shows where it moved.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { emptyCover } from '@/lib/om-front-matter';
import { emptySectionOverrides, type SectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { idsForMajor } from '@/lib/om-hide-sections';
import { builderEditState, hideSectionsEdit, zipBuilderEdit } from '@/lib/om-builder-edits';
import { OmBuilderCanvas } from '@/components/OmBuilderCanvas';
import type { CustomSection, AddSectionPayload } from '@/components/OmSectionInsert';
import { chooseSectionItem } from './fixtures/section-menu';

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

async function mountCanvas(customSections: Record<number, CustomSection[]>, sectionOverrides: SectionOverrides, openMajors: Record<number, boolean>, added: AddSectionPayload[] = []) {
  const noop = () => {};
  const props = {
    ctx, fields: tpl.emptyFieldMap(), setField: noop, customSections, setCustomSections: noop,
    mediaMap: {}, onMediaChange: noop, cover: emptyCover(), setCover: noop, revisionRows: [], setRevisionRows: noop,
    sectionOverrides, setSectionOverrides: noop, setCtx: noop,
    handleDocumentNumberChange: noop, handleAddSection: (_m: number, data: AddSectionPayload) => added.push(data), handleDeleteCustom: noop, handleMoveCustom: noop, canMove: () => false,
    extraMajors: [], openMajors, openSubs: {}, setOpenMajors: noop, setOpenSubs: noop,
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
});
