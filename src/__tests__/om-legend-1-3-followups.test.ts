// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { buildOmDocumentHtml, legendCoverageInput, legendPlacement, templateLegendCoverage } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import type { MediaMap, SectionMedia } from '@/lib/om-media';
import { OmBuilderCanvas } from '@/components/OmBuilderCanvas';
import { sectionMenuEnabled } from './fixtures/section-menu';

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

type Manual = { ctx?: Opts['ctx']; fields?: Record<string, string>; customSections?: Opts['customSections']; mediaMap?: MediaMap; sectionOverrides?: Opts['sectionOverrides'] };
const overrides = (o: Partial<NonNullable<Opts['sectionOverrides']>>) => ({ ...emptySectionOverrides(), ...o }) as Opts['sectionOverrides'];
function print(m: Manual): string {
  const c = m.ctx || ctx;
  return buildOmDocumentHtml({
    ctx: c,
    cover: emptyCover(),
    revisionRows: defaultRevisionRows(c),
    fields: m.fields || FIELDS,
    fixed: c === ctx ? tpl.fixed : psTpl.fixed,
    customSections: m.customSections || {},
    mediaMap: m.mediaMap || {},
    sectionOverrides: m.sectionOverrides || emptySectionOverrides(),
  });
}
const legends = (h: string) => (h.match(/class="om-safety-legend"/g) || []).length;
const body = (h: string) => h.slice(h.indexOf('om-major-section'));

const psCtx = { ...ctx, documentNumber: 'MCI-PS-9999997-OMM-REV0', projectType: 'PS', wetTemplateId: undefined, psTemplateId: 'ps-go-by' } as Opts['ctx'];
const psTpl = getOmTemplate('PS', { psTemplateId: 'ps-go-by', documentNumber: psCtx.documentNumber, docType: 'OMM' });
const placement = (m: Manual) => {
  const c = m.ctx || ctx;
  const full = { ctx: c, fields: m.fields || FIELDS, fixed: c === ctx ? tpl.fixed : psTpl.fixed, customSections: m.customSections || {}, mediaMap: m.mediaMap || {}, sectionOverrides: m.sectionOverrides };
  const out = legendPlacement(full);
  // The builder runs the walk on the reduced manual; it must give the same sets.
  const reduced = legendPlacement(legendCoverageInput(full));
  expect([...reduced.dropped].sort()).toEqual([...out.dropped].sort());
  expect([...reduced.covered].sort()).toEqual([...out.covered].sort());
  return out;
};

const custom13 = { 1: [{ id: 'c13', sectionNum: '1.3', title: 'Own safety', content: 'Own safety body', level: 2 }] } as Opts['customSections'];
// A stock section moved under 1.3 within its own major (a stored number into another major does not move it).
const renumbered = overrides({ numbers: { s1_2: '1.3.9' } });

// A custom 1.3 whose text repeats a stock field: print drops it unless it has media, and the flag counts.
const REPEATED = 'This repeated paragraph is long enough to count as the same text as a stock field.';
const repeatedFields = { ...FIELDS, s2_1: REPEATED };
const repeated13 = { 1: [{ id: 'c13r', sectionNum: '1.3', title: 'Own safety', content: REPEATED, level: 2 }] } as Opts['customSections'];
const renumbered221 = overrides({ numbers: { s1_2: '1.3.10' } });
const repeatedManual: Manual = { fields: repeatedFields, customSections: repeated13, sectionOverrides: renumbered221, mediaMap: { c13r: L, s1_2: L } };

