// A launcher context that names only the number (Rename, Open Working copy, a link) opened the book
// with an empty Client / Description / Project number and, for a WSP Blank book, the Endurance
// template id; a save then wrote those over the stored ones. The book's own saved details now fill
// what the launcher left out, for every builder and book type. Nothing is written on load.
import { describe, expect, it } from 'vitest';
import { applyDraftToState, normalizeContext, type LoadedDraft, type OmBuilderContext } from '@/lib/om-builder-model';
import { fillContextFromStored } from '@/lib/om-open-context';
import { templateBookPayload } from '@/lib/om-register-launch';
import { wspBlankStoredBook, WSP_BLANK_STORED_CTX } from './fixtures/wsp-blank-stored-shape';

const job = { projectNumber: 'MCI-9999997', client: 'E2E CLIENT 9999997', description: 'E2E DESCRIPTION', revision: '0.1', revisionLabel: 'Initial draft for review' };
const num = (pt: string, kind: string) => `MCI\u2013${pt}-9999997\u2013E2E 9999997\u2013LAUNCH FILL\u2013${kind}\u2013REV0.1`;
const omm = (projectType: string, extra: Record<string, unknown>) => ({ ...job, documentNumber: num(projectType, 'OMM'), projectType, docType: 'OMM', docTypeName: 'O&M Manual', ...extra });
const wsp = (projectType: string, wspTemplateId: string, extra: Record<string, unknown> = {}) => ({ ...job, documentNumber: num(projectType, 'WSP'), projectType, docType: 'WSP', docTypeName: 'Written Specification', wspTemplateId, ...extra });

const BOOKS: Record<string, Record<string, unknown>> = {
  'PS Go-By': omm('PS', { psTemplateId: 'ps-go-by' }),
  'PS Housing Unit': omm('PS', { psTemplateId: 'ps-housing-unit' }),
  'PS WTP': omm('PS', { psTemplateId: 'ps-wtp' }),
  'PS Blank': omm('PS', { psTemplateId: 'blank', blankDocument: true }),
  'CP VMS': omm('CP', { psTemplateId: 'cp-vms-omm' }),
  'TRT PLH Go-By': omm('TRT', { wetTemplateId: 'plh-goby' }),
  'TRT RO Template': omm('TRT', { wetTemplateId: 'ro-template' }),
  'TRT Blank': omm('TRT', { wetTemplateId: 'blank', blankDocument: true }),
  'TRT MMF filter': omm('TRT', { wetTemplateId: 'mmf-filter-maint' }),
  'FB O&M': omm('FB', {}),
  'ENG Blank': omm('ENG', { psTemplateId: 'blank', blankDocument: true }),
  'WSP Endurance': wsp('PS', 'wsp-endurance'),
  'WSP Blank (blankDocument true, as stored)': wsp('PS', 'wsp-blank', { blankDocument: true }),
  'WSP TRT Blank': wsp('TRT', 'wsp-trt-blank'),
  'WSP CP': wsp('CP', 'wsp-endurance'),
  PCN: { ...job, documentNumber: 'PCN-9999997', projectType: 'PS', docType: 'PCN', docTypeName: 'Project Change Notification', psTemplateId: 'ps-go-by' },
};

/** What OmBuilder's boot does with a number-only launcher once the stored book is loaded. */
function opened(launch: Record<string, unknown>, draft: LoadedDraft) {
  const parsed = normalizeContext(fillContextFromStored(launch, draft.ctx))!;
  let ctx = parsed as OmBuilderContext;
  applyDraftToState(parsed, draft, {
    setFields: () => {}, setMediaMap: () => {}, setCustomSections: () => {}, setCover: () => {},
    setRevisionRows: () => {}, setSectionOverrides: () => {}, setCtx: (v) => (ctx = v),
  });
  return ctx as OmBuilderContext & Record<string, unknown>;
}

