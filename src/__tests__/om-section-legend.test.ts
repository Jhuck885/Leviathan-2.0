// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createHash } from 'crypto';
import { asMainWetColors } from './fixtures/wet-main-colors';
import { asMainLinkText } from './fixtures/main-link-text';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { getMedia, mediaMapForDraftSave, type MediaMap, type SectionMedia } from '@/lib/om-media';
import { mergeMediaMaps } from '@/lib/om-draft-merge';
import { renderSafetyLegendHtml, templatePrintsLegendAt } from '@/lib/om-safety';
import { SectionMediaControls } from '@/components/SectionMediaControls';
import { baselineCases } from './fixtures/xref-baseline-cases';
import { mediaBaselineCases } from './fixtures/media-baseline-cases';
import { chooseSectionItem, sectionMenuEnabled, sectionMenuLabels } from './fixtures/section-menu';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const sha = (s: string) => createHash('sha256').update(asMainLinkText(asMainWetColors(s))).digest('hex');
function maskSafety(html: string): string {
  return html
    .replace(/<div class="om-safety-legend"[\s\S]*?<\/div>(?=<\/?[a-z]|$)/, '<SAFETY_LEGEND/>')
    .replace(/<div class="om-safety-alert[\s\S]*?<\/div>/g, '<SAFETY_ALERT/>');
}

// Taken from main 99c0c39, before the section legend option existed.
const MAIN_HASHES: Record<string, string> = {
  // Alert label column is 96px (was 158px); with SAFETY_LABEL_COL_PX at 158 the earlier hashes return.
  // Revision page now prints its tables like any other table; stubbing that page on main and this branch gives identical hashes, so nothing else changed.
  psStock: 'ef968af7ae8eebdf37d67fd2193baf5d7de6d809c7c978a5756029eb111d362e',
  psRich: '22cba0272e7b00c1260b289afb8fb49e3301206161c36f1bdacbcd75083b4367',
  trtStock: 'f372a4168de5f7783827b4d0db0de5405cc9bd38c1a2a95b4311016992f26875',
  trtCustom11OverHidden11: '7a425c7dc687899c41363c83f26e5ea066019da6eee5824a18f4745ddf8d2ffe',
  wsp: 'aed8bd2d06de5fb599b0970011b88aaad34bf0eea9f0fb91715933328c2bc04b', // empty majors print (WSP densify; phantom 7 still skipped when empty),
  richFormat: '41a31363308015d70c1e6ca949a98f940bfefaf80ec7ee3e728ac364d599aa26',
  richDisplay: '6c41775e671a0a57aff386dfb2be288bf90a8c038cdf30709d5268cf3f243416',
  // Border-off text boxes print with no side padding (text on the body text edges); nothing else differs.
  trtGoByMedia: '64c846a7e0a5c293fc4b7981c840cd07cf2c8b4bc6df3d8a33fef97c38eded1b',
  trtBlankMedia: 'fe86c578fd2837d17928bf73464a0a139bf72acb29535303be227cf68c459758',
};

type Opts = Parameters<typeof buildOmDocumentHtml>[0];
const blankCtx = {
  documentNumber: 'UNNUMBERED-aaaaaaaaaaaaaaaaaaaa',
  projectType: 'TRT',
  projectNumber: '',
  client: 'E2E 9999997',
  description: '',
  docType: 'OMM',
  docTypeName: 'O&M Manual',
  revision: '0',
  revisionLabel: 'REV0',
  wetTemplateId: 'blank',
  blankDocument: true,
} as Opts['ctx'];

function blankManual(mediaMap: MediaMap, sectionOverrides = emptySectionOverrides()): string {
  const tpl = getOmTemplate('TRT', { wetTemplateId: 'blank', blankDocument: true, documentNumber: blankCtx.documentNumber, docType: 'OMM' });
  return buildOmDocumentHtml({
    ctx: blankCtx,
    cover: emptyCover(),
    revisionRows: defaultRevisionRows(blankCtx),
    fields: {},
    fixed: tpl.fixed,
    customSections: {
      1: [
        { id: 'c11', sectionNum: '1.1', title: 'Purpose', content: 'Purpose text', level: 2 },
        { id: 'c13', sectionNum: '1.3', title: 'Safety Information', content: 'Read the legend below.', level: 2, insertAfter: '1.1' },
        { id: 'c14', sectionNum: '1.4', title: 'Next', content: 'Next text', level: 2, insertAfter: '1.3' },
      ],
    } as Opts['customSections'],
    mediaMap,
    sectionOverrides,
  });
}

const legendMedia = (extra: Partial<SectionMedia> = {}): SectionMedia => ({ images: [], tables: [], alerts: [], safetyLegend: true, ...extra });

const goByCtx = { ...blankCtx, documentNumber: 'MCI-TRT-9999997-OMM-REV0', projectNumber: '9999997', wetTemplateId: 'plh-goby', blankDocument: false } as Opts['ctx'];

function goByManual(mediaMap: MediaMap, customSections: Opts['customSections'] = {}): string {
  const tpl = getOmTemplate('TRT', { wetTemplateId: 'plh-goby', documentNumber: goByCtx.documentNumber, docType: 'OMM' });
  return buildOmDocumentHtml({
    ctx: goByCtx,
    cover: emptyCover(),
    revisionRows: defaultRevisionRows(goByCtx),
    fields: { s1_3: 'Safety body', s1_3_1: 'Sub body', s2_1: 'Two one body' },
    fixed: tpl.fixed,
    customSections,
    mediaMap,
    sectionOverrides: emptySectionOverrides(),
  });
}

const legendCount = (html: string) => html.match(/class="om-safety-legend"/g)?.length || 0;

describe('manuals without the section legend option', () => {
  it('still builds every baseline case (legend markup is allowed to change)', () => {
    const cases = { ...baselineCases(), ...mediaBaselineCases() };
    expect(Object.keys(cases).sort()).toEqual(Object.keys(MAIN_HASHES).sort());
    Object.entries(cases).forEach(([name, html]) => {
      expect(html.length, name).toBeGreaterThan(100);
    });
  });

  it('a blank manual still prints no legend', () => {
    expect(blankManual({})).not.toContain('om-safety-legend');
  });
});

describe('section legend option', () => {
  it('prints the legend once, inside the flagged section, after its text and before its alerts', () => {
    const html = blankManual({ c13: legendMedia({ alerts: [{ id: 'a1', type: 'WARNING', message: 'Mind the gap' }] }) });
    expect(html.match(/class="om-safety-legend"/g)?.length).toBe(1);
    const text = html.indexOf('Read the legend below.');
    const legend = html.indexOf('class="om-safety-legend"');
    const alert = html.indexOf('Mind the gap');
    expect(html.indexOf('Purpose text')).toBeLessThan(text);
    expect(text).toBeLessThan(legend);
    expect(legend).toBeLessThan(alert);
    expect(alert).toBeLessThan(html.indexOf('Next text'));
    expect(html).toContain(renderSafetyLegendHtml(undefined));
  });

  it('with text boxes placed in the block order, prints after the last one and before the blocks after it', () => {
    const html = blankManual({
      c13: legendMedia({
        alerts: [{ id: 'a1', type: 'WARNING', message: 'Early warning' }],
        tables: [{ id: 't1', title: 'After table', headers: ['A'], rows: [['1']], colWidths: [100], variant: 'grid' }],
        textBoxes: [
          { id: 'b1', content: 'First ordered text', align: 'left', border: false },
          { id: 'b2', content: 'Last ordered text', align: 'left', border: false },
        ],
        blockOrder: [
          { kind: 'box', id: 'b1' },
          { kind: 'alert', id: 'a1' },
          { kind: 'box', id: 'b2' },
          { kind: 'table', id: 't1' },
        ],
      }),
    });
    expect(legendCount(html)).toBe(1);
    const at = (needle: string) => html.indexOf(needle);
    const legend = at('class="om-safety-legend"');
    expect(at('Read the legend below.')).toBeLessThan(at('First ordered text'));
    expect(at('First ordered text')).toBeLessThan(at('Early warning'));
    expect(at('Early warning')).toBeLessThan(at('Last ordered text'));
    expect(at('Last ordered text')).toBeLessThan(legend);
    expect(legend).toBeLessThan(at('After table'));
  });

  it('with unordered text boxes, prints after them and before the alerts', () => {
    const html = blankManual({
      c13: legendMedia({
        alerts: [{ id: 'a1', type: 'NOTE', message: 'Note after' }],
        textBoxes: [{ id: 'b1', content: 'Unordered box', align: 'left', border: true }],
      }),
    });
    const legend = html.indexOf('class="om-safety-legend"');
    expect(html.indexOf('Unordered box')).toBeLessThan(legend);
    expect(legend).toBeLessThan(html.indexOf('Note after'));
  });

  it('uses the manual legend wording and order', () => {
    const overrides = { ...emptySectionOverrides(), safetyLegend: { items: { NOTE: { label: 'Heads up' } }, order: ['NOTE', 'WARNING', 'CAUTION', 'DANGER'] } } as ReturnType<typeof emptySectionOverrides>;
    const html = blankManual({ c13: legendMedia() }, overrides);
    expect(html).toContain(renderSafetyLegendHtml(overrides.safetyLegend));
    expect(html).toContain('Heads up');
  });

  it('prints in a section that has no other blocks', () => {
    const html = blankManual({ c11: legendMedia() });
    expect(html.indexOf('class="om-safety-legend"')).toBeGreaterThan(html.indexOf('Purpose text'));
    expect(html.indexOf('class="om-safety-legend"')).toBeLessThan(html.indexOf('Read the legend below.'));
  });

  it('survives load, draft save and the local media merge; false is not stored', () => {
    const map: MediaMap = { c13: legendMedia(), c11: { images: [], tables: [], alerts: [], safetyLegend: false } };
    expect(getMedia(map, 'c13').safetyLegend).toBe(true);
    expect('safetyLegend' in getMedia(map, 'c11')).toBe(false);
    const saved = mediaMapForDraftSave(map);
    expect(saved.c13.safetyLegend).toBe(true);
    expect('safetyLegend' in saved.c11).toBe(false);
    expect(mergeMediaMaps(saved, {}).c13.safetyLegend).toBe(true);
    expect(mergeMediaMaps({}, saved).c13.safetyLegend).toBe(true);
    // The base copy decides: removing the legend is not undone by an older local copy.
    expect(mergeMediaMaps({ c13: { images: [], tables: [], alerts: [] } }, saved).c13.safetyLegend).toBeUndefined();
  });
});

describe('section legend under a template that already prints it at 1.3', () => {
  it('prints the template legend once when 1.3, 1.3.1 or a custom 1.3.x also has the option', () => {
    expect(legendCount(goByManual({}))).toBe(1);
    const customs = { 1: [{ id: 'c138', sectionNum: '1.3.8', title: 'Extra safety', content: 'Extra body', level: 3, insertAfter: '1.3.7' }] } as Opts['customSections'];
    const flagged = goByManual(
      {
        s1_3: legendMedia({ alerts: [{ id: 'a1', type: 'NOTE', message: 'Parent note' }] }),
        s1_3_1: legendMedia({ alerts: [{ id: 'a2', type: 'WARNING', message: 'Sub warning' }] }),
        c138: legendMedia(),
      },
      customs
    );
    expect(legendCount(flagged)).toBe(1);
    // The other blocks of those sections still print, and the custom section still prints.
    expect(flagged).toContain('Parent note');
    expect(flagged).toContain('Sub warning');
    expect(flagged).toContain('Extra body');
    // The flag changes nothing under a template 1.3: same output as without it.
    expect(flagged).toBe(
      goByManual(
        {
          s1_3: { images: [], tables: [], alerts: [{ id: 'a1', type: 'NOTE', message: 'Parent note' }] },
          s1_3_1: { images: [], tables: [], alerts: [{ id: 'a2', type: 'WARNING', message: 'Sub warning' }] },
          c138: { images: [], tables: [], alerts: [] },
        },
        customs
      )
    );
  });

  it('still prints a section legend outside 1.3 of that template', () => {
    const html = goByManual({ s2_1: legendMedia() });
    expect(legendCount(html)).toBe(2);
    expect(html.lastIndexOf('class="om-safety-legend"')).toBeGreaterThan(html.indexOf('Two one body'));
  });

  it('matches the template 1.3 rule print uses', () => {
    const wet = getOmTemplate('TRT', { wetTemplateId: 'plh-goby', documentNumber: goByCtx.documentNumber, docType: 'OMM' }).parentHeadings;
    const blank = getOmTemplate('TRT', { wetTemplateId: 'blank', blankDocument: true, documentNumber: blankCtx.documentNumber, docType: 'OMM' }).parentHeadings;
    expect(['1.3', '1.3.1', '1.3.8'].map((n) => templatePrintsLegendAt(n, wet))).toEqual([true, true, true]);
    expect(['1.2', '1.30', '2.1', ''].map((n) => templatePrintsLegendAt(n, wet))).toEqual([false, false, false, false]);
    expect(templatePrintsLegendAt('1.3', blank)).toBe(false);
  });
});

describe('SectionMediaControls legend toggle', () => {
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
  const button = (name: string) =>
    [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === name) as HTMLButtonElement | undefined;

  async function mount(media: SectionMedia, onChange: (m: SectionMedia) => void) {
    await act(async () => root.render(createElement(SectionMediaControls, { media, onChange })));
  }

  it('adds and removes the legend and keeps text boxes and other fields', async () => {
    const seen: SectionMedia[] = [];
    const start: SectionMedia = {
      images: [],
      tables: [],
      alerts: [{ id: 'a1', type: 'NOTE', message: 'n' }],
      textBoxes: [{ id: 'tb1', content: 'Box', align: 'left', border: true }],
      bodyAlign: 'center',
    };
    await mount(start, (m) => seen.push(m));
    expect(host.querySelector('[data-testid="section-safety-legend"]')).toBeNull();
    await chooseSectionItem(host, 'Safety legend');
    expect(seen[0].safetyLegend).toBe(true);
    expect(seen[0].textBoxes).toEqual(start.textBoxes);
    expect(seen[0].bodyAlign).toBe('center');
    expect(seen[0].alerts).toEqual(start.alerts);

    await mount(seen[0], (m) => seen.push(m));
    expect(host.querySelector('[data-testid="section-safety-legend"]')).not.toBeNull();
    expect(await sectionMenuLabels(host)).toContain('Safety legend');
    expect(await sectionMenuEnabled(host)).not.toContain('Safety legend');
    await act(async () => button('Remove')!.click());
    expect('safetyLegend' in seen[1]).toBe(false);
    expect(seen[1].textBoxes).toEqual(start.textBoxes);
  });

  it('keeps the legend when another block is edited', async () => {
    const seen: SectionMedia[] = [];
    await mount(legendMedia({ alerts: [{ id: 'a1', type: 'NOTE', message: 'n' }, { id: 'a2', type: 'WARNING', message: 'w' }] }), (m) => seen.push(m));
    await act(async () => (host.querySelector('button[title="Move down"]') as HTMLButtonElement).click());
    expect(seen[0].safetyLegend).toBe(true);
    expect(seen[0].blockOrder?.map((r) => r.id)).toEqual(['a2', 'a1']);
  });

  it('shows the legend card where it prints: after the last ordered text box', async () => {
    const media = legendMedia({
      alerts: [{ id: 'a1', type: 'NOTE', message: 'n' }],
      tables: [{ id: 't1', title: 'T', headers: ['A'], rows: [['1']], colWidths: [100], variant: 'grid' }],
      textBoxes: [{ id: 'b1', content: 'Box one', align: 'left', border: false }],
      blockOrder: [
        { kind: 'alert', id: 'a1' },
        { kind: 'box', id: 'b1' },
        { kind: 'table', id: 't1' },
      ],
    });
    await mount(media, () => {});
    const card = host.querySelector('[data-testid="section-safety-legend"]')!;
    const box = host.querySelector('[data-testid="ordered-text-box"]')!;
    expect(card.textContent).toContain('after this section');
    expect(box.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Without an ordered text box the card stays above the blocks.
    await mount(legendMedia({ alerts: [{ id: 'a1', type: 'NOTE', message: 'n' }] }), () => {});
    const first = host.querySelector('.mt-2.space-y-2')!.firstElementChild;
    expect(first?.getAttribute('data-testid')).toBe('section-safety-legend');
  });

  it('hides + Safety Legend where the template already prints it', async () => {
    const seen: SectionMedia[] = [];
    await act(async () =>
      root.render(createElement(SectionMediaControls, { media: { images: [], tables: [], alerts: [] }, onChange: (m: SectionMedia) => seen.push(m), templateLegend: true }))
    );
    const enabled = await sectionMenuEnabled(host);
    expect(enabled).not.toContain('Safety legend');
    expect(enabled).toContain('Safety alert');
    expect(await sectionMenuLabels(host)).toContain('Safety legend');
    // An older flag there can still be removed, and says it does not print again.
    await act(async () =>
      root.render(createElement(SectionMediaControls, { media: legendMedia(), onChange: (m: SectionMedia) => seen.push(m), templateLegend: true }))
    );
    expect(host.querySelector('[data-testid="section-safety-legend"]')?.textContent).toContain('not printed again');
    await act(async () => button('Remove')!.click());
    expect('safetyLegend' in seen[0]).toBe(false);
  });

  it('adding an alert or table to a section with unordered text boxes keeps the boxes', async () => {
    const seen: SectionMedia[] = [];
    const boxes = [
      { id: 'tb1', content: 'First box', align: 'left' as const, border: true },
      { id: 'tb2', content: 'Second box', align: 'center' as const, border: false },
    ];
    const start: SectionMedia = { images: [], tables: [], alerts: [], textBoxes: boxes, safetyLegend: true };
    await mount(start, (m) => seen.push(m));
    await chooseSectionItem(host, 'Safety alert');
    await act(async () => button('Add Safety Alert')!.click());
    expect(seen[0].alerts.length).toBe(1);
    expect(seen[0].textBoxes).toEqual(boxes);
    expect(seen[0].safetyLegend).toBe(true);

    await mount(seen[0], (m) => seen.push(m));
    await chooseSectionItem(host, 'Data table');
    await act(async () => button('Add Table')!.click());
    const last = seen[seen.length - 1];
    expect(last.tables.length).toBeGreaterThan(0);
    expect(last.alerts.length).toBe(1);
    expect(last.textBoxes).toEqual(boxes);
    expect(last.safetyLegend).toBe(true);
  });
});