describe('print', () => {
  it('nit 1: with no template legend (a custom section numbered 1.3), 1.3.x flags print their own legend', () => {
    expect(legends(print({ customSections: custom13 }))).toBe(0);
    expect(legends(print({ customSections: custom13, mediaMap: { c13: L } }))).toBe(1);
    expect(legends(print({ customSections: custom13, mediaMap: { s1_3_1: L } }))).toBe(1);
    expect(legends(print({ sectionOverrides: overrides({ hidden: stock13 }) }))).toBe(0);
  });

  it('nit 2: a stock section renumbered under 1.3 does not print the legend a second time', () => {
    expect(legends(print({ sectionOverrides: renumbered }))).toBe(1);
    expect(legends(print({ sectionOverrides: renumbered, mediaMap: { s1_2: L } }))).toBe(1);
  });

  it('nit 3: under a template 1.3, legend-only stock subsection still emits heading (always-emit) but no second legend', () => {
    // Empty fields: heading still prints; template 1.3 covers the legend.
    const fields = { ...FIELDS, s1_3_2: '', s2_1_2: '' };
    const html = print({ fields, mediaMap: { s1_3_2: L } });
    expect(legends(html)).toBe(1);
    expect(body(html)).toContain('data-sec="1.3.2"');
    // Same heading appears with or without the flag (flag does not add a second legend under 1.3).
    expect(body(html)).toContain('data-sec="1.3.2"');
    expect(legends(print({ fields }))).toBe(1);
    expect(body(print({ fields }))).toContain('data-sec="1.3.2"');
    // Outside 1.3 the flag alone still prints the section with its own legend.
    const outside = print({ fields, mediaMap: { s2_1_2: L } });
    expect(legends(outside)).toBe(2);
    expect(body(outside)).toContain('data-sec="2.1.2"');
  });
});

describe('legend dropped with its heading', () => {
  it('must: a custom section numbered 1.3 replaces the stock 1.3 intro, so its flag never prints', () => {
    expect(legends(print({ customSections: custom13, mediaMap: { s1_3: L } }))).toBe(0);
    const full = { ctx, fields: FIELDS, fixed: tpl.fixed, customSections: custom13, mediaMap: { s1_3: L } };
    const { covered, dropped } = legendPlacement(full);
    expect(dropped.has('s1_3')).toBe(true);
    expect(covered.has('s1_3')).toBe(false);
    expect([...legendPlacement(legendCoverageInput(full)).dropped].sort()).toEqual([...dropped].sort());
    // With the stock 1.3 heading printing, the intro is covered by the template legend instead.
    const stock = legendPlacement({ ...full, customSections: {} });
    expect(stock.dropped.has('s1_3')).toBe(false);
    expect(stock.covered.has('s1_3')).toBe(true);
  });
});

