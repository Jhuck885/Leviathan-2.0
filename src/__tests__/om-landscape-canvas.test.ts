// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { emptyCover } from '@/lib/om-front-matter';
import { emptySectionOverrides, type SectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate, majorBodyFieldId } from '@/lib/om-template';
import { PRINT_PAGE, printPageContentWidth } from '@/lib/om-print-pages';
import { buildPrintCss, LANDSCAPE_PRINT_CSS } from '@/lib/om-pdf-export';
import { CustomSectionsBlock } from '@/components/CustomSectionsBlock';
import { OmBuilderCanvas } from '@/components/OmBuilderCanvas';
import { LANDSCAPE_CANVAS_EXTRA_PX, LandscapeCanvasContext, OM_CANVAS_MAX_PX } from '@/components/OmLandscapeBadge';
import type { CustomSection } from '@/components/OmSectionInsert';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const WIDE = '[data-om-landscape-canvas]';
const ctx = {
  documentNumber: 'MCI-TRT-9999997-OMM-REV0', projectType: 'TRT', projectNumber: '9999997', client: 'E2E 9999997', description: '',
  docType: 'OMM', docTypeName: 'O&M Manual', revision: '0', revisionLabel: 'REV0', wetTemplateId: 'plh-goby',
};
const tpl = getOmTemplate('TRT', { wetTemplateId: 'plh-goby', documentNumber: ctx.documentNumber, docType: 'OMM' } as never);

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
const mount = async (el: ReactElement) => {
  await act(async () => root.render(el));
  return host;
};
const sec = (id: string) => host.querySelector(`[id="om-sec-${id}"]`) as HTMLElement;

describe('landscape width comes from the print page boxes', () => {
  it('portrait 7.5in and landscape 10in of text width; the canvas adds the 2.5in difference', () => {
    expect(printPageContentWidth(PRINT_PAGE.portrait)).toBe(720);
    expect(printPageContentWidth(PRINT_PAGE.landscape)).toBe(960);
    expect(LANDSCAPE_CANVAS_EXTRA_PX).toBe(240);
    expect(OM_CANVAS_MAX_PX).toBe(960);
  });
  it('print CSS keeps the same @page rules, now read from those constants', () => {
    expect(buildPrintCss('#00468B')).toContain('\n  @page { size: letter; margin: 0.55in 0.5in 0.55in 0.5in; }\n  @page :first {');
    expect(LANDSCAPE_PRINT_CSS).toContain('\n  @page landscape { size: 11in 8.5in; margin: 0.55in 0.5in 0.55in 0.5in; }\n');
    expect(LANDSCAPE_PRINT_CSS).toContain('\n  #om-root { max-width: none !important; }\n');
  });
});

