// @vitest-environment jsdom
// The builder canvas picks its template once per book setup, not on every render.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { emptyCover } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';

const spy = vi.hoisted(() => ({ calls: [] as unknown[][] }));
vi.mock('@/lib/om-template-select', async (orig) => {
  const m = await orig<typeof import('@/lib/om-template-select')>();
  return {
    ...m,
    // The canvas picks through the shared book builder (the same inputs as the open state and numbering).
    selectBookTemplate: (...a: Parameters<typeof m.selectBookTemplate>) => {
      // Only the canvas's own pick (helpers it calls may pick a template for their own use).
      const caller = (new Error().stack || '').split('\n')[2] || '';
      if (caller.includes('OmBuilderCanvas')) spy.calls.push(a);
      return m.selectBookTemplate(...a);
    },
  };
});

import { OmBuilderCanvas } from '@/components/OmBuilderCanvas';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const baseCtx = {
  documentNumber: 'MCI-TRT-9999997-OMM-REV0', projectType: 'TRT', projectNumber: '9999997', client: 'E2E 9999997', description: '',
  docType: 'OMM', docTypeName: 'O&M Manual', revision: '0', revisionLabel: 'REV0', wetTemplateId: 'plh-goby',
};
const tpl = getOmTemplate('TRT', { wetTemplateId: 'plh-goby', documentNumber: baseCtx.documentNumber, docType: 'OMM' } as never);

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  spy.calls.length = 0;
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const noop = () => {};
const fields = tpl.emptyFieldMap();
const cover = emptyCover();
const overrides = emptySectionOverrides();
async function render(ctx: Record<string, unknown>) {
  const props = {
    ctx, fields, setField: noop, customSections: {}, setCustomSections: noop,
    mediaMap: {}, onMediaChange: noop, cover, setCover: noop, revisionRows: [], setRevisionRows: noop,
    sectionOverrides: overrides, setSectionOverrides: noop, setCtx: noop,
    handleDocumentNumberChange: noop, handleAddSection: noop, handleDeleteCustom: noop, handleMoveCustom: noop, canMove: () => false,
    extraMajors: [], openMajors: {}, openSubs: {}, setOpenMajors: noop, setOpenSubs: noop,
    toggleMajor: noop, toggleSub: noop, hideIds: noop, renameSection: noop, deleteSection: noop,
    showPreview: false, previewRef: { current: null }, buildPreviewHTML: () => '', generatePreview: noop, generatePdf: noop, saveDraft: noop,
    saveBusy: false, pdfBusy: false, draftStatus: '',
  };
  await act(async () => root.render(createElement(OmBuilderCanvas as never, props as never)));
}

describe('canvas template', () => {
  it('is not picked again when only other book details change', async () => {
    await render({ ...baseCtx });
    const first = spy.calls.length;
    expect(first).toBeGreaterThan(0);
    await render({ ...baseCtx, client: 'E2E 9999997 renamed' });
    await render({ ...baseCtx, client: 'E2E 9999997 renamed', description: 'More text' });
    expect(spy.calls.length).toBe(first);
  });

  it.each([
    ['projectType', 'CP'],
    ['wetTemplateId', 'blank'],
    ['psTemplateId', 'blank'],
    ['blankDocument', true],
    ['docType', 'SOP'],
    ['documentNumber', 'MCI-TRT-9999997-OMM-REV1'],
    ['wspTemplateId', 'wsp-blank'],
  ])('is picked again when %s changes', async (key, value) => {
    await render({ ...baseCtx });
    const first = spy.calls.length;
    await render({ ...baseCtx, [key]: value });
    expect(spy.calls.length).toBe(first + 1);
    const book = spy.calls.at(-1)![0] as Record<string, unknown>;
    expect(book.projectType).toBe(key === 'projectType' ? value : baseCtx.projectType);
    expect(book[key]).toBe(value);
  });
});
