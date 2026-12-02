// @vitest-environment jsdom
// A figure added to a section after a block move (imagesJoined, no image ref in
// blockOrder) printed but did not show in the editor. The editor now lists it
// where it prints; print output is unchanged.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createHash } from 'crypto';

const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

vi.mock('@/lib/om-media', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/om-media')>()),
  compressImageToDataUrl: async () => PNG,
}));

import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { editorBlockOrder, ensureBlockOrder, orderedImageIds, type MediaMap, type SectionMedia } from '@/lib/om-media';
import { SectionMediaControls } from '@/components/SectionMediaControls';
import { atRevisionDate } from './fixtures/revision-date';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Opts = Parameters<typeof buildOmDocumentHtml>[0];
const ctx = {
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

function manual(mediaMap: MediaMap): string {
  const tpl = getOmTemplate('TRT', { wetTemplateId: 'blank', blankDocument: true, documentNumber: ctx.documentNumber, docType: 'OMM' });
  return atRevisionDate(() =>
    buildOmDocumentHtml({
      ctx,
      cover: emptyCover(),
      revisionRows: defaultRevisionRows(ctx),
      fields: {},
      fixed: tpl.fixed,
      customSections: {
        1: [
          { id: 'c11', sectionNum: '1.1', title: 'Overview', content: 'Lead text', level: 2 },
          { id: 'c12', sectionNum: '1.2', title: 'Cleaning', content: '', level: 2, insertAfter: '1.1' },
        ],
      } as Opts['customSections'],
      mediaMap,
      sectionOverrides: emptySectionOverrides(),
    })
  );
}
const sha = (s: string) => createHash('sha256').update(s).digest('hex');

const fig = (id: string) => ({ id, caption: 'Untitled', dataUrl: PNG, widthPercent: 50 });
const note = { id: 'a1', type: 'NOTE' as const, message: 'Operator must monitor the tank level' };
const warn = { id: 'a2', type: 'WARNING' as const, message: 'Failure to observe this cleaning schedule' };
const box = { id: 'b1', content: 'In normal operation the membranes foul', align: 'left' as const, border: false };

// 8.2 shape: one alert ordered, figure added after the join.
const lateFigure = (): SectionMedia => ({
  images: [fig('im1')], tables: [], alerts: [note], pdfs: [], hmiPlates: [],
  blockOrder: [{ kind: 'alert', id: 'a1' }], imagesJoined: true,
});
// 8.1 shape: alert, box, alert ordered, figure added after the join.
const lateFigureWithBox = (): SectionMedia => ({
  images: [fig('im2')], tables: [], alerts: [note, warn], pdfs: [], hmiPlates: [], textBoxes: [box],
  blockOrder: [{ kind: 'alert', id: 'a2' }, { kind: 'box', id: 'b1' }, { kind: 'alert', id: 'a1' }], imagesJoined: true,
});
// Normal: never joined, figure on the figure-after slot.
const unjoined = (): SectionMedia => ({
  images: [fig('im3')], tables: [], alerts: [note], pdfs: [], hmiPlates: [], blockOrder: [{ kind: 'alert', id: 'a1' }],
});
// Normal: figure moved below the alert (joined with its ref).
const joined = (): SectionMedia => ({
  images: [fig('im4')], tables: [], alerts: [note], pdfs: [], hmiPlates: [],
  blockOrder: [{ kind: 'alert', id: 'a1' }, { kind: 'image', id: 'im4' }], imagesJoined: true,
});

// sha256 of the print HTML built on main a745626 (before this fix), same fixtures.
const MAIN_PRINT: Record<string, string> = {
  // Re-baselined for the white three-column legend and original icons, then for the original legend order, label NOTE and wording.
  lateFigure: 'afd4e030f6f18a9f8452250a57ecaaf9b33e2caf8e378c2808a6fb15e3d525fb',
  lateFigureWithBox: 'bc6e1ed38258419fd34d9a7b0fb483ccebecd3e72398eab6df7ecef27e00b4ea',
  unjoined: 'afd4e030f6f18a9f8452250a57ecaaf9b33e2caf8e378c2808a6fb15e3d525fb',
  joined: '75ffa12867dc065154696e4dc9809158284214af26bb8d19c988a0d05a82a374',
  both: 'cc1f64ccb3aa277b1ab6156e0f131e82455740edb95d6c980fd29da324e6b026',
};
const PRINT_CASES: Record<string, MediaMap> = {
  lateFigure: { c12: lateFigure() },
  lateFigureWithBox: { c11: lateFigureWithBox() },
  unjoined: { c12: unjoined() },
  joined: { c12: joined() },
  both: { c11: lateFigureWithBox(), c12: lateFigure() },
};

describe('late-added figure in a joined section', () => {
  it('print HTML is byte-identical to main', () => {
    const got = Object.fromEntries(Object.entries(PRINT_CASES).map(([k, m]) => [k, sha(manual(m))]));
    expect(got).toEqual(MAIN_PRINT);
  });

  it('prints the figure right after the body text, before the alert', () => {
    const html = manual({ c12: lateFigure() });
    expect(orderedImageIds(lateFigure()).size).toBe(0);
    expect(html.indexOf('Figure')).toBeGreaterThan(-1);
    expect(html.indexOf(PNG)).toBeLessThan(html.indexOf(note.message));
  });

  it('editor order lists the figure in its print slot', () => {
    expect(editorBlockOrder(lateFigure())).toEqual([{ kind: 'image', id: 'im1' }, { kind: 'alert', id: 'a1' }]);
    expect(editorBlockOrder(lateFigureWithBox())).toEqual([
      { kind: 'image', id: 'im2' }, { kind: 'alert', id: 'a2' }, { kind: 'box', id: 'b1' }, { kind: 'alert', id: 'a1' },
    ]);
    // Unchanged where print already uses blockOrder or the section never joined.
    expect(editorBlockOrder(joined())).toEqual(ensureBlockOrder(joined()));
    expect(editorBlockOrder(unjoined())).toEqual([{ kind: 'image', id: 'im3' }, { kind: 'alert', id: 'a1' }]);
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

  async function show(media: SectionMedia, onChange: (m: SectionMedia) => void) {
    await act(async () =>
      root.render(
        createElement(SectionMediaControls, {
          media,
          onChange,
          renderTextBox: (b, leading) => createElement('div', { 'data-box': b.id }, leading, b.content),
        })
      )
    );
  }
  const figures = () => host.querySelectorAll('[data-testid="ordered-figure"]').length;

  it('on load, shows a stored figure that has no ref in blockOrder', async () => {
    await show(lateFigure(), () => {});
    expect(figures()).toBe(1);
    await show(lateFigureWithBox(), () => {});
    expect(figures()).toBe(1);
  });

  it('move a block, then insert a figure: the figure shows and print does not move', async () => {
    let media: SectionMedia = {
      images: [], tables: [], alerts: [note, warn], pdfs: [], hmiPlates: [], textBoxes: [box],
      blockOrder: [{ kind: 'alert', id: 'a1' }, { kind: 'box', id: 'b1' }, { kind: 'alert', id: 'a2' }],
    };
    const onChange = (m: SectionMedia) => { media = m; };
    await show(media, onChange);
    const row = host.querySelector('[data-box="b1"]')!.closest('[data-testid="ordered-text-box"]')!;
    await act(async () => (row.querySelector('button[title="Move up"]') as HTMLButtonElement).click());
    expect(media.imagesJoined).toBe(true);
    await show(media, onChange);

    const input = host.querySelector('input[type="file"][accept="image/*"]') as HTMLInputElement;
    const file = new File(['x'], 'diagram.png', { type: 'image/png' });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(media.images).toHaveLength(1);
    // Saved shape is the same as before the fix: no image ref, so print keeps the figure-after slot.
    expect(media.blockOrder!.some((r) => r.kind === 'image')).toBe(false);
    expect(orderedImageIds(media).size).toBe(0);

    await show(media, onChange);
    expect(figures()).toBe(1);
    const order = [...host.querySelectorAll('[data-testid="ordered-figure"], [data-box]')].map((el) =>
      el.getAttribute('data-box') ? 'box' : 'image'
    );
    expect(order).toEqual(['image', 'box']);
  });
});
