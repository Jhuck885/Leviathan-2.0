// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { emptyCover } from '@/lib/om-front-matter';
import { getOmTemplate } from '@/lib/om-template';
import { RO_TEMPLATE_ID } from '@/lib/om-wet-templates';
import { roTemplateDraft, type RoTemplateSnapshot } from '@/lib/om-ro-template';
import { displayDensifiedFromState, majorHeadingsFromState } from '@/lib/om-major-headings';
import { compareSectionNums, displaySectionNum } from '@/lib/om-section-numbering';
import snap from '@/lib/om-presets/wet-ro-template.json';
import { OmBuilderCanvas } from '@/components/OmBuilderCanvas';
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

describe('RO Template book on the builder canvas', () => {
  it('paints every major the nav/TOC lists, not only section 1', async () => {
    const noop = () => {};
    const open = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [i + 1, true]));
    const props = {
      ctx: draft.ctx, fields: { ...tpl.emptyFieldMap(), ...draft.fields }, setField: noop,
      customSections: draft.customSections, setCustomSections: noop,
      mediaMap: draft.mediaMap, onMediaChange: noop, cover: emptyCover(), setCover: noop, revisionRows: [], setRevisionRows: noop,
      sectionOverrides: draft.sectionOverrides, setSectionOverrides: noop, setCtx: noop,
      handleDocumentNumberChange: noop, handleAddSection: noop, handleDeleteCustom: noop, handleMoveCustom: noop, canMove: () => false,
      extraMajors: [], openMajors: open, openSubs: new Proxy({}, { get: () => true }), setOpenMajors: noop, setOpenSubs: noop,
      toggleMajor: noop, toggleSub: noop, hideIds: noop, renameSection: noop, deleteSection: noop,
      showPreview: false, previewRef: { current: null }, buildPreviewHTML: () => '', generatePreview: noop, generatePdf: noop, saveDraft: noop,
      saveBusy: false, pdfBusy: false, draftStatus: '',
    };
    await act(async () => root.render(createElement(OmBuilderCanvas as never, props as never)));

    const majors = majorHeadingsFromState({ tpl, customSections: draft.customSections, sectionOverrides: draft.sectionOverrides });
    expect(majors.length).toBeGreaterThanOrEqual(13);
    const text = host.textContent || '';
    for (const title of ['System Description', 'Reverse Osmosis Membranes']) expect(text).toContain(title);
    // Every major the nav/TOC lists has its heading painted on the canvas (main painted only 1.x).
    // A major's heading is its section row in the major bar (one row per section), so the bar counts too.
    const painted = [...host.querySelectorAll('[data-om-section], [data-om-major-bar]')].map((el) => el.textContent || '');
    for (const m of majors) expect(painted.some((t) => t.includes(m.title))).toBe(true);
    expect([...host.querySelectorAll('textarea,input,[data-om-rich-cell]')].some(
      (e) => ((e as HTMLTextAreaElement).value ?? e.textContent) === 'Surface Area'
    )).toBe(true);

    // Card numbers equal the nav/TOC numbers (same renumbered copy), for every custom section.
    const shown = displayDensifiedFromState({ tpl, customSections: draft.customSections, sectionOverrides: draft.sectionOverrides });
    const wrong: string[] = [];
    let checked = 0;
    Object.values(shown.customSections).flat().forEach((c) => {
      if (c.box || c.sectionNum === '0') return;
      const card = host.querySelector(`[data-om-section="${c.id}"]`);
      if (!card) return void wrong.push(`${c.title}: no card (nav ${c.sectionNum})`);
      checked++;
      const label = card.querySelector('.font-mono')?.textContent?.replace(/^SECTION\s+/, '').trim();
      if (label !== displaySectionNum(c.sectionNum)) wrong.push(`${c.title}: card ${label} vs nav ${c.sectionNum}`);
    });
    expect(checked).toBeGreaterThan(50);
    // Cards run in nav order.
    const byId = new Map(Object.values(shown.customSections).flat().map((c) => [c.id, c.sectionNum]));
    const order = [...host.querySelectorAll('[data-om-section]')]
      .map((el) => byId.get(el.getAttribute('data-om-section') || ''))
      .filter((n): n is string => !!n);
    for (let i = 1; i < order.length; i++) {
      if (compareSectionNums(order[i - 1], order[i]) > 0) wrong.push(`order: ${order[i - 1]} before ${order[i]}`);
    }
    expect(wrong).toEqual([]);
  });
});
