// Register & Open stores the new book with its Current row on every template the builder opens; an
// official template's book opens exactly as a number with no book (same state, same printed
// document). Opening a register row that has no book stores the same template book first.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyDraftToState, normalizeContext, type LoadedDraft } from '@/lib/om-builder-model';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { selectOmTemplate } from '@/lib/om-template-select';
import { registerOmContext, storesBookWithRow, templateBookPayload } from '@/lib/om-register-launch';
import type { DocumentRegisterEntry } from '@/domain/types';

const base = { projectNumber: '9999997', client: 'E2E 9999997', description: 'GATE 2B', revision: '0.1', revisionLabel: 'Initial draft for review' };
const omm = (projectType: string, extra: Record<string, string>) => ({
  ...base,
  documentNumber: `MCI\u2013${projectType}-9999997\u2013E2E 9999997\u2013GATE 2B\u2013OMM\u2013REV0.1`,
  projectType,
  docType: 'OMM',
  docTypeName: 'O&M Manual',
  ...extra,
});
const wsp = (projectType: string, wspTemplateId: string) => ({
  ...base,
  documentNumber: `MCI\u2013${projectType}-9999997\u2013E2E 9999997\u2013GATE 2B\u2013WSP\u2013REV0.1`,
  projectType,
  docType: 'WSP',
  docTypeName: 'Written Specification',
  wspTemplateId,
});

// The launch details the generator sends for each official template.
const OFFICIAL: Record<string, Record<string, string>> = {
  'PS Go-By': omm('PS', { psTemplateId: 'ps-go-by' }),
  'PS Housing Unit': omm('PS', { psTemplateId: 'ps-housing-unit' }),
  'PS WTP': omm('PS', { psTemplateId: 'ps-wtp' }),
  'CP VMS': omm('CP', { psTemplateId: 'cp-vms-omm' }),
  'TRT PLH Go-By': omm('TRT', { wetTemplateId: 'plh-goby' }),
  'TRT MMF filter': omm('TRT', { wetTemplateId: 'mmf-filter-maint' }),
  'FB O&M': omm('FB', {}),
  'WSP Endurance': wsp('PS', 'wsp-endurance'),
  'WSP Blank': wsp('PS', 'wsp-blank'),
  'WSP TRT Blank': wsp('TRT', 'wsp-trt-blank'),
  PCN: { ...base, documentNumber: 'PCN-9999997', projectType: 'PS', docType: 'PCN', docTypeName: 'Project Change Notification', psTemplateId: 'ps-go-by' },
};

// New tables get ids from the clock and Math.random; both repeat for each open so the two opens compare.
const NOW = new Date(2026, 9, 26, 12, 0, 0);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function opened(ctx: Record<string, unknown>, draft: LoadedDraft | null) {
  let seed = 0;
  vi.spyOn(Math, 'random').mockImplementation(() => ((seed = (seed * 9301 + 49297) % 233280) / 233280));
  const parsed = normalizeContext(ctx)!;
  const state: Record<string, unknown> = {};
  applyDraftToState(parsed, draft, {
    setFields: (v) => (state.fields = v),
    setMediaMap: (v) => (state.mediaMap = v),
    setCustomSections: (v) => (state.customSections = v),
    setCover: (v) => (state.cover = v),
    setRevisionRows: (v) => (state.revisionRows = v),
    setCtx: (v) => (state.ctx = v),
    setSectionOverrides: (v) => (state.sectionOverrides = v),
  });
  const c = state.ctx as ReturnType<typeof normalizeContext> & object;
  const tpl = selectOmTemplate(c.projectType, {
    wetTemplateId: c.wetTemplateId,
    psTemplateId: c.psTemplateId,
    blankDocument: !!c.blankDocument,
    docType: c.docType,
    documentNumber: c.documentNumber,
    wspTemplateId: c.wspTemplateId,
  });
  const html = buildOmDocumentHtml({
    ctx: c,
    cover: state.cover as never,
    revisionRows: state.revisionRows as never,
    fields: state.fields as never,
    fixed: tpl.fixed,
    customSections: state.customSections as never,
    mediaMap: state.mediaMap as never,
    sectionOverrides: state.sectionOverrides as never,
  });
  return { state, html };
}