describe('custom section cards', () => {
  const sections: CustomSection[] = [
    { id: 'c511', sectionNum: '5.11', title: 'Inspection Checklist', content: '', level: 2 },
    { id: 'c512', sectionNum: '5.12', title: 'RO Maintenance Schedule', content: '', level: 2 },
    { id: 'c5121', sectionNum: '5.12.1', title: 'Sub', content: '', level: 3 },
    { id: 'c513', sectionNum: '5.13', title: 'RO Cleaning Log Sheet', content: '', level: 2 },
  ];
  const block = () =>
    createElement(CustomSectionsBlock, {
      major: 5, fixedNums: [], fixed: tpl.fixed, sections, onChange: () => {}, mediaMap: {}, onMediaChange: () => {},
      projectType: 'TRT', onAddSection: () => {}, landscapeIds: ['c512', 'c513'], onToggleLandscape: () => {},
      landscapeFrom: (n: string) => (n.startsWith('5.12.') ? '5.12' : null),
    } as never);

  it('a landscape section (own or from its parent) gets the wide canvas; a portrait one does not', async () => {
    await mount(block());
    for (const id of ['c512', 'c5121', 'c513']) {
      expect(sec(id).hasAttribute('data-om-landscape-canvas'), id).toBe(true);
      // jsdom does not parse calc(); the exact value is checked in Chrome on the real path.
      expect(sec(id).style.marginLeft, id).toMatch(/^calc\(-1 \* min\(120px.*100vw - 960px/);
      expect(sec(id).style.marginRight, id).toBe(sec(id).style.marginLeft);
    }
    expect(sec('c511').hasAttribute('data-om-landscape-canvas')).toBe(false);
    expect(sec('c511').getAttribute('style')).toBeNull();
    expect(sec('c511').className).toBe('bg-white border rounded-md mb-2.5 overflow-hidden border-blue-300');
  });

  it('inside a card already widened (a landscape major) the cards are not widened again', async () => {
    await mount(createElement(LandscapeCanvasContext.Provider, { value: true }, block()));
    expect(host.querySelectorAll(WIDE).length).toBe(0);
  });
});

describe('builder canvas', () => {
  const canvas = (sectionOverrides: SectionOverrides, more: Record<string, unknown> = {}) => {
    const noop = () => {};
    const props = {
      ctx, fields: tpl.emptyFieldMap(), setField: noop, customSections: {}, setCustomSections: noop,
      mediaMap: {}, onMediaChange: noop, cover: emptyCover(), setCover: noop, revisionRows: [], setRevisionRows: noop,
      sectionOverrides, setSectionOverrides: noop, setCtx: noop,
      handleDocumentNumberChange: noop, handleAddSection: noop, handleDeleteCustom: noop, handleMoveCustom: noop, canMove: () => false,
      extraMajors: [], openMajors: { 1: true, 2: true, 3: true }, openSubs: { '1.3': true }, setOpenMajors: noop, setOpenSubs: noop,
      toggleMajor: noop, toggleSub: noop, hideIds: noop, renameSection: noop, deleteSection: noop,
      showPreview: false, previewRef: { current: null }, buildPreviewHTML: () => '', generatePreview: noop, generatePdf: noop, saveDraft: noop,
      saveBusy: false, pdfBusy: false, draftStatus: '',
      ...more,
    };
    return createElement(OmBuilderCanvas as never, props as never);
  };
  const majorCard = (major: number) => sec(majorBodyFieldId(major)).closest('.border-mci-border') as HTMLElement;

  it('all portrait: nothing is widened and every major card clips as before', async () => {
    await mount(canvas(emptySectionOverrides()));
    expect(host.querySelectorAll(WIDE).length).toBe(0);
    for (const m of [1, 2, 3]) {
      expect(majorCard(m).className).toContain('overflow-hidden');
      expect(majorCard(m).getAttribute('style')).toBeNull();
    }
    expect(([...host.children].find((c) => c.id !== 'om-doc-strip') as HTMLElement).style.maxWidth).toBe('960px');
  });

  it('a landscape major: its whole card is wide, its sections inside are not widened again, the others stay', async () => {
    await mount(canvas({ ...emptySectionOverrides(), landscape: [majorBodyFieldId(1)] }));
    expect(majorCard(1).hasAttribute('data-om-landscape-canvas')).toBe(true);
    expect(majorCard(1).style.marginLeft).toContain('120px');
    expect(host.querySelectorAll(WIDE).length).toBe(1);
    expect(majorCard(2).hasAttribute('data-om-landscape-canvas')).toBe(false);
    expect(majorCard(2).className).toContain('overflow-hidden');
  });

  it('a landscape section in a portrait major: that section is framed and wide, its card does not clip it', async () => {
    await mount(canvas({ ...emptySectionOverrides(), landscape: ['s1_3'] }));
    expect(sec('s1_3').hasAttribute('data-om-landscape-canvas')).toBe(true);
    expect(sec('s1_3').className).toContain('border-blue-300');
    expect(majorCard(1).hasAttribute('data-om-landscape-canvas')).toBe(false);
    expect(majorCard(1).className).not.toContain('overflow-hidden');
    expect(majorCard(2).className).toContain('overflow-hidden');
    expect(sec('s1_1')?.hasAttribute('data-om-landscape-canvas') ?? false).toBe(false);
  });

  it('a fixed section landscape only because its parent is (2.1.1 under 2.1): framed and wide too', async () => {
    await mount(canvas({ ...emptySectionOverrides(), landscape: ['s2_1'] }, { openMajors: { 2: true }, openSubs: { '2.1': true, '2.2': true } }));
    for (const id of ['s2_1', 's2_1_1', 's2_1_10']) {
      expect(sec(id).hasAttribute('data-om-landscape-canvas'), id).toBe(true);
      expect(sec(id).className, id).toContain('border-blue-300');
      // The frame (1px border + 13px padding) sits outside the text: 14px more on each side than a custom card.
      // (jsdom reorders calc() unless it holds a var(); the exact width is checked in Chrome, om-landscape-canvas-chrome.test.ts.)
      expect(sec(id).style.marginLeft, id).toMatch(/^calc\(-1 \* min\(120px.*100vw - 960px.*\) - 14px\)$/);
    }
    expect(sec('s2_1_1').querySelector('button[aria-pressed="true"][data-om-inherited]')).not.toBeNull();
    expect(sec('s2_2').hasAttribute('data-om-landscape-canvas')).toBe(false);
  });

  it('full pages keep the portrait width inside a widened card (a landscape section or major), and are untouched elsewhere', async () => {
    const page = (id: string, at: Record<string, string>) => ({ id, sectionNum: '0', title: id, level: 1, content: '', page: true, ...at });
    const customSections = {
      0: [page('pAfter512', { insertAfter: '5.14' }), page('pBefore512', { insertBefore: '5.14' }), page('pIn2', { insertAfter: '2.1' }), page('pPortrait', { insertAfter: '5.15' })],
      5: [
        { id: 'c514', sectionNum: '5.14', title: 'Wide', content: '', level: 2 },
        { id: 'c515', sectionNum: '5.15', title: 'Portrait', content: '', level: 2 },
      ],
    };
    await mount(
      canvas(
        { ...emptySectionOverrides(), landscape: ['c514', majorBodyFieldId(2)] },
        { customSections, openMajors: { 2: true, 5: true }, openSubs: { '2.1': true, '5c': true } },
      ),
    );
    for (const id of ['pAfter512', 'pBefore512', 'pIn2']) {
      const wrap = sec(id).parentElement as HTMLElement;
      expect(wrap.hasAttribute('data-om-portrait-in-wide'), id).toBe(true);
      // The widened card's own side margin, given back: the page is as wide as in a portrait card.
      expect(wrap.style.marginLeft, id).toMatch(/^min\(120px.*100vw - 960px/);
      expect(wrap.style.marginRight, id).toBe(wrap.style.marginLeft);
      expect(wrap.closest(WIDE), id).not.toBeNull();
    }
    expect(sec('pPortrait').parentElement?.hasAttribute('data-om-portrait-in-wide')).toBe(false);
    expect(host.querySelectorAll('[data-om-portrait-in-wide]').length).toBe(3);
  });

  it('all portrait: full pages render with no wrapper, as before', async () => {
    const customSections = { 0: [{ id: 'pOnly', sectionNum: '0', title: 'p', level: 1, content: '', page: true, insertAfter: '2.1' }] };
    await mount(canvas(emptySectionOverrides(), { customSections, openMajors: { 2: true }, openSubs: { '2.1': true } }));
    expect(sec('pOnly')).not.toBeNull();
    expect(host.querySelectorAll('[data-om-portrait-in-wide]').length).toBe(0);
  });
});
