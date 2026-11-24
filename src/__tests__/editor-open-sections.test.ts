// The editor opens every section of the template it shows, for every builder and book type. A WSP
// Blank book stores blankDocument: true; the open state used to resolve the O&M blank skeleton
// (section 1 only, no subsections), so the whole Written Spec opened shut while it printed in full.
import { describe, expect, it } from 'vitest';
import { applyDraftToState, defaultOpenMajors, defaultOpenSubs, normalizeContext, type LoadedDraft, type OmBuilderContext } from '@/lib/om-builder-model';
import { selectOmTemplate } from '@/lib/om-template-select';
import { templateBookPayload } from '@/lib/om-register-launch';
import { wspBlankStoredBook, WSP_BLANK_STORED_CTX } from './fixtures/wsp-blank-stored-shape';

const base = { projectNumber: '9999997', client: 'E2E 9999997', description: 'OPEN SECTIONS', revision: '0.1', revisionLabel: 'Initial draft for review' };
const num = (pt: string, kind: string) => `MCI\u2013${pt}-9999997\u2013E2E 9999997\u2013OPEN SECTIONS\u2013${kind}\u2013REV0.1`;
const omm = (projectType: string, extra: Record<string, unknown>) => ({ ...base, documentNumber: num(projectType, 'OMM'), projectType, docType: 'OMM', docTypeName: 'O&M Manual', ...extra });
const wsp = (projectType: string, wspTemplateId: string, extra: Record<string, unknown> = {}) => ({ ...base, documentNumber: num(projectType, 'WSP'), projectType, docType: 'WSP', docTypeName: 'Written Specification', wspTemplateId, ...extra });

// Every official template the generator opens, plus the stored shapes found on books.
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
  'TRT MNT by number': { ...omm('TRT', { wetTemplateId: 'plh-goby' }), documentNumber: num('TRT', 'MNT'), docType: 'MNT' },
  'FB O&M': omm('FB', {}),
  'ENG Blank': omm('ENG', { psTemplateId: 'blank', blankDocument: true }),
  'WSP Endurance': wsp('PS', 'wsp-endurance'),
  'WSP Blank (as stored: blankDocument true)': wsp('PS', 'wsp-blank', { blankDocument: true }),
  'WSP Blank': wsp('PS', 'wsp-blank'),
  'WSP TRT Blank': wsp('TRT', 'wsp-trt-blank'),
  'WSP CP': wsp('CP', 'wsp-endurance'),
  PCN: { ...base, documentNumber: 'PCN-9999997', projectType: 'PS', docType: 'PCN', docTypeName: 'Project Change Notification', psTemplateId: 'ps-go-by' },
};

function open(launch: Record<string, unknown>, draft: LoadedDraft | null) {
  const parsed = normalizeContext(launch)!;
  let ctx: OmBuilderContext = parsed;
  applyDraftToState(parsed, draft, {
    setFields: () => {}, setMediaMap: () => {}, setCustomSections: () => {}, setCover: () => {},
    setRevisionRows: () => {}, setSectionOverrides: () => {}, setCtx: (v) => (ctx = v),
  });
  // The template the canvas renders (OmBuilderCanvas) ...
  const shown = selectOmTemplate(ctx.projectType, {
    wetTemplateId: ctx.wetTemplateId, psTemplateId: ctx.psTemplateId, blankDocument: ctx.blankDocument,
    docType: ctx.docType, documentNumber: ctx.documentNumber,
  });
  // ... and the open state OmBuilder sets on load, from the same inputs it passes.
  const dctx = (draft?.ctx || {}) as Record<string, string | boolean | undefined>;
  const pt = (dctx.projectType as string) || parsed.projectType;
  const wetId = parsed.wetTemplateId || (dctx.wetTemplateId as string);
  const psId = parsed.psTemplateId || (dctx.psTemplateId as string);
  const blank = !!(parsed.blankDocument || dctx.blankDocument);
  const docType = parsed.docType || (dctx.docType as string);
  const wspId = parsed.wspTemplateId || (dctx.wspTemplateId as string);
  return {
    shown,
    majors: defaultOpenMajors(pt, wetId, psId, blank, docType, parsed.documentNumber, wspId),
    subs: defaultOpenSubs(pt, wetId, psId, blank, docType, parsed.documentNumber, wspId),
  };
}

function expectAllOpen(r: ReturnType<typeof open>) {
  for (const g of r.shown.sectionGroups) {
    expect(r.majors[g.major], `major ${g.major}`).toBe(true);
    for (const s of g.subs) expect(r.subs[s.key], `sub ${s.key}`).toBe(true);
  }
}

describe('editor opens every section of the template it shows', () => {
  for (const [name, ctx] of Object.entries(BOOKS)) {
    it(`${name}: new book`, () => expectAllOpen(open(ctx, null)));
    it(`${name}: stored book reopened`, () => {
      const stored = JSON.parse(JSON.stringify(templateBookPayload(String(ctx.documentNumber), ctx as Record<string, string>))) as LoadedDraft;
      expectAllOpen(open(ctx, stored));
    });
  }

  it('the stored WSP Blank shape (blankDocument true, 89 bodies) opens all 12 sections and their subsections', () => {
    const book = wspBlankStoredBook() as unknown as LoadedDraft;
    for (const launch of [WSP_BLANK_STORED_CTX, { documentNumber: WSP_BLANK_STORED_CTX.documentNumber }]) {
      const r = open(launch, JSON.parse(JSON.stringify(book)));
      expect(r.shown.sectionGroups.length).toBe(12);
      expectAllOpen(r);
    }
  });
});