describe('official template book stored at Register & Open', () => {
  for (const [name, ctx] of Object.entries(OFFICIAL)) {
    it(`${name}: Register & Open stores the book with its row`, () => {
      expect(
        storesBookWithRow({
          category: ctx.docType === 'PCN' || ctx.docType === 'WSP' ? 'eng' : 'om',
          docType: ctx.docType,
        })
      ).toBe(true);
    });

    it(`${name}: the stored book opens exactly as a number with no book (state and printed document)`, () => {
      const stored = { ...templateBookPayload(ctx.documentNumber, ctx), createdAt: new Date().toISOString() } as LoadedDraft;
      const fresh = opened(ctx, null);
      const reopened = opened(ctx, JSON.parse(JSON.stringify(stored)));
      expect(reopened.state).toEqual(fresh.state);
      expect(reopened.html).toBe(fresh.html);
    });
  }

  it('the stored book carries nothing typed and no section changes', () => {
    const book = templateBookPayload('N', { a: '1' });
    expect(book).toMatchObject({ documentNumber: 'N', ctx: { a: '1' }, fields: {}, customSections: {}, mediaMap: {}, cover: {}, revisionRows: [], status: 'draft' });
    expect(book).not.toHaveProperty('sectionOverrides');
  });
});

describe('Register & Open stores the book with its row on every template the builder opens', () => {
  it.each([
    ['TRT RO Template', { category: 'om', docType: 'OMM' }],
    ['Blank and user templates (O&M)', { category: 'om', docType: 'OMM' }],
    ['WSP user template', { category: 'eng', docType: 'WSP' }],
    ['Engineering O&M (Blank)', { category: 'eng', docType: 'OMM' }],
    ['PCN', { category: 'eng', docType: 'PCN' }],
  ])('%s', (_name, state) => {
    expect(storesBookWithRow(state)).toBe(true);
  });

  it('a document the builder does not open is only registered', () => {
    expect(storesBookWithRow({ category: 'proc', docType: 'SOP' })).toBe(false);
  });
});

// Register rows with no book: the template book stored on open opens exactly as the row did before.
const row = (over: Partial<DocumentRegisterEntry>): DocumentRegisterEntry =>
  ({
    id: 'row',
    projectNumber: '9999997',
    client: 'E2E 9999997',
    description: 'GATE 2B',
    category: 'om',
    docType: 'OMM',
    docTypeName: 'O&M Manual',
    revision: '0.1',
    revisionLabel: 'Initial draft for review',
    status: 'Current',
    ...over,
  }) as DocumentRegisterEntry;
const ROWS: Record<string, DocumentRegisterEntry> = {
  'PS O&M': row({ projectType: 'PS', documentNumber: 'MCI\u2013PS-9999997\u2013E2E 9999997\u2013GATE 2B\u2013OMM\u2013REV0.1' }),
  'CP O&M': row({ projectType: 'CP', documentNumber: 'MCI\u2013CP-9999997\u2013E2E 9999997\u2013GATE 2B\u2013OMM\u2013REV0.1' }),
  'FB O&M': row({ projectType: 'FB', documentNumber: 'MCI\u2013FB-9999997\u2013E2E 9999997\u2013GATE 2B\u2013OMM\u2013REV0.1' }),
  'Engineering O&M': row({ projectType: 'PS', category: 'eng', documentNumber: 'MCI\u2013PS-9999997\u2013E2E 9999997\u2013GATE 2B\u2013OMM\u2013REV0.1' }),
  'PS WSP': row({ projectType: 'PS', category: 'eng', docType: 'WSP', docTypeName: 'Written Specification', documentNumber: 'MCI\u2013PS-9999997\u2013E2E 9999997\u2013GATE 2B\u2013WSP\u2013REV0.1' }),
  'TRT WSP': row({ projectType: 'TRT', category: 'eng', docType: 'WSP', docTypeName: 'Written Specification', documentNumber: 'MCI\u2013TRT-9999997\u2013E2E 9999997\u2013GATE 2B\u2013WSP\u2013REV0.1' }),
  PCN: row({ projectType: 'PS', category: 'eng', docType: 'PCN', docTypeName: 'Project Change Notification', documentNumber: 'PCN-9999997' }),
};

describe('register row with no book: the book stored on open', () => {
  for (const [name, entry] of Object.entries(ROWS)) {
    it(`${name}: opens exactly as the row opened with no book (state and printed document)`, () => {
      const ctx = registerOmContext(entry, { status: 'new' });
      const stored = { ...templateBookPayload(entry.documentNumber, ctx), createdAt: new Date().toISOString() } as LoadedDraft;
      const fresh = opened(ctx, null);
      const reopened = opened(ctx, JSON.parse(JSON.stringify(stored)));
      expect(reopened.state).toEqual(fresh.state);
      expect(reopened.html).toBe(fresh.html);
    });
  }
});
