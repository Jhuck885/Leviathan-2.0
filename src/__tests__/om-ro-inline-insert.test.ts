// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { emptyCover } from '@/lib/om-front-matter';
import { getOmTemplate } from '@/lib/om-template';
import { RO_TEMPLATE_ID } from '@/lib/om-wet-templates';
import { roTemplateDraft, type RoTemplateSnapshot } from '@/lib/om-ro-template';
import { displayDensifiedFromState } from '@/lib/om-major-headings';
import { addCustomEdit, addCustomShownEdit, builderEditState, zipBuilderEdit } from '@/lib/om-builder-edits';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { buildDocumentTableCaptions, nextDocumentTableCaption } from '@/lib/om-document-html';
import { compareSectionNums } from '@/lib/om-section-numbering';
import snap from '@/lib/om-presets/wet-ro-template.json';
import { OmBuilderCanvas } from '@/components/OmBuilderCanvas';
import { TablePrintContext } from '@/components/om-table-print-context';
import type { SectionOverrides } from '@/lib/om-section-overrides';
import type { CustomSection } from '@/components/OmSectionInsert';
import type { MediaMap } from '@/lib/om-media';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Book = {
  ctx: Record<string, string>;
  fields: Record<string, string>;
  customSections: Record<number, CustomSection[]>;
  sectionOverrides: SectionOverrides;
  mediaMap: MediaMap;
};
type Payload = { insertAfter?: string; level: 1 | 2 | 3 | 4; title: string; content?: string };

const num = 'MCI-TRT-9999997-OMM-REV0';
const baseCtx = {
  documentNumber: num, projectType: 'TRT', projectNumber: '9999997', client: 'E2E 9999997', description: '',
  docType: 'OMM', docTypeName: 'O&M Manual', revision: '0', revisionLabel: 'REV0',
};
const ro = roTemplateDraft(num, baseCtx, snap as unknown as RoTemplateSnapshot) as unknown as Book;
const roTpl = getOmTemplate('TRT', { wetTemplateId: RO_TEMPLATE_ID, documentNumber: num, docType: 'OMM' } as never);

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
  document.body.innerHTML = '';
});

async function mount(tpl: typeof roTpl, book: Book, onAdd: (major: number, data: Payload) => void = () => {}) {
  const noop = () => {};
  const open = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [i + 1, true]));
  const props = {
    ctx: book.ctx, fields: { ...tpl.emptyFieldMap(), ...book.fields }, setField: noop,
    customSections: book.customSections, setCustomSections: noop,
    mediaMap: book.mediaMap, onMediaChange: noop, cover: emptyCover(), setCover: noop, revisionRows: [], setRevisionRows: noop,
    sectionOverrides: book.sectionOverrides, setSectionOverrides: noop, setCtx: noop,
    handleDocumentNumberChange: noop, handleAddSection: onAdd, handleDeleteCustom: noop, handleMoveCustom: noop, canMove: () => false,
    extraMajors: [], openMajors: open, openSubs: new Proxy({}, { get: () => true }), setOpenMajors: noop, setOpenSubs: noop,
    toggleMajor: noop, toggleSub: noop, hideIds: noop, renameSection: noop, deleteSection: noop,
    showPreview: false, previewRef: { current: null }, buildPreviewHTML: () => '', generatePreview: noop, generatePdf: noop, saveDraft: noop,
    saveBusy: false, pdfBusy: false, draftStatus: '',
  };
  // Same provider value OmBuilder gives the canvas.
  const docOpts = { ctx: book.ctx as never, fields: book.fields, fixed: tpl.fixed, customSections: book.customSections, sectionOverrides: book.sectionOverrides, mediaMap: book.mediaMap };
  const value = { nextCaptionFor: (key: string) => nextDocumentTableCaption(docOpts, key) };
  await act(async () =>
    root.render(createElement(TablePrintContext.Provider, { value }, createElement(OmBuilderCanvas as never, props as never)))
  );
}

const click = async (el: Element) => act(async () => void (el as HTMLElement).click());
const buttons = (scope: ParentNode, text: string) =>
  [...scope.querySelectorAll('button,[role="menuitem"]')].filter((b) => (b.textContent || '').trim().startsWith(text));

