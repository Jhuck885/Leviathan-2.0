// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createHash } from 'crypto';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { getMedia, mediaMapForDraftSave, type MediaMap, type SectionMedia } from '@/lib/om-media';
import { mergeMediaMaps } from '@/lib/om-draft-merge';
import { renderSafetyLegendHtml } from '@/lib/om-safety';
import { SectionMediaControls } from '@/components/SectionMediaControls';
import { baselineCases } from './fixtures/xref-baseline-cases';
import { mediaBaselineCases } from './fixtures/media-baseline-cases';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

// Taken from main 99c0c39, before the section legend option existed.
const MAIN_HASHES: Record<string, string> = {
  psStock: '6193ad7b02623a7445eaa6abf3bbe49d308d259064f8993954a3bad813cb7097',
  psRich: '6221e7b1c12bd565c474c85ddb31ddf5c3b36f7a011f1bcdccf566f4414fe6c4',
  trtStock: '42dbfe6e7e479ce6892ae416bbacba6cf98404ff6255e98da931b5b6c32272ff',
  trtCustom11OverHidden11: 'f8a24a2bd7a1f2f24476f2836de666f3cbb3303a4ca2540ceab2d5c9d4721a17',
  wsp: 'e2834b46a0ff0da2780bd4f1809521a4bc27571a03e1dbd53e4844786e3e18a0',
  richFormat: '41a31363308015d70c1e6ca949a98f940bfefaf80ec7ee3e728ac364d599aa26',
  richDisplay: '6c41775e671a0a57aff386dfb2be288bf90a8c038cdf30709d5268cf3f243416',
  trtGoByMedia: '6aa4b38fb9e865a087d79660faedc87a9601a6a50f94ccf498a554dfd2abf54f',
  trtBlankMedia: 'a4679f500fde911516ddac34cd6c0a4aafff5c7e70cb68ef8d1720a671264895',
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

describe('manuals without the section legend option', () => {
  it('print byte-identical to main', () => {
    const cases = { ...baselineCases(), ...mediaBaselineCases() };
    expect(Object.keys(cases).sort()).toEqual(Object.keys(MAIN_HASHES).sort());
    Object.entries(cases).forEach(([name, html]) => expect(sha(html), name).toBe(MAIN_HASHES[name]));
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
    await act(async () => button('+ Safety Legend')!.click());
    expect(seen[0].safetyLegend).toBe(true);
    expect(seen[0].textBoxes).toEqual(start.textBoxes);
    expect(seen[0].bodyAlign).toBe('center');
    expect(seen[0].alerts).toEqual(start.alerts);

    await mount(seen[0], (m) => seen.push(m));
    expect(host.querySelector('[data-testid="section-safety-legend"]')).not.toBeNull();
    expect(button('+ Safety Legend')).toBeUndefined();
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
});
