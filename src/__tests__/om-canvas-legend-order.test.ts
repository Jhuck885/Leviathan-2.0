// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import type { MediaMap, SectionMedia } from '@/lib/om-media';
import { OmBuilderCanvas } from '@/components/OmBuilderCanvas';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Opts = Parameters<typeof buildOmDocumentHtml>[0];
type Case = {
  ctx: Opts['ctx'];
  fields: Record<string, string>;
  customSections?: Opts['customSections'];
  mediaMap?: MediaMap;
  sectionOverrides?: Opts['sectionOverrides'];
  openSubs: Record<string, boolean>;
  // Where print puts the legend (data-sec numbers) and where the canvas must (section ids, same order).
  print: { after: string; before: string };
  canvas: { in: string; before: string };
  // The text of the section the legend sits in, and whether print puts the legend before or after it.
  text: string;
  legendFirst: boolean;
};

const L: SectionMedia = { images: [], tables: [], alerts: [], safetyLegend: true };
const base = {
  documentNumber: 'MCI-TRT-9999997-OMM-REV0', projectType: 'TRT', projectNumber: '9999997', client: 'E2E 9999997', description: '',
  docType: 'OMM', docTypeName: 'O&M Manual', revision: '0', revisionLabel: 'REV0',
};
const custom = (id: string, sectionNum: string, title: string, level: number) => ({ id, sectionNum, title, content: `${title} body`, level });

const CASES: Record<string, Case> = {
  // TRT go-by: the template legend under the 1.3 heading, before the 1.3 text (OmBuilderCanvas passes it to the 1.3 field).
  trt: {
    ctx: { ...base, wetTemplateId: 'plh-goby' } as Opts['ctx'],
    fields: { s1_3: 'Safety body', s1_3_1: 'Sub body' },
    openSubs: { '1.3': true },
    print: { after: '1.3', before: '1.3.1' },
    canvas: { in: 's1_3', before: 's1_3_1' },
    text: 'Safety body',
    legendFirst: true,
  },
  // WET master shape: a blank document of custom sections, legend flag on the custom 1.3 (between 1.3 and 1.3.1).
  wetMaster: {
    ctx: { ...base, documentNumber: 'UNNUMBERED-9999997', wetTemplateId: 'blank', blankDocument: true } as Opts['ctx'],
    fields: {},
    customSections: {
      1: [
        custom('w11', '1.1', 'Purpose', 2),
        custom('w12', '1.2', 'Disclaimer and Limitations', 2),
        custom('w13', '1.3', 'Safety Information', 2),
        custom('w131', '1.3.1', 'Safety Instructions', 3),
        custom('w132', '1.3.2', 'Required Safety Apparel', 3),
      ],
    } as Opts['customSections'],
    mediaMap: { w13: L },
    sectionOverrides: { ...emptySectionOverrides(), numbers: { s1: '1' } } as Opts['sectionOverrides'],
    openSubs: {},
    print: { after: '1.3', before: '1.3.1' },
    canvas: { in: 'w13', before: 'w131' },
    text: 'Safety Information body',
    legendFirst: false,
  },
  // WSP: no template 1.3; the legend flag on 1.2 prints after the 1.2 text.
  wsp: {
    ctx: { ...base, documentNumber: 'MCI-TRT-9999997-WSP-REV0', docType: 'WSP', docTypeName: 'Water System Proposal' } as Opts['ctx'],
    fields: { s1_02: 'WSP section text' },
    mediaMap: { s1_02: { ...L, alerts: [{ id: 'al1', type: 'CAUTION', message: 'Inline caution' }] } },
    openSubs: { '1': true },
    print: { after: '1.2', before: '1.3' },
    canvas: { in: 's1_02', before: 's1_03' },
    text: 'WSP section text',
    legendFirst: false,
  },
};

const tplOf = (c: Case) =>
  getOmTemplate(c.ctx.projectType, { wetTemplateId: c.ctx.wetTemplateId, documentNumber: c.ctx.documentNumber, docType: c.ctx.docType, blankDocument: (c.ctx as { blankDocument?: boolean }).blankDocument });

