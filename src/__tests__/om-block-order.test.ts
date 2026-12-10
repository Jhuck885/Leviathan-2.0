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
  appendOrderedTextBox,
  ensureBlockOrder,
  getMedia,
  joinAfterImagesForOrder,
  mediaMapForDraftSave,
  moveMediaBlock,
  orderedImageIds,
  orderedTextBoxIds,
  sectionTextBoxes,
  type MediaMap,
  type SectionMedia,
} from '@/lib/om-media';
import { applyDraftToState, type LoadedDraft, type OmBuilderContext } from '@/lib/om-builder-model';
import { persistableDraftFingerprint, persistableDraftsEqual } from '@/lib/om-persist-baseline';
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
  // Re-baselined for the white three-column legend and original icons, then for the original legend order (WARNING, CAUTION, NOTE, DANGER), label NOTE and wording.
  // Re-baselined 2026-12-04 for DANGER at the top of the legend (DANGER, WARNING, CAUTION, NOTE) and VERT's new default definitions; with the old order and wording the earlier hashes return.
  // Alert label column is 96px (was 158px); with SAFETY_LABEL_COL_PX at 158 the earlier hashes return.
  // Revision page now prints its tables like any other table; stubbing that page on main and this branch gives identical hashes, so nothing else changed.
  psStock: 'c663742de4804d650ff3303d818737337c0708511aa2d6788b9c107bf2cc0466',
  // Custom Six repeats a stock text and does not print, so it takes no number: Custom Six One prints 3.5.1, not 3.6.1.
  psRich: '54499170d0b94289327bf446be29c0ebc8c524fb1b44c631720f361de7eacbbf',
  trtStock: 'eac29ffb266a830d4a0a2bceecf2f567de682813229c668bf68777adc52a73a6',
  trtCustom11OverHidden11: '6d3577131e1823bc0c2ed60958a079499b4b3769970d51deed5ce29df9822f31',
  wsp: 'aed8bd2d06de5fb599b0970011b88aaad34bf0eea9f0fb91715933328c2bc04b', // empty majors print (WSP densify; phantom 7 still skipped when empty),
  richFormat: '41a31363308015d70c1e6ca949a98f940bfefaf80ec7ee3e728ac364d599aa26',
  richDisplay: '6c41775e671a0a57aff386dfb2be288bf90a8c038cdf30709d5268cf3f243416',
  // Border-off text boxes print with no side padding (text on the body text edges); nothing else differs.
  // After-body figures listed in blockOrder now print in that slot (was: always figure-after, ignore image refs).
  trtGoByMedia: 'c29ba4904f996364c7a26cf5f7134c9f25e1a9b764a114e4ea92fecbee008044',
  trtBlankMedia: 'aeee3ccd3d0e4c86a203884d51b14e8de0555cd9e8a453047dc02f4ff1aef3de',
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
          renderTextBox: (box, leading) => createElement('div', { 'data-box': box.id }, leading, box.content),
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


  it('shows ordered after-figures among the blocks and moves them', async () => {
    const seen: SectionMedia[] = [];
    const media: SectionMedia = {
      images: [
        { id: 'im1', dataUrl: 'data:image/png;base64,xx', caption: 'Fig A', placement: 'after', widthPercent: 40 },
      ],
      tables: [{ id: 't1', title: 'PARTCELL', headers: ['A'], rows: [['PARTCELL']], colWidths: [100], variant: 'grid' }],
      alerts: [],
      blockOrder: [
        { kind: 'image', id: 'im1' },
        { kind: 'table', id: 't1' },
      ],
    };
    await act(async () =>
      root.render(
        createElement(SectionMediaControls, {
          media,
          onChange: (m: SectionMedia) => seen.push(m),
        })
      )
    );
    const fig = host.querySelector('[data-testid="ordered-figure"]')!;
    expect(fig).toBeTruthy();
    const down = fig.querySelector('button[title="Move down"]') as HTMLButtonElement;
    expect(down).toBeTruthy();
    expect(down.disabled).toBe(false);
    await act(async () => down.click());
    expect(seen[0].imagesJoined).toBe(true);
    expect(seen[0].blockOrder).toEqual([
      { kind: 'table', id: 't1' },
      { kind: 'image', id: 'im1' },
    ]);
    expect(seen[0].images).toEqual(media.images);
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


describe('appendOrderedTextBox and image order', () => {
  it('puts a new text box in blockOrder and seeds existing boxes on first join', () => {
    const base: SectionMedia = {
      images: [],
      alerts: [{ id: 'a1', type: 'WARNING', message: 'W' }],
      tables: [],
      textBoxes: [{ id: 'old', content: 'Old', align: 'left', border: true }],
    };
    const next = appendOrderedTextBox(base, { id: 'new', content: '', align: 'left', border: true });
    expect(next.blockOrder).toEqual([
      { kind: 'alert', id: 'a1' },
      { kind: 'box', id: 'old' },
      { kind: 'box', id: 'new' },
    ]);
    expect(sectionTextBoxes(next).map((b) => b.id)).toEqual(['old', 'new']);
    // Second add only appends the new id.
    const again = appendOrderedTextBox(next, { id: 'third', content: '', align: 'left', border: false });
    expect(again.blockOrder!.filter((r) => r.kind === 'box').map((r) => r.id)).toEqual(['old', 'new', 'third']);
  });

  it('prints after-body figures from blockOrder and keeps before-body figures above the text', () => {
    const m: SectionMedia = {
      images: [
        { id: 'im1', dataUrl: 'data:image/png;base64,aa', caption: 'Before figure', placement: 'before', widthPercent: 50 },
        { id: 'im2', dataUrl: 'data:image/png;base64,aa', caption: 'After figure', placement: 'after', widthPercent: 40 },
      ],
      alerts: [{ id: 'a1', type: 'WARNING', message: 'Warn mid' }],
      tables: [{ id: 't1', title: 'Grid', headers: ['A'], rows: [['1']], colWidths: [100], variant: 'grid' }],
      imagesJoined: true,
      blockOrder: [
        { kind: 'alert', id: 'a1' },
        { kind: 'image', id: 'im2' },
        { kind: 'table', id: 't1' },
        { kind: 'image', id: 'im1' },
      ],
    };
    expect([...orderedImageIds(m)]).toEqual(['im2']);
    expect(ensureBlockOrder(m).map((r) => `${r.kind}:${r.id}`)).toEqual(['alert:a1', 'image:im2', 'table:t1']);
    const html = blankManual({ c11: m });
    expect(at(html, 'Before figure')).toBeLessThan(at(html, 'Lead text'));
    expect(at(html, 'Lead text')).toBeLessThan(at(html, 'Warn mid'));
    expect(at(html, 'Warn mid')).toBeLessThan(at(html, 'After figure'));
    expect(at(html, 'After figure')).toBeLessThan(at(html, 'Grid'));
    // Caption also appears in the img alt, so each figure string occurs twice per render.
    expect(html.split('After figure').length).toBe(3);
    expect(html.split('Before figure').length).toBe(3);
  });
});

describe('open without moves writes nothing', () => {
  it('leaves media unchanged, saves no synthesized blockOrder, and prints identically', () => {
    const media: SectionMedia = {
      images: [
        { id: 'im1', dataUrl: 'data:image/png;base64,aa', caption: 'Cap', placement: 'after', widthPercent: 40 },
      ],
      alerts: [{ id: 'a1', type: 'NOTE', message: 'Note' }],
      tables: [{ id: 't1', title: 'UniqueTableTitleZ', headers: ['A'], rows: [['1']], colWidths: [100], variant: 'grid' }],
      textBoxes: [{ id: 'b1', content: 'UniqueBoxContentZ', align: 'left', border: true }],
    };
    const snapshot = JSON.stringify(media);
    const inMemory = ensureBlockOrder(media);
    expect(inMemory.map((r) => r.kind)).toEqual(['alert', 'table']);
    expect(joinAfterImagesForOrder(media).map((r) => r.kind)).toEqual(['image', 'alert', 'table']);
    expect(JSON.stringify(media)).toBe(snapshot);
    expect(orderedImageIds(media).size).toBe(0);
    expect(orderedTextBoxIds(media).size).toBe(0);
    const saved = mediaMapForDraftSave({ c11: media });
    expect(saved.c11.blockOrder).toBeUndefined();
    const htmlOpen = blankManual({ c11: media });
    const htmlAgain = blankManual({ c11: JSON.parse(snapshot) as SectionMedia });
    expect(htmlOpen).toBe(htmlAgain);
    // Unordered after-figure, then alerts, then tables (figure-after slot + media list).
    expect(at(htmlOpen, 'Cap')).toBeLessThan(at(htmlOpen, 'Note'));
    expect(at(htmlOpen, 'Note')).toBeLessThan(at(htmlOpen, 'UniqueTableTitleZ'));
    expect(at(htmlOpen, 'Lead text')).toBeLessThan(at(htmlOpen, 'UniqueBoxContentZ'));
  });
});


describe('first emit and first figure move keep print order', () => {
  it('does not append after-figures onto an existing non-image blockOrder', () => {
    const media: SectionMedia = {
      images: [
        { id: 'im1', dataUrl: 'data:image/png;base64,aa', caption: 'Cap', placement: 'after', widthPercent: 40 },
      ],
      alerts: [{ id: 'a1', type: 'NOTE', message: 'Note' }],
      tables: [{ id: 't1', title: 'Tbl', headers: ['A'], rows: [['1']], colWidths: [100], variant: 'grid' }],
      blockOrder: [
        { kind: 'alert', id: 'a1' },
        { kind: 'table', id: 't1' },
      ],
    };
    expect(ensureBlockOrder(media).map((r) => `${r.kind}:${r.id}`)).toEqual(['alert:a1', 'table:t1']);
    expect(orderedImageIds(media).size).toBe(0);
    // Simulated withSyncedOrder on an unrelated edit: no image refs added.
    const syncedOrder = ensureBlockOrder(media).filter((r) => r.kind !== 'image');
    expect(syncedOrder.map((r) => r.kind)).toEqual(['alert', 'table']);
    const html = blankManual({ c11: { ...media, blockOrder: syncedOrder } });
    expect(at(html, 'Cap')).toBeLessThan(at(html, 'Note'));
    expect(at(html, 'Note')).toBeLessThan(at(html, 'Tbl'));
  });

  it('first figure move joins at print-native order then swaps only that block', () => {
    const media: SectionMedia = {
      images: [
        { id: 'im1', dataUrl: 'data:image/png;base64,aa', caption: 'Cap', placement: 'after', widthPercent: 40 },
      ],
      alerts: [{ id: 'a1', type: 'NOTE', message: 'Note' }],
      tables: [{ id: 't1', title: 'Tbl', headers: ['A'], rows: [['1']], colWidths: [100], variant: 'grid' }],
      blockOrder: [
        { kind: 'alert', id: 'a1' },
        { kind: 'table', id: 't1' },
      ],
    };
    const joined = joinAfterImagesForOrder(media);
    expect(joined.map((r) => `${r.kind}:${r.id}`)).toEqual(['image:im1', 'alert:a1', 'table:t1']);
    const moved = moveMediaBlock(joined, 0, 1);
    expect(moved.map((r) => `${r.kind}:${r.id}`)).toEqual(['alert:a1', 'image:im1', 'table:t1']);
    // Only the figure moved past the alert; table stayed after both.
    // imagesJoined is what moveBlock persists so print honors the new order.
    const html = blankManual({ c11: { ...media, imagesJoined: true, blockOrder: moved } });
    expect(at(html, 'Note')).toBeLessThan(at(html, 'Cap'));
    expect(at(html, 'Cap')).toBeLessThan(at(html, 'Tbl'));
  });

  it('legacy RO image refs in blockOrder stay on figure-after (Fig before Table) until a move', async () => {
    // Main's wet-ro-template stores [table, image] on Cap sections; main ignored
    // kind:image for print. Head must match until the user moves.
    const { loadRoTemplate } = await import('@/lib/om-ro-template');
    const { PRINT_CASES, printBook } = await import('./fixtures/builder-print-cases');
    const { atRevisionDate } = await import('./fixtures/revision-date');
    const book = await printBook(PRINT_CASES['trt-ro-preset']);
    // Prove the shipping fixture still has the legacy image refs.
    const snap = await loadRoTemplate();
    const withImg = Object.values(snap.mediaMap || {}).map((m) => m as SectionMedia).filter(
      (m) => Array.isArray(m.blockOrder) && m.blockOrder!.some((r) => r && r.kind === 'image')
    );
    expect(withImg.length).toBeGreaterThanOrEqual(3);
    for (const m of withImg) {
      expect(m.imagesJoined).not.toBe(true);
      expect(orderedImageIds(m).size).toBe(0);
    }
    const html = atRevisionDate(() => buildOmDocumentHtml(book));
    const fig2 = html.indexOf('Figure – 2');
    const table21 = html.indexOf('Table 2-1');
    expect(fig2).toBeGreaterThan(0);
    expect(table21).toBeGreaterThan(0);
    expect(fig2).toBeLessThan(table21);
  });
});

describe('applyDraftToState open does not dirty or write media order', () => {
  it('opening a book with after-figures leaves save fingerprint identical to the open baseline', () => {
    const ctx = {
      documentNumber: 'MCI-TRT-9999997-OMM-REV0',
      projectType: 'TRT',
      docType: 'OMM',
      wetTemplateId: 'blank',
      blankDocument: true,
      client: 'E2E',
      description: 'open-clean',
    } as OmBuilderContext;
    const sectionMedia: SectionMedia = {
      images: [
        { id: 'im1', dataUrl: 'data:image/png;base64,aa', caption: 'Cap', placement: 'after', widthPercent: 40 },
      ],
      alerts: [{ id: 'a1', type: 'NOTE', message: 'Note' }],
      tables: [{ id: 't1', title: 'Tbl', headers: ['A'], rows: [['1']], colWidths: [100], variant: 'grid' }],
      blockOrder: [
        { kind: 'alert', id: 'a1' },
        { kind: 'table', id: 't1' },
      ],
    };
    let mediaMap: MediaMap = {};
    const slice = applyDraftToState(
      ctx,
      {
        fields: { s1: 'x' },
        customSections: {},
        mediaMap: { c11: sectionMedia },
        cover: emptyCover(),
        revisionRows: defaultRevisionRows(ctx as never),
        ctx,
      } as unknown as LoadedDraft,
      {
        setFields: () => {},
        setMediaMap: (v) => {
          mediaMap = v;
        },
        setCustomSections: () => {},
        setCover: () => {},
        setRevisionRows: () => {},
        setCtx: () => {},
        setSectionOverrides: () => {},
      }
    );
    // Open baseline equals current persistable state → AutoSave would not POST.
    expect(persistableDraftsEqual(slice, { ...slice, mediaMap })).toBe(true);
    expect(persistableDraftFingerprint(slice)).toBe(
      persistableDraftFingerprint({ ...slice, mediaMap: slice.mediaMap })
    );
    const saved = mediaMapForDraftSave(slice.mediaMap || {});
    const opened = getMedia(mediaMap, 'c11');
    // Stored non-image order preserved; no synthesized image refs; print stays figure-after.
    if (opened.blockOrder) {
      expect(opened.blockOrder.some((r) => r.kind === 'image')).toBe(false);
    }
    expect(orderedImageIds(opened).size).toBe(0);
    expect(saved.c11?.blockOrder?.some((r) => r.kind === 'image') ?? false).toBe(false);
  });
});