async function openModifier(sectionKey: string, item: string) {
  const card = host.querySelector(`[data-om-section="${sectionKey}"]`);
  expect(card, `card ${sectionKey}`).toBeTruthy();
  const trigger = buttons(card!, 'Section / Data modifiers')[0] || card!.querySelector('[aria-label="Section / Data modifiers"]');
  expect(trigger, `modifiers on ${sectionKey}`).toBeTruthy();
  await click(trigger!);
  const entry = buttons(document.body, item)[0];
  expect(entry, `${item} on ${sectionKey}`).toBeTruthy();
  await click(entry);
  return card!;
}

function byTitle(book: Book, tpl: typeof roTpl, title: string) {
  const shown = displayDensifiedFromState({ tpl, customSections: book.customSections, sectionOverrides: book.sectionOverrides });
  const c = Object.values(shown.customSections).flat().find((s) => s.title === title && !s.box);
  expect(c, title).toBeTruthy();
  return c!;
}

/** Inline "Add section" on a card through the canvas, applied the way OmBuilder.handleAddSection applies it. */
async function inlineAdd(tpl: typeof roTpl, book: Book, anchorTitle: string) {
  const anchor = byTitle(book, tpl, anchorTitle);
  let got: { major: number; data: Payload } | null = null;
  await mount(tpl, book, (major, data) => void (got = { major, data }));
  await openModifier(anchor.id, 'Add section');
  const submit = buttons(document.body, 'Add after')[0];
  expect(submit, `submit after ${anchorTitle}`).toBeTruthy();
  const label = (submit.textContent || '').trim();
  await click(submit);
  expect(got).toBeTruthy();
  const { major, data } = got as unknown as { major: number; data: Payload };
  const e = addCustomShownEdit({ tpl, customSections: book.customSections, sectionOverrides: book.sectionOverrides }, {
    major, contextNum: (data.insertAfter || String(major)).trim(), level: data.level, title: 'New after ' + anchorTitle, content: '',
  });
  if ('refused' in e) throw new Error(e.refused);
  const customSections = zipBuilderEdit(book.customSections, e, tpl.fixed);
  const sectionOverrides = { ...book.sectionOverrides, numbers: e.numbers };
  const after = displayDensifiedFromState({ tpl, customSections, sectionOverrides });
  const nav = after.customs.filter((s) => !s.box && s.sectionNum !== '0').sort((a, b) => compareSectionNums(a.sectionNum, b.sectionNum));
  const at = nav.findIndex((s) => s.title === 'New after ' + anchorTitle);
  const stored = Object.values(customSections).flat().find((s) => s.title === 'New after ' + anchorTitle);
  return { anchor, label, insertAfter: data.insertAfter, navNum: nav[at]?.sectionNum, prevInNav: nav[at - 1], stored };
}

describe('inline Add section on a relabelled RO card plans in the shown numbering', () => {
  it('Purpose (shown 1.1, stored 1.2): "after 1.1", lands at 1.2 right after Purpose', async () => {
    const r = await inlineAdd(roTpl, ro, 'Purpose');
    expect(r.anchor.sectionNum).toBe('1.1');
    expect(r.label).toMatch(/^Add after 1\.1 → 1\.2$/);
    expect(r.insertAfter).toBe('1.1');
    expect(r.navNum).toBe('1.2');
    expect(r.prevInNav?.title).toBe('Purpose');
    expect(r.stored?.sectionNum).toBe('1.2');
  });

  it('Preventative Maintenance (shown 5.3, stored 9.4): "after 5.3", lands at 5.4 under section 5', async () => {
    const r = await inlineAdd(roTpl, ro, 'Preventative Maintenance');
    expect(r.anchor.sectionNum).toBe('5.3');
    expect(r.label).toMatch(/^Add after 5\.3 → 5\.4$/);
    expect(r.insertAfter).toBe('5.3');
    expect(r.navNum).toBe('5.4');
    expect(r.prevInNav?.title).toBe('Preventative Maintenance');
    expect(r.stored?.sectionNum).toBe('5.4');
  });

  it('APPENDICES (shown 13, stored 23): the label says 13', async () => {
    const r = await inlineAdd(roTpl, ro, 'APPENDICES');
    expect(r.label).toMatch(/^Add after 13 → /);
    expect(r.insertAfter).toBe('13');
  });
});

