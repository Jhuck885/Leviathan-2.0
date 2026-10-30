// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import type { MediaMap, SectionMedia, SectionTextBox } from '@/lib/om-media';
import { SectionMediaControls } from '@/components/SectionMediaControls';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Opts = Parameters<typeof buildOmDocumentHtml>[0];
const ctx = {
  documentNumber: 'UNNUMBERED-aaaaaaaaaaaaaaaaaaaa', projectType: 'TRT', projectNumber: '', client: 'E2E 9999997', description: '',
  docType: 'OMM', docTypeName: 'O&M Manual', revision: '0', revisionLabel: 'REV0', wetTemplateId: 'blank', blankDocument: true,
} as Opts['ctx'];

const boxes = (tag: string): SectionTextBox[] => [
  { id: `${tag}on100`, content: `${tag} framed full`, align: 'left', border: true },
  { id: `${tag}off100`, content: `${tag} plain full`, align: 'left', border: false },
  { id: `${tag}on70`, content: `${tag} framed narrow`, align: 'left', border: true, widthPct: 70 },
  { id: `${tag}off70`, content: `${tag} plain narrow`, align: 'left', border: false, widthPct: 70 },
];
const media = (list: SectionTextBox[], ordered: boolean): SectionMedia => ({
  images: [], tables: [], alerts: [], textBoxes: list,
  ...(ordered ? { blockOrder: list.map((b) => ({ kind: 'box' as const, id: b.id })) } : {}),
});

function manual(): string {
  const tpl = getOmTemplate('TRT', { wetTemplateId: 'blank', blankDocument: true, documentNumber: ctx.documentNumber, docType: 'OMM' });
  const mediaMap: MediaMap = { c11: media(boxes('after'), false), c12: media(boxes('ordered'), true), p1: media(boxes('page'), false) };
  return buildOmDocumentHtml({
    ctx, cover: emptyCover(), revisionRows: defaultRevisionRows(ctx), fields: {}, fixed: tpl.fixed,
    customSections: {
      1: [
        { id: 'c11', sectionNum: '1.1', title: 'After', content: 'Body one', level: 2 },
        { id: 'c12', sectionNum: '1.2', title: 'Ordered', content: 'Body two', level: 2, insertAfter: '1.1' },
        { id: 'p1', title: 'Solo', content: 'Page body', page: true, insertAfter: '1.2' },
      ],
    } as Opts['customSections'],
    mediaMap, sectionOverrides: emptySectionOverrides(),
  });
}

const boxStyle = (html: string, text: string) => {
  const i = html.indexOf(text);
  expect(i, text).toBeGreaterThan(-1);
  const open = html.lastIndexOf('<div class="om-text-box', i);
  return html.slice(open, html.indexOf('>', open) + 1);
};

describe('text box print edges', () => {
  const html = manual();
  for (const tag of ['after', 'ordered', 'page']) {
    it(`${tag}: a Border-off box has no side padding, so its text sits on the body text edges`, () => {
      expect(boxStyle(html, `${tag} plain full`)).toContain('width:100%;margin:8px auto;padding:8px 0;');
      expect(boxStyle(html, `${tag} plain narrow`)).toContain('width:70%;margin:8px auto;padding:8px 0;');
    });
    it(`${tag}: a framed box keeps its frame on the column edges and its inner padding`, () => {
      expect(boxStyle(html, `${tag} framed full`)).toContain('width:100%;margin:8px auto;padding:8px 10px;box-sizing:border-box;border:1px solid #111;');
      expect(boxStyle(html, `${tag} framed narrow`)).toContain('width:70%;margin:8px auto;padding:8px 10px;');
    });
  }
});

describe('ordered text box on the canvas', () => {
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

  it('puts the move buttons above the box, not in a column beside it', async () => {
    // Mirror TextBoxEditor: MoveButtons arrive as `leading` and sit in the toolbar
    // row above the box body (Designer Must 2 — inline with Border/Remove), not in a
    // flex column beside the box. The mock must accept leading or the buttons vanish.
    await act(async () =>
      root.render(
        createElement(SectionMediaControls, {
          media: media(boxes('ordered'), true),
          onChange: () => {},
          renderTextBox: (box: SectionTextBox, leading?: ReactNode) =>
            createElement(
              'div',
              null,
              createElement('div', { 'data-toolbar': true }, leading),
              createElement('div', { 'data-box': box.id, className: 'min-w-0' }, box.content)
            ),
        })
      )
    );
    const rows = [...host.querySelectorAll('[data-testid="ordered-text-box"]')];
    expect(rows).toHaveLength(4);
    for (const row of rows) {
      // Stacked: the row is not a flex row, the buttons come first, and the box column holds no buttons.
      expect(row.className.split(/\s+/)).not.toContain('flex');
      const wrap = row.children[0] as HTMLElement;
      const [controls, body] = [...wrap.children];
      expect(controls.querySelector('button[title="Move up"]')).not.toBeNull();
      expect(body.querySelector('[data-box]') || (body as HTMLElement).getAttribute('data-box')).toBeTruthy();
      expect(body.querySelector('button[title="Move up"]')).toBeNull();
      expect(body.className.split(/\s+/)).not.toContain('flex-1');
    }
  });
});