function printBody(c: Case): string {
  const tpl = tplOf(c);
  const html = buildOmDocumentHtml({
    ctx: c.ctx, cover: emptyCover(), revisionRows: defaultRevisionRows(c.ctx), fields: { ...tpl.emptyFieldMap(), ...c.fields }, fixed: tpl.fixed,
    customSections: c.customSections || {}, mediaMap: c.mediaMap || {}, sectionOverrides: c.sectionOverrides || emptySectionOverrides(),
  });
  return html.slice(html.indexOf('om-major-section'));
}

const follows = (a: Node, b: Node) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe('the safety legend lands on the canvas where it prints', () => {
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

  async function mountCanvas(c: Case) {
    const noop = () => {};
    const tpl = tplOf(c);
    const props = {
      ctx: c.ctx, fields: { ...tpl.emptyFieldMap(), ...c.fields }, setField: noop, customSections: c.customSections || {}, setCustomSections: noop,
      mediaMap: c.mediaMap || {}, onMediaChange: noop, cover: emptyCover(), setCover: noop, revisionRows: [], setRevisionRows: noop,
      sectionOverrides: c.sectionOverrides || emptySectionOverrides(), setSectionOverrides: noop, setCtx: noop,
      handleDocumentNumberChange: noop, handleAddSection: noop, handleDeleteCustom: noop, handleMoveCustom: noop, canMove: () => false,
      extraMajors: [], openMajors: { 1: true }, openSubs: c.openSubs, setOpenMajors: noop, setOpenSubs: noop,
      toggleMajor: noop, toggleSub: noop, hideIds: noop, renameSection: noop, deleteSection: noop,
      showPreview: false, previewRef: { current: null }, buildPreviewHTML: () => '', generatePreview: noop, generatePdf: noop, saveDraft: noop,
      saveBusy: false, pdfBusy: false, draftStatus: '',
    };
    await act(async () => root.render(createElement(OmBuilderCanvas as never, props as never)));
  }

  it.each(Object.keys(CASES))('%s: same place and order as print, with the legend editor beside it', async (name) => {
    const c = CASES[name];
    // Print: one legend, between the two headings, before or after the section text.
    const body = printBody(c);
    expect((body.match(/class="om-safety-legend"/g) || []).length).toBe(1);
    const legendAt = body.indexOf('class="om-safety-legend"');
    expect(body.indexOf(`data-sec="${c.print.after}"`)).toBeGreaterThan(-1);
    expect(body.indexOf(`data-sec="${c.print.after}"`)).toBeLessThan(legendAt);
    expect(body.indexOf(`data-sec="${c.print.before}"`)).toBeGreaterThan(legendAt);
    expect(body.indexOf(c.text) > legendAt).toBe(c.legendFirst);

    // Canvas: one legend as it prints, inside the same section, before the next one, on the same side of the text.
    await mountCanvas(c);
    const previews = host.querySelectorAll('[data-testid="safety-legend-preview"]');
    expect(previews).toHaveLength(1);
    const preview = previews[0];
    const section = host.querySelector(`[data-om-section="${c.canvas.in}"]`)!;
    const next = host.querySelector(`[data-om-section="${c.canvas.before}"]`)!;
    expect(section).not.toBeNull();
    expect(next).not.toBeNull();
    expect(section.contains(preview)).toBe(true);
    expect(follows(preview, next)).toBe(true);
    const text = [...section.querySelectorAll('[contenteditable="true"], textarea')].find(
      (e) => (e.textContent || '').includes(c.text) || (e as HTMLTextAreaElement).value?.includes(c.text)
    )!;
    expect(text).toBeTruthy();
    expect(follows(preview, text)).toBe(c.legendFirst);
    expect(preview.querySelectorAll('.om-safety-alert')).toHaveLength(4);
    // The legend editor saves through the builder: it sits with the legend, before the next section.
    const editor = host.querySelector('[data-testid="safety-legend-editor"]')!;
    expect(editor).not.toBeNull();
    expect(follows(editor, next)).toBe(true);
    expect(follows(section, editor) || section.contains(editor)).toBe(true);
  });
});