describe('templateLegendCoverage', () => {
  it('should: the reduced manual keeps the flag, so a repeated-text custom 1.3 with only a flag is kept', () => {
    const html = print(repeatedManual);
    // The custom 1.3 prints with its own legend, so there is no template legend; 2.2.1 (shown under it) prints its own too.
    expect(legends(html)).toBe(2);
    const full = { ctx, fields: repeatedFields, fixed: tpl.fixed, customSections: repeated13, mediaMap: repeatedManual.mediaMap!, sectionOverrides: renumbered221 };
    expect(templateLegendCoverage(full).has('s1_2')).toBe(false);
    expect(templateLegendCoverage(legendCoverageInput(full)).has('s1_2')).toBe(false);
    // Without the flag on the custom, print drops it and the template legend covers 2.2.1.
    const noFlag = { ...full, mediaMap: { s1_2: L } };
    expect(templateLegendCoverage(legendCoverageInput(noFlag)).has('s1_2')).toBe(true);
  });

  it('gives the same sections from the reduced manual as from the full one', () => {
    const manuals: Manual[] = [
      {},
      { customSections: custom13, mediaMap: { s1_3_1: L } },
      { sectionOverrides: renumbered, mediaMap: { s1_2: L } },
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

// Round 3: the walk records the sections that print; every other section is "does not print".
const s21Text = { ...FIELDS, s2_1: 'Two one intro body' };
const stock13Hidden = overrides({ hidden: stock13 });
const warrantyDup = { 1: [{ id: 'cw', sectionNum: '1.8', title: 'Warranty and Limitations', content: 'Warranty dup body', level: 2 }] } as Opts['customSections'];
const warrantyNums = { 'parent:1.7': '1.8' };
const warrantyShown = overrides({ numbers: warrantyNums });
const warrantyHidden = overrides({ hidden: ['s1_7_1', 's1_7_2'], numbers: warrantyNums });
const psFields = {};

describe('legend placement follows what prints', () => {
  it('must: a stock 2.1 that prints its own heading prints its legend (TRT go-by)', () => {
    const html = print({ fields: s21Text, mediaMap: { s2_1: L } });
    // The template 1.3 legend plus the 2.1 legend, after the 2.1 text.
    expect(legends(html)).toBe(2);
    expect(html.lastIndexOf('class="om-safety-legend"')).toBeGreaterThan(html.indexOf('Two one intro body'));
    const p = placement({ fields: s21Text, mediaMap: { s2_1: L } });
    expect(p.dropped.has('s2_1')).toBe(false);
    expect(p.covered.has('s2_1')).toBe(false);
    // Unflagged, the builder offers the button there.
    expect(placement({ fields: s21Text }).dropped.has('s2_1')).toBe(false);
    // An empty 2.1 with only the flag prints too (its heading comes from the parent or from the flag).
    const empty = { ...FIELDS, s2_1: '' };
    expect(legends(print({ fields: empty, mediaMap: { s2_1: L } }))).toBe(2);
    expect(placement({ fields: empty, mediaMap: { s2_1: L } }).dropped.has('s2_1')).toBe(false);
    expect(placement({ fields: empty }).dropped.has('s2_1')).toBe(false);
  });

  it.each(['s2_1', 's2_2'])('%s flagged in a TRT go-by, with or without its own text, prints its legend and is not dropped', (id) => {
    for (const fields of [{ ...FIELDS, [id]: 'Own intro body' }, { ...FIELDS, [id]: '' }]) {
      const m = { fields, mediaMap: { [id]: L } };
      // The template 1.3 legend plus this section's own.
      expect(legends(print(m))).toBe(2);
      expect(placement(m).dropped.has(id)).toBe(false);
      expect(placement(m).covered.has(id)).toBe(false);
      expect(placement({ fields }).dropped.has(id)).toBe(false);
    }
  });

  it('marks the sections that print: stock, custom, major intro, and empty majors that still print', () => {
    const p = placement({ customSections: custom13, mediaMap: { c13: L } });
    expect(p.dropped.has('c13')).toBe(false);
    expect(p.dropped.has('s1')).toBe(false);
    expect(p.dropped.has('s1_3_1')).toBe(false);
    // PS: empty majors (and their empty fixed kids) still print headings — TOC/body parity.
    // A flag on a shown section still adds a legend.
    const m2 = psTpl.fixed.filter(([id]) => id === 's2' || id.startsWith('s2_')).map(([id]) => id);
    const target = m2.find((id) => id !== 's2') as string;
    const emptyM2 = Object.fromEntries(m2.map((id) => [id, '']));
    const targetNum = psTpl.fixed.find(([id]) => id === target)?.[2];
    expect(print({ ctx: psCtx, fields: emptyM2 })).toContain('data-sec="' + targetNum + '"');
    expect(print({ ctx: psCtx, fields: emptyM2 })).toContain('Section 2.0 ');
    expect(legends(print({ ctx: psCtx, fields: emptyM2, mediaMap: { [target]: L } }))).toBe(legends(print({ ctx: psCtx, fields: emptyM2 })) + 1);
    expect(placement({ ctx: psCtx, fields: emptyM2 }).dropped.has(target)).toBe(false);
  });

  it('marks a solo page as printing', () => {
    const page = { 2: [{ id: 'pg1', sectionNum: '2', title: 'Own page', content: 'Page body', level: 2, page: true, insertAfter: '2.1' }] } as unknown as Opts['customSections'];
    const withPage = print({ customSections: page, mediaMap: { pg1: L } });
    expect(legends(withPage)).toBe(legends(print({ customSections: page })) + 1);
    expect(placement({ customSections: page, mediaMap: { pg1: L } }).dropped.has('pg1')).toBe(false);
  });

  it('#42 parent heading from a custom section: a stock section renumbered under it is still covered', () => {
    // The custom sorts first under 1.3, so the custom branch prints the 1.3 heading and legend.
    const extra = { 1: [{ id: 'c130', sectionNum: '1.3.0', title: 'Extra safety', content: 'Extra safety body', level: 3 }] } as Opts['customSections'];
    const m = { customSections: extra, sectionOverrides: renumbered, mediaMap: { s1_2: L } };
    const html = body(print(m));
    expect(html.indexOf('Extra safety body')).toBeGreaterThan(html.indexOf('class="om-safety-legend"'));
    expect(html.indexOf('Extra safety body')).toBeLessThan(html.indexOf('data-sec="1.2.2"'));
    expect(legends(html)).toBe(1);
    expect(placement(m).covered.has('s1_2')).toBe(true);
  });

  it('should: a custom 1.3 with every stock 1.3.x hidden drops the 1.3 intro flag', () => {
    const m = { customSections: custom13, sectionOverrides: stock13Hidden, mediaMap: { s1_3: L } };
    expect(legends(print(m))).toBe(0);
    expect(placement(m).dropped.has('s1_3')).toBe(true);
    expect(placement({ ...m, mediaMap: {} }).dropped.has('s1_3')).toBe(true);
    // No custom 1.3 either: with every 1.3.x hidden the 1.3 heading and intro do not print.
    expect(legends(print({ sectionOverrides: stock13Hidden, mediaMap: { s1_3: L } }))).toBe(0);
    expect(placement({ sectionOverrides: stock13Hidden, mediaMap: { s1_3: L } }).dropped.has('s1_3')).toBe(true);
  });

  it('should: a title-duplicate custom prints with its parent intro, and is dropped when the parent is (PS go-by 1.7)', () => {
    const shown = { ctx: psCtx, fields: psFields, customSections: warrantyDup, mediaMap: { cw: L }, sectionOverrides: warrantyShown };
    const shownHtml = print(shown);
    expect(shownHtml).toContain('Warranty dup body');
    expect(legends(shownHtml)).toBe(legends(print({ ...shown, mediaMap: {} })) + 1);
    expect(placement(shown).dropped.has('cw')).toBe(false);
    const hidden = { ...shown, sectionOverrides: warrantyHidden };
    const hiddenHtml = print(hidden);
    expect(hiddenHtml).not.toContain('Warranty dup body');
    expect(legends(hiddenHtml)).toBe(legends(print({ ...hidden, mediaMap: {} })));
    expect(placement(hidden).dropped.has('cw')).toBe(true);
    expect(placement(hidden).dropped.has('s1_7')).toBe(true);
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
      ctx: m.ctx || ctx, fields: m.fields || FIELDS, setField: noop, customSections: m.customSections || {}, setCustomSections: noop,
      mediaMap: m.mediaMap || {}, onMediaChange: noop, cover: emptyCover(), setCover: noop, revisionRows: [], setRevisionRows: noop,
      sectionOverrides: m.sectionOverrides || emptySectionOverrides(), setSectionOverrides: noop, setCtx: noop,
      handleDocumentNumberChange: noop, handleAddSection: noop, handleDeleteCustom: noop, handleMoveCustom: noop, canMove: () => false,
      extraMajors: [], openMajors: { 1: true, 2: true }, openSubs: { '1.2': true, '1.3': true, '1.7': true, '2.1': true, '2.2': true }, setOpenMajors: noop, setOpenSubs: noop,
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

  const sectionEl = (id: string) => host.querySelector(`[data-om-section="${id}"]`) as HTMLElement;
  const legendButtons = async (el: HTMLElement) => (await sectionMenuEnabled(el)).filter((t) => t === 'Safety legend').length;

  it('must: no legend button or "prints here" card on the stock 1.3 intro a custom 1.3 replaces', async () => {
    await mount({ customSections: custom13 });
    expect(sectionEl('s1_3')).toBeTruthy();
    expect(await legendButtons(sectionEl('s1_3'))).toBe(0);
    // Another stock 1.3.x still offers its own legend there (nit 1).
    expect(await legendButtons(sectionEl('s1_3_1'))).toBe(1);
    await mount({ customSections: custom13, mediaMap: { s1_3: L } });
    const card = sectionEl('s1_3').querySelector('[data-testid="section-safety-legend"]');
    expect(card?.textContent || '').toContain('does not print');
    expect(card?.textContent || '').not.toContain('prints here');
    expect([...(card?.querySelectorAll('button') || [])].map((b) => b.textContent)).toEqual(['Remove']);
  });

  it('should: the builder agrees with print for a repeated-text custom 1.3 kept by its flag', async () => {
    await mount(repeatedManual);
    const card = sectionEl('s1_2').querySelector('[data-testid="section-safety-legend"]');
    expect(card?.textContent || '').toContain('prints here');
    expect(notice.test(card?.textContent || '')).toBe(false);
  });

  it('nit 2: a stock section renumbered under 1.3 gets the notice, as print skips its legend', async () => {
    await mount({ sectionOverrides: renumbered, mediaMap: { s1_2: L } });
    expect(cards().length).toBe(1);
    expect(notice.test(cards()[0])).toBe(true);
  });

  const cardText = (id: string) => sectionEl(id)?.querySelector('[data-testid="section-safety-legend"]')?.textContent || '';

  it('must: a stock 2.1 with its own text offers the legend and says it prints here (TRT go-by)', async () => {
    await mount({ fields: s21Text });
    expect(await legendButtons(sectionEl('s2_1'))).toBe(1);
    await mount({ fields: s21Text, mediaMap: { s2_1: L } });
    expect(cardText('s2_1')).toContain('prints here');
    expect(cardText('s2_1')).not.toContain('does not print');
  });

  it.each(['s2_1', 's2_2'])('%s in a TRT go-by offers + Safety Legend and its flag says prints here, with or without text', async (id) => {
    for (const fields of [{ ...FIELDS, [id]: 'Own intro body' }, { ...FIELDS, [id]: '' }]) {
      await mount({ fields });
      expect(await legendButtons(sectionEl(id))).toBe(1);
      await mount({ fields, mediaMap: { [id]: L } });
      expect(cardText(id)).toContain('prints here');
      expect(cardText(id)).not.toContain('does not print');
    }
  });

  it('should: a custom 1.3 with every stock 1.3.x hidden: the 1.3 intro says its legend does not print', async () => {
    await mount({ customSections: custom13, sectionOverrides: stock13Hidden });
    expect(sectionEl('s1_3')).toBeTruthy();
    expect(await legendButtons(sectionEl('s1_3'))).toBe(0);
    await mount({ customSections: custom13, sectionOverrides: stock13Hidden, mediaMap: { s1_3: L } });
    expect(cardText('s1_3')).toContain('does not print');
  });

  it('should: a title-duplicate custom section card follows its parent intro (PS go-by 1.7)', async () => {
    await mount({ ctx: psCtx, fields: psFields, customSections: warrantyDup, sectionOverrides: warrantyShown });
    expect(await legendButtons(sectionEl('cw'))).toBe(1);
    await mount({ ctx: psCtx, fields: psFields, customSections: warrantyDup, mediaMap: { cw: L }, sectionOverrides: warrantyShown });
    expect(cardText('cw')).toContain('prints here');
    await mount({ ctx: psCtx, fields: psFields, customSections: warrantyDup, sectionOverrides: warrantyHidden });
    expect(sectionEl('cw')).toBeTruthy();
    expect(await legendButtons(sectionEl('cw'))).toBe(0);
    await mount({ ctx: psCtx, fields: psFields, customSections: warrantyDup, sectionOverrides: warrantyHidden, mediaMap: { cw: L } });
    expect(cardText('cw')).toContain('does not print');
  });
});