describe('a new canvas table gets the number print gives it', () => {
  it('on every RO card that has a table, the Data table prefill equals print\'s caption with that table added', async () => {
    await mount(roTpl, ro);
    const keys = Object.entries(ro.mediaMap)
      .filter(([, m]) => (m?.tables || []).some((t) => (t.variant || 'grid') === 'grid'))
      .map(([k]) => k)
      .filter((k) => host.querySelector(`[data-om-section="${k}"]`));
    const pm = byTitle(ro, roTpl, 'Preventative Maintenance').id;
    const wrong: string[] = [];
    const seen = new Map<string, string>();
    for (const key of [...new Set([...keys, pm])]) {
      const card = await openModifier(key, 'Data table');
      const input = [...card.querySelectorAll('input[placeholder="e.g. Table 1-1"]')].find(
        (el) => el.closest('[data-om-section]') === card
      ) as HTMLInputElement | undefined;
      const canvas = input?.value || '';
      const probe = { id: 'probe', title: '', headers: ['A'], rows: [['']], variant: 'grid' as const };
      const m = ro.mediaMap[key] || { images: [], tables: [], alerts: [], pdfs: [], hmiPlates: [] };
      const withNew = { ...ro.mediaMap, [key]: { ...m, tables: [...(m.tables || []), probe] } };
      const print = buildDocumentTableCaptions({ ctx: ro.ctx as never, fields: ro.fields, fixed: roTpl.fixed, customSections: ro.customSections, sectionOverrides: ro.sectionOverrides, mediaMap: withNew }).get(`${key}::probe`);
      if (canvas !== print) wrong.push(`${key}: canvas ${canvas} vs print ${print}`);
      seen.set(key, canvas);
    }
    expect(keys.length).toBeGreaterThan(0);
    expect(seen.get(pm)).toBe('Table 5-2');
    expect(wrong).toEqual([]);
  }, 120_000);
});

describe('non-RO book with customs (PS go-by): inline insert is unchanged', () => {
  it('lands right after the anchor, same stored result as planning on the stored numbers', async () => {
    const ctx = { ...baseCtx, projectType: 'PS', psTemplateId: 'ps-go-by', documentNumber: 'MCI-PS-9999997-OMM-REV0' };
    const tpl = getOmTemplate('PS', { psTemplateId: 'ps-go-by', documentNumber: ctx.documentNumber, docType: 'OMM' } as never);
    let book: Book = { ctx, fields: {}, customSections: {}, sectionOverrides: emptySectionOverrides(), mediaMap: {} };
    for (const [after, title] of [['2.2', 'Custom A'], ['Custom A', 'Custom B']] as const) {
      const ctxNum = after.startsWith('Custom') ? byTitle(book, tpl, after).sectionNum : after;
      const e = addCustomShownEdit({ tpl, customSections: book.customSections, sectionOverrides: book.sectionOverrides }, { major: 2, contextNum: ctxNum, level: 2, title, content: '' });
      if ('refused' in e) throw new Error(e.refused);
      book = { ...book, customSections: zipBuilderEdit(book.customSections, e, tpl.fixed), sectionOverrides: { ...book.sectionOverrides, numbers: e.numbers } };
    }
    const r = await inlineAdd(tpl, book, 'Custom A');
    expect(r.prevInNav?.title).toBe('Custom A');
    expect(r.label).toBe(`Add after ${r.anchor.sectionNum} → ${r.navNum}`);
    const old = addCustomEdit(tpl.fixed, builderEditState(book.customSections, book.sectionOverrides), {
      major: 2, contextNum: r.anchor.sectionNum, level: 2, title: 'New after Custom A', content: '',
    });
    if ('refused' in old) throw new Error(old.refused);
    expect(old.customs.find((s) => s.title === 'New after Custom A')?.sectionNum).toBe(r.stored?.sectionNum);
  });
});
