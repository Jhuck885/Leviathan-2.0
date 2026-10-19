// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { buildOmDocumentHtml, legendCoverageInput, templateLegendCoverage } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import type { MediaMap, SectionMedia } from '@/lib/om-media';
import { OmBuilderCanvas } from '@/components/OmBuilderCanvas';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Opts = Parameters<typeof buildOmDocumentHtml>[0];
const ctx = {
  documentNumber: 'MCI-TRT-9999997-OMM-REV0',
  projectType: 'TRT',
  projectNumber: '9999997',
  client: 'E2E 9999997',
  description: '',
  docType: 'OMM',
  docTypeName: 'O&M Manual',
  revision: '0',
  revisionLabel: 'REV0',
  wetTemplateId: 'plh-goby',
} as Opts['ctx'];
const tpl = getOmTemplate('TRT', { wetTemplateId: 'plh-goby', documentNumber: ctx.documentNumber, docType: 'OMM' });
const FIELDS = { s1_3: 'Safety body', s1_3_1: 'Sub body', s2_1_1: 'Two one one body' };
const L: SectionMedia = { images: [], tables: [], alerts: [], safetyLegend: true };
const stock13 = tpl.fixed.filter(([id]) => id.startsWith('s1_3_')).map(([id]) => id);

type Manual = { fields?: Record<string, string>; customSections?: Opts['customSections']; mediaMap?: MediaMap; sectionOverrides?: Opts['sectionOverrides'] };
const overrides = (o: Partial<NonNullable<Opts['sectionOverrides']>>) => ({ ...emptySectionOverrides(), ...o }) as Opts['sectionOverrides'];
function print(m: Manual): string {
  return buildOmDocumentHtml({
    ctx,
    cover: emptyCover(),
    revisionRows: defaultRevisionRows(ctx),
    fields: m.fields || FIELDS,
    fixed: tpl.fixed,
    customSections: m.customSections || {},
    mediaMap: m.mediaMap || {},
    sectionOverrides: m.sectionOverrides || emptySectionOverrides(),
  });
}
const legends = (h: string) => (h.match(/class="om-safety-legend"/g) || []).length;
const body = (h: string) => h.slice(h.indexOf('om-major-section'));

const custom13 = { 1: [{ id: 'c13', sectionNum: '1.3', title: 'Own safety', content: 'Own safety body', level: 2 }] } as Opts['customSections'];
const renumbered = overrides({ numbers: { s2_1_1: '1.3.9' } });

describe('print', () => {
  it('nit 1: with no template legend (a custom section numbered 1.3), 1.3.x flags print their own legend', () => {
    expect(legends(print({ customSections: custom13 }))).toBe(0);
    expect(legends(print({ customSections: custom13, mediaMap: { c13: L } }))).toBe(1);
    expect(legends(print({ customSections: custom13, mediaMap: { s1_3_1: L } }))).toBe(1);
    expect(legends(print({ sectionOverrides: overrides({ hidden: stock13 }) }))).toBe(0);
  });

  it('nit 2: a stock section renumbered under 1.3 does not print the legend a second time', () => {
    expect(legends(print({ sectionOverrides: renumbered }))).toBe(1);
    expect(legends(print({ sectionOverrides: renumbered, mediaMap: { s2_1_1: L } }))).toBe(1);
  });

  it('nit 3: under a template 1.3, a stock subsection with only the legend flag prints no empty heading', () => {
    // Empty fields, so the sections print no stock wording either.
    const fields = { ...FIELDS, s1_3_2: '', s2_1_2: '' };
    const html = print({ fields, mediaMap: { s1_3_2: L } });
    expect(legends(html)).toBe(1);
    expect(body(html)).not.toContain('data-sec="1.3.2"');
    expect(body(html)).toBe(body(print({ fields })));
    // Outside 1.3 the flag alone still prints the section with its legend.
    const outside = print({ fields, mediaMap: { s2_1_2: L } });
    expect(legends(outside)).toBe(2);
    expect(body(outside)).toContain('data-sec="2.1.2"');
  });
});