describe('number-only launcher: the header and template come from the stored book', () => {
  for (const [name, stored] of Object.entries(BOOKS)) {
    it(name, () => {
      const book = JSON.parse(JSON.stringify(templateBookPayload(String(stored.documentNumber), stored as Record<string, string>))) as LoadedDraft;
      const before = JSON.stringify(book);
      const doc = String(stored.documentNumber);
      const ctx = opened({ documentNumber: doc, num: doc }, book);
      expect(ctx.client).toBe(job.client);
      expect(ctx.description).toBe(job.description);
      expect(ctx.projectNumber).toBe(job.projectNumber);
      // Same header and template as opening it with its full saved context (the Drafts list).
      const full = opened({ ...(book.ctx as Record<string, unknown>), documentNumber: doc, num: doc }, JSON.parse(before) as LoadedDraft);
      for (const k of ['client', 'description', 'projectNumber', 'wspTemplateId', 'psTemplateId', 'wetTemplateId', 'blankDocument', 'docType', 'projectType'] as const) {
        expect(ctx[k], k).toEqual(full[k]);
      }
      // Load writes nothing: the stored book is untouched.
      expect(JSON.stringify(book)).toBe(before);
    });
  }

  it('the stored WSP Blank shape keeps wsp-blank and its job details, so a save sends them back unchanged', () => {
    const book = JSON.parse(JSON.stringify(wspBlankStoredBook())) as LoadedDraft;
    const doc = WSP_BLANK_STORED_CTX.documentNumber;
    const ctx = opened({ documentNumber: doc, num: doc }, book);
    expect(ctx.wspTemplateId).toBe('wsp-blank');
    expect(ctx.client).toBe(WSP_BLANK_STORED_CTX.client);
    expect(ctx.projectNumber).toBe(WSP_BLANK_STORED_CTX.projectNumber);
    // The save body's ctx is { ...ctx, sectionOverrides } (OmBuilder postDraftToServer): same keys and values.
    const sent = { ...ctx, sectionOverrides: {} } as Record<string, unknown>;
    for (const k of ['client', 'description', 'projectNumber', 'revision', 'revisionLabel', 'wspTemplateId', 'docType', 'projectType'] as const) {
      expect(sent[k], k).toEqual((WSP_BLANK_STORED_CTX as Record<string, unknown>)[k]);
    }
  });
});

describe('fillContextFromStored', () => {
  const stored = { client: 'S', description: 'D', wspTemplateId: 'wsp-blank', manualStatus: 'Master', masterName: 'M', sectionOverrides: { hidden: [] }, workingOf: 'X' };
  it('fills only what the launcher left out; launcher values win', () => {
    expect(fillContextFromStored({ documentNumber: 'N', client: 'L', description: '  ' }, stored)).toEqual({
      documentNumber: 'N', client: 'L', description: 'D', wspTemplateId: 'wsp-blank',
    });
  });
  it('never fills link or label keys, and returns the same object when nothing is missing', () => {
    const full = { documentNumber: 'N', client: 'L', description: 'X', wspTemplateId: 'wsp-endurance' };
    expect(fillContextFromStored(full, stored)).toBe(full);
    expect(fillContextFromStored(full, null)).toBe(full);
  });
  it('never fills Master link keys or the publish date (masterOf, masterDivision, publishedAt)', () => {
    const linked = { ...stored, masterOf: 'M-1', masterDivision: 'PS', publishedAt: '2026-11-01T00:00:00.000Z', masterNumber: 'M-2', role: 'working' };
    const out = fillContextFromStored({ documentNumber: 'N' }, linked);
    for (const k of ['masterOf', 'masterDivision', 'publishedAt', 'masterNumber', 'role', 'workingOf', 'masterName', 'manualStatus', 'sectionOverrides']) {
      expect(out).not.toHaveProperty(k);
    }
    expect(out).toMatchObject({ client: 'S', description: 'D', wspTemplateId: 'wsp-blank' });
  });
});
