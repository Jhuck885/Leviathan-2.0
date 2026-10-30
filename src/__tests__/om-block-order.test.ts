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
import {
  ensureBlockOrder,
  getMedia,
  mediaMapForDraftSave,
  orderedTextBoxIds,
  sectionTextBoxes,
  type MediaMap,
  type SectionMedia,
} from '@/lib/om-media';
import { mergeMediaMaps } from '@/lib/om-draft-merge';
import { SectionMediaControls } from '@/components/SectionMediaControls';
import { CustomSectionsBlock } from '@/components/CustomSectionsBlock';
import { baselineCases } from './fixtures/xref-baseline-cases';
import { mediaBaselineCases } from './fixtures/media-baseline-cases';
import { chooseSectionItem } from './fixtures/section-menu';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const sha = (s: string) => createHash('sha256').update(asMainLinkText(asMainWetColors(s))).digest('hex');

// Taken from main 6fcab47, before text boxes could be placed in the block order.
const MAIN_HASHES: Record<string, string> = {
  // Alert label column is 96px (was 158px); with SAFETY_LABEL_COL_PX at 158 the earlier hashes return.
  // Revision page now prints its tables like any other table; stubbing that page on main and this branch gives identical hashes, so nothing else changed.
  psStock: '5066dddda2045cb0a6c3a1b7595ae97afbd2208c3e0b8081047ad28929bff2a4',
  psRich: '47b98782ecc6a2e912e7ae3fe01bc92d0635e5532acfaafcaa9d1f2cf766804e',
  trtStock: 'de738d5ca2fa10490846c82d79fc5a861dc224a09898dd180bfc134871f2e843',
  trtCustom11OverHidden11: '6e0bef9ffc3a065c6535764b968d4d8548e6f43b20a482fafb907d684ca222f1',
  // TOC omits empty fixed sections (shared inclusion with print).
  wsp: '4d40721789d70cd11eb789d7dd2da0a1ebc5e725043e4d88706f29a86e3199e8',
  richFormat: '41a31363308015d70c1e6ca949a98f940bfefaf80ec7ee3e728ac364d599aa26',
  richDisplay: '6c41775e671a0a57aff386dfb2be288bf90a8c038cdf30709d5268cf3f243416',
  // Border-off text boxes print with no side padding (text on the body text edges); nothing else differs.
  trtGoByMedia: '4217ff212cf8e9f61a455be8e86e73336e63ad7a14bba7dfc4daac91cb05577c',
  trtBlankMedia: '0d91563d9eac4c5c9920f1de3266bd3803eb1545b18e53cd2d4456a5a9dffe71', // same Border-off box padding change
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

function blankManual(mediaMap: MediaMap): string {
  const tpl = getOmTemplate('TRT', { wetTemplateId: 'blank', blankDocument: true, documentNumber: blankCtx.documentNumber, docType: 'OMM' });
  return buildOmDocumentHtml({
    ctx: blankCtx,
    cover: emptyCover(),
    revisionRows: defaultRevisionRows(blankCtx),
    fields: {},
    fixed: tpl.fixed,
    customSections: {
      1: [
        { id: 'c11', sectionNum: '1.1', title: 'Purpose', content: 'Lead text', level: 2 },
        { id: 'c12', sectionNum: '1.2', title: 'Next', content: 'Next text', level: 2, insertAfter: '1.1' },
      ],
    } as Opts['customSections'],
    mediaMap,
    sectionOverrides: emptySectionOverrides(),
  });
}

function interleaved(): SectionMedia {
  return {
    images: [],
    alerts: [{ id: 'a1', type: 'WARNING', message: 'First alert' }],
    tables: [{ id: 't1', title: 'PARTCELL', headers: ['A'], rows: [['PARTCELL']], colWidths: [100], variant: 'grid' }],
    textBoxes: [
      { id: 'b1', content: 'Text after the alert', align: 'left', border: false },
      { id: 'b2', content: 'Text after the table', align: 'left', border: false },
    ],
    blockOrder: [
      { kind: 'alert', id: 'a1' },
      { kind: 'box', id: 'b1' },
      { kind: 'table', id: 't1' },
      { kind: 'box', id: 'b2' },
    ],
  };
}

// The block rows of a SectionMediaControls canvas, in screen order.
function canvasBlocks(host: HTMLElement): string[] {
  const top = host.querySelector('[data-testid="ordered-text-box"]')!.parentElement!;
  return [...top.children].flatMap((c) => {
    if (c.getAttribute('data-testid') === 'ordered-text-box') return ['box:' + (c.textContent || '').replace(/^↑↓/, '').replace(/^Text box: /, '').trim()];
    const values = [...c.querySelectorAll('input,textarea')].map((i) => (i as HTMLInputElement).value);
    if (values.includes('PARTCELL')) return ['table:PARTCELL'];
    if (c.querySelector('textarea')) return ['alert:' + (c.querySelector('textarea') as HTMLTextAreaElement).value];
    return [];
  });
}

const at = (html: string, s: string) => {
  const i = html.indexOf(s);
  expect(i, s).toBeGreaterThan(-1);
  return i;
};

describe('manuals with no text box in their block order', () => {
  it('print byte-identical to main', () => {
    const cases = { ...baselineCases(), ...mediaBaselineCases() };
    expect(Object.keys(cases).sort()).toEqual(Object.keys(MAIN_HASHES).sort());
    Object.entries(cases).forEach(([name, html]) => expect(sha(html), name).toBe(MAIN_HASHES[name]));
  });

  it('keep text boxes out of the order and print them after the body text', () => {
    const m = { ...interleaved(), blockOrder: [{ kind: 'table' as const, id: 't1' }, { kind: 'alert' as const, id: 'a1' }] };
    expect(ensureBlockOrder(m).map((r) => r.kind)).toEqual(['table', 'alert']);
    expect(orderedTextBoxIds(m).size).toBe(0);
    const html = blankManual({ c11: m });
    expect(at(html, 'Text after the table')).toBeLessThan(at(html, 'PARTCELL'));
    expect(at(html, 'Text after the alert')).toBeLessThan(at(html, 'First alert'));
  });
});

describe('text boxes in the block order', () => {
  it('print text, alerts and tables in the stored order, once each', () => {
    const html = blankManual({ c11: interleaved() });
    const seq = ['Lead text', 'First alert', 'Text after the alert', 'PARTCELL', 'Text after the table', 'Next text'].map((s) => at(html, s));
    expect(seq).toEqual([...seq].sort((a, b) => a - b));
    expect(html.split('Text after the alert').length).toBe(2);
    expect(html.split('Text after the table').length).toBe(2);
    expect(html).toContain('om-text-box om-text-box-plain');
  });

  it('prints a section with only ordered text boxes', () => {
    const html = blankManual({
      c11: { images: [], tables: [], alerts: [], textBoxes: [{ id: 'b1', content: 'Only box', align: 'left', border: true }], blockOrder: [{ kind: 'box', id: 'b1' }] },
    });
    expect(at(html, 'Only box')).toBeGreaterThan(at(html, 'Lead text'));
  });

  it('adds new boxes at the end, drops refs to deleted boxes and skips unknown kinds', () => {
    const m = interleaved();
    m.textBoxes = [...m.textBoxes!.filter((b) => b.id !== 'b1'), { id: 'b3', content: 'New', align: 'left', border: true }];
    m.blockOrder = [...m.blockOrder!, { kind: 'bogus' as never, id: 'x' }];
    expect(ensureBlockOrder(m)).toEqual([
      { kind: 'alert', id: 'a1' },
      { kind: 'table', id: 't1' },
      { kind: 'box', id: 'b2' },
      { kind: 'box', id: 'b3' },
    ]);
    expect([...orderedTextBoxIds(m)].sort()).toEqual(['b2', 'b3']);
  });

  it('keeps the order through load, draft save and the local media merge', () => {
    const map: MediaMap = { c11: interleaved() };
    const order = interleaved().blockOrder;
    expect(getMedia(map, 'c11').blockOrder).toEqual(order);
    const saved = mediaMapForDraftSave(map);
    expect(saved.c11.blockOrder).toEqual(order);
    expect(mergeMediaMaps(saved, { c11: { ...saved.c11, blockOrder: [] } }).c11.blockOrder).toEqual(order);
    expect(mergeMediaMaps({}, saved).c11.blockOrder).toEqual(order);
  });
});

describe('editor canvas', () => {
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

  it('shows ordered text boxes among the blocks and moves them', async () => {
    const seen: SectionMedia[] = [];
    await act(async () =>
      root.render(
        createElement(SectionMediaControls, {
          media: interleaved(),
          onChange: (m: SectionMedia) => seen.push(m),
          renderTextBox: (box) => createElement('div', { 'data-box': box.id }, box.content),
        })
      )
    );
    expect(canvasBlocks(host)).toEqual(['alert:First alert', 'box:Text after the alert', 'table:PARTCELL', 'box:Text after the table']);
    // move "Text after the alert" up, above the alert
    const row = host.querySelector('[data-box="b1"]')!.closest('[data-testid="ordered-text-box"]')!;
    await act(async () => (row.querySelector('button[title="Move up"]') as HTMLButtonElement).click());
    expect(seen[0].blockOrder).toEqual([
      { kind: 'box', id: 'b1' },
      { kind: 'alert', id: 'a1' },
      { kind: 'table', id: 't1' },
      { kind: 'box', id: 'b2' },
    ]);
    expect(seen[0].textBoxes).toEqual(interleaved().textBoxes);
  });

  it('adding an alert keeps the text boxes and their order', async () => {
    const seen: SectionMedia[] = [];
    await act(async () => root.render(createElement(SectionMediaControls, { media: interleaved(), onChange: (m: SectionMedia) => seen.push(m) })));
    const btn = (name: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === name) as HTMLButtonElement;
    await chooseSectionItem(host, 'Safety alert');
    await act(async () => btn('Add Safety Alert').click());
    const last = seen[seen.length - 1];
    expect(last.textBoxes).toEqual(interleaved().textBoxes);
    expect(last.blockOrder!.slice(0, 4)).toEqual(interleaved().blockOrder);
    expect(last.blockOrder![4].kind).toBe('alert');
  });

  it('a custom section edits, adds and deletes ordered text boxes in place', async () => {
    let mediaMap: MediaMap = { c11: interleaved() };
    const render = async () =>
      act(async () =>
        root.render(
          createElement(CustomSectionsBlock as never, {
            major: 1,
            sections: [{ id: 'c11', sectionNum: '1.1', title: 'Purpose', content: 'Lead text', level: 2 }],
            mediaMap,
            projectType: 'TRT',
            onChange: () => {},
            onMediaChange: (key: string, m: SectionMedia) => {
              mediaMap = { ...mediaMap, [key]: m };
            },
            onAddSection: () => {},
            onDeleteSection: () => {},
            onRenameSection: () => {},
            fixed: [],
          })
        )
      );
    await render();
    const rows = () => [...host.querySelectorAll('[data-testid="ordered-text-box"]')];
    // the box editors sit in the block list, at their place, and not again under the body text
    expect(rows().map((r) => (r.textContent || '').includes('Text after the alert'))).toEqual([true, false]);
    expect(rows().map((r) => (r.textContent || '').includes('Text after the table'))).toEqual([false, true]);
    expect((host.textContent || '').split('Text after the alert').length).toBe(2);
    expect(canvasBlocks(host).map((b) => b.split(':')[0])).toEqual(['alert', 'box', 'table', 'box']);
    await chooseSectionItem(host, 'Text box');
    await render();
    expect(ensureBlockOrder(getMedia(mediaMap, 'c11')).map((r) => r.kind)).toEqual(['alert', 'box', 'table', 'box', 'box']);
    expect(rows().length).toBe(3);
    // delete the first box from its own editor
    const del = [...rows()[0].querySelectorAll('button')].find((b) => /remove|delete/i.test(b.textContent || '') || /remove|delete/i.test(b.title || ''));
    expect(del).toBeTruthy();
    await act(async () => del!.click());
    await render();
    expect(ensureBlockOrder(getMedia(mediaMap, 'c11')).map((r) => r.kind)).toEqual(['alert', 'table', 'box', 'box']);
    expect(sectionTextBoxes(getMedia(mediaMap, 'c11')).map((b) => b.id)[0]).toBe('b2');
  });
});