describe('templateLegendCoverage', () => {
  it('gives the same sections from the reduced manual as from the full one', () => {
    const manuals: Manual[] = [
      {},
      { customSections: custom13, mediaMap: { s1_3_1: L } },
      { sectionOverrides: renumbered, mediaMap: { s2_1_1: L } },
      { sectionOverrides: overrides({ hidden: stock13 }) },
      { mediaMap: { s1_3_2: { ...L, alerts: [{ id: 'a1', type: 'NOTE', message: 'n' }], textBoxes: [{ id: 'b1', content: 'Box', align: 'left', border: true }] } } },
    ];
    manuals.forEach((m) => {
      const full = { ctx, fields: FIELDS, fixed: tpl.fixed, customSections: m.customSections || {}, mediaMap: m.mediaMap || {}, sectionOverrides: m.sectionOverrides };
      expect([...templateLegendCoverage(legendCoverageInput(full))].sort()).toEqual([...templateLegendCoverage(full)].sort());
    });
    expect(templateLegendCoverage({ ctx, fields: FIELDS, fixed: tpl.fixed, customSections: custom13, mediaMap: {} }).size).toBe(0);
    expect(templateLegendCoverage({ ctx, fields: FIELDS, fixed: tpl.fixed, customSections: {}, mediaMap: {} }).has('s1_3_1')).toBe(true);
  });
});

describe('builder notice follows print', () => {
  let root: Root;
  let host: HTMLDivElement;
  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  async function mount(m: Manual) {
    const noop = () => {};
    const props = {
      ctx, fields: FIELDS, setField: noop, customSections: m.customSections || {}, setCustomSections: noop,
      mediaMap: m.mediaMap || {}, onMediaChange: noop, cover: emptyCover(), setCover: noop, revisionRows: [], setRevisionRows: noop,
      sectionOverrides: m.sectionOverrides || emptySectionOverrides(), setSectionOverrides: noop, setCtx: noop,
      handleDocumentNumberChange: noop, handleAddSection: noop, handleDeleteCustom: noop, handleMoveCustom: noop, canMove: () => false,
      extraMajors: [], openMajors: { 1: true, 2: true }, openSubs: { '1.3': true, '2.1': true }, setOpenMajors: noop, setOpenSubs: noop,
      toggleMajor: noop, toggleSub: noop, hideIds: noop, renameSection: noop, deleteSection: noop,
      showPreview: false, previewRef: { current: null }, buildPreviewHTML: () => '', generatePreview: noop, generatePdf: noop, saveDraft: noop,
      saveBusy: false, pdfBusy: false, draftStatus: '',
    };
    await act(async () => root.render(createElement(OmBuilderCanvas as never, props as never)));
  }
  const cards = () => [...host.querySelectorAll('[data-testid="section-safety-legend"]')].map((c) => c.textContent || '');
  const notice = /already prints under 1\.3/;

  it('nit 1: no "already prints" notice when the template legend does not print', async () => {
    await mount({ customSections: custom13, mediaMap: { s1_3_1: L } });
    expect(cards().length).toBe(1);
    expect(notice.test(cards()[0])).toBe(false);
    expect(cards()[0]).toContain('prints here');
    // With the template legend printing, the same 1.3.1 flag gets the notice.
    await mount({ mediaMap: { s1_3_1: L } });
    expect(cards().length).toBe(1);
    expect(notice.test(cards()[0])).toBe(true);
  });

  it('nit 2: a stock section renumbered under 1.3 gets the notice, as print skips its legend', async () => {
    await mount({ sectionOverrides: renumbered, mediaMap: { s2_1_1: L } });
    expect(cards().length).toBe(1);
    expect(notice.test(cards()[0])).toBe(true);
  });
});
