// File > Blank document on a Written Spec opens blank and its Save Draft sends no stock text (SG M2).
// Before: initialOmFields took the WSP branch before the blank one and applyDraftToState cleared the
// blank flag on WSP books, so 26-27 stock texts came back and Save Draft (replaceWithEmpty) sent them.
// Every other builder's Blank is checked to be unchanged.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = vi.hoisted(() => ({ rows: new Map<string, Record<string, unknown>>(), writes: 0, last: null as Record<string, unknown> | null }));
vi.mock('next-auth', () => ({ getServerSession: async () => ({ user: { email: process.env.__OWNER__ } }) }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@/lib/prisma', () => ({ isDatabaseConfigured: () => true, prisma: {} }));
vi.mock('@/repositories/implementations/prisma-om-manual-repository', () => ({
  getPrismaOmManualRepository: () => ({
    saveFull: async (p: Record<string, unknown>) => {
      store.writes += 1;
      store.last = p;
      const now = new Date().toISOString();
      const row = { id: 'r1', createdAt: now, updatedAt: now, ...p };
      store.rows.set(String(p.documentNumber), row);
      return row;
    },
    getFull: async (n: string) => store.rows.get(n) ?? null,
    listSummaries: async () => [],
  }),
}));

import { saveBook } from '@/lib/draft-cabinet';
import { applyDraftToState, normalizeContext, type LoadedDraft } from '@/lib/om-builder-model';
import { blankBookPayload } from '@/lib/om-start-blank';
import { initialOmFields } from '@/lib/om-defaults';
import { bodyContentCount } from '@/lib/book-body-content';
import { OWNER_EMAIL } from '@/lib/owner';
import { wspBlankStoredBook } from './fixtures/wsp-blank-stored-shape';

process.env.__OWNER__ = OWNER_EMAIL;
const wspKey = (pt: string) => `MCI\u2013${pt}-9999997\u2013E2E 9999997\u2013BLANK DOC\u2013WSP\u2013REV0.1`;
const KEY = wspKey('PS');
const base = { projectNumber: '9999997', client: 'E2E 9999997', description: 'BLANK DOC', revision: '0.1', revisionLabel: 'Initial draft for review' };

type Body = { ctx: Record<string, unknown>; fields: Record<string, string>; mediaMap: Record<string, unknown>; customSections: Record<string, unknown> };
function open(launch: Record<string, unknown>, draft: unknown): Body {
  const parsed = normalizeContext(launch)!;
  const out = { ctx: parsed } as unknown as Body;
  applyDraftToState(parsed, draft as LoadedDraft, {
    setFields: (v) => (out.fields = v as Record<string, string>),
    setMediaMap: (v) => (out.mediaMap = v as Record<string, unknown>),
    setCustomSections: (v) => (out.customSections = v as Record<string, unknown>),
    setCover: () => {},
    setRevisionRows: () => {},
    setSectionOverrides: () => {},
    setCtx: (v) => (out.ctx = v as unknown as Record<string, unknown>),
  });
  return JSON.parse(JSON.stringify(out));
}
const filled = (f: Record<string, string>) => Object.values(f || {}).filter((v) => String(v).trim()).length;

/** What startBlankOmSession leaves: the launcher ctx flagged blank, and the blank payload as this browser's copy. */
function fileBlank(ctx0: Record<string, unknown>) {
  const ctx: Record<string, unknown> = { ...ctx0, blankDocument: true };
  const pt = String(ctx.projectType).toUpperCase();
  if (pt === 'TRT') ctx.wetTemplateId = 'blank';
  if (['PS', 'CP', 'FB', 'ENG'].includes(pt)) ctx.psTemplateId = 'blank';
  return { ctx, draft: blankBookPayload(String(ctx.documentNumber), ctx) };
}

const wsp = (pt: string, wspTemplateId: string) => ({ ...base, documentNumber: wspKey(pt), projectType: pt, docType: 'WSP', docTypeName: 'Written Specification', wspTemplateId });
const WSP: Record<string, Record<string, unknown>> = {
  'WSP Endurance (PS)': wsp('PS', 'wsp-endurance'),
  'WSP Blank (PS)': wsp('PS', 'wsp-blank'),
  'WSP TRT': wsp('TRT', 'wsp-trt-blank'),
  'WSP CP': wsp('CP', 'wsp-endurance'),
};

beforeEach(() => {
  store.rows.clear();
  store.writes = 0;
  store.last = null;
});

const storedWithText = (launch: Record<string, unknown>) => {
  const key = String(launch.documentNumber);
  store.rows.set(key, { id: 'r1', createdAt: '2026-09-14T00:00:00.000Z', updatedAt: '2026-11-24T13:00:00.000Z', status: 'draft', ...wspBlankStoredBook(), documentNumber: key, ctx: { ...launch } });
};
const saveDraft = (key: string, page: Body, replaceWithEmpty: boolean) =>
  saveBook(OWNER_EMAIL, { documentNumber: key, ctx: page.ctx, fields: page.fields, customSections: page.customSections, mediaMap: page.mediaMap, cover: {}, revisionRows: [], ...(replaceWithEmpty ? { replaceWithEmpty: true } : {}) });
const reopen = (launch: Record<string, unknown>) => {
  const key = String(launch.documentNumber);
  return open({ documentNumber: key, num: key, docType: 'WSP', projectType: launch.projectType }, store.rows.get(key));
};

describe.each(Object.entries(WSP))('File > Blank document on %s', (_n, launch) => {
  const key = String(launch.documentNumber);

  it('opens with no stock text, and opens blank again after its Save Draft', async () => {
    const { ctx, draft } = fileBlank(launch);
    const page = open(ctx, draft);
    expect(filled(page.fields)).toBe(0);
    expect(bodyContentCount(page)).toBe(0);
    expect(page.ctx.docType).toBe('WSP');
    // Save Draft (replaceWithEmpty) over the stored book with the user's text: the blank is stored, no stock text.
    storedWithText(launch);
    await saveDraft(key, page, true);
    expect(store.writes).toBe(1);
    expect(filled(store.last!.fields as Record<string, string>)).toBe(0);
    // Reopen the saved blank (number-only launcher, as after a reload): still blank.
    expect(filled(reopen(launch).fields)).toBe(0);
  });

  // SG's probes: the blank page also carries an empty leftover when it is saved.
  it.each([
    ['an empty table', (p: Body) => ({ ...p, mediaMap: { ...p.mediaMap, s1: { images: [], tables: [{ id: 't0', headers: [], rows: [] }], alerts: [], hmiPlates: [], pdfs: [] } } })],
    ['an empty added section', (p: Body) => ({ ...p, customSections: { 3: [{ id: 'c1', sectionNum: '3.9', title: 'Untitled', content: '', level: 2 }] } })],
  ])('with %s: reopens blank, and the next Save Draft stores no stock text', async (_k, addLeftover) => {
    const { ctx, draft } = fileBlank(launch);
    const page = addLeftover(open(ctx, draft));
    storedWithText(launch);
    await saveDraft(key, page, true);
    const again = reopen(launch);
    expect(filled(again.fields)).toBe(0);
    expect(again.ctx.blankDocument).toBe(true);
    expect(bodyContentCount(again)).toBe(0);
    // A normal Save Draft of the reopened page: still no stock text stored.
    await saveDraft(key, again, false);
    expect(store.writes).toBe(2);
    expect(filled(store.last!.fields as Record<string, string>)).toBe(0);
    expect(filled(reopen(launch).fields)).toBe(0);
  });
});

describe('initialOmFields: blank comes before the WSP stock text', () => {
  it('a WSP flagged blank with no saved text gets no stock text; a WSP not flagged blank keeps its stock text', () => {
    const wsp = { projectType: 'PS', docType: 'WSP', documentNumber: KEY, description: '', client: '' };
    expect(filled(initialOmFields({ ...wsp, blankDocument: true }, { s1: '' }))).toBe(0);
    expect(filled(initialOmFields({ ...wsp, blankDocument: false }, null))).toBeGreaterThan(0);
    // Saved text on a WSP flagged blank (the stored WSP Blank book) is kept.
    expect(initialOmFields({ ...wsp, blankDocument: true }, { s1: 'Saved 9999997' }).s1).toBe('Saved 9999997');
  });

  it('the stored WSP Blank book (blankDocument true, 89 fields) still opens with its 89 fields', () => {
    const book = wspBlankStoredBook();
    expect(filled(open({ ...(book.ctx as Record<string, unknown>) }, book).fields)).toBe(89);
  });

  it('a new WSP Endurance book (not blank) still opens with its template text', () => {
    expect(filled(open(WSP['WSP Endurance (PS)'], null).fields)).toBeGreaterThan(0);
  });
});

// Every other builder: Blank behaves as before (no stock text, flagged blank, same template kind).
const num = (pt: string, kind: string) => `MCI\u2013${pt}-9999997\u2013E2E 9999997\u2013BLANK DOC\u2013${kind}\u2013REV0.1`;
const omm = (projectType: string, extra: Record<string, unknown>) => ({ ...base, documentNumber: num(projectType, 'OMM'), projectType, docType: 'OMM', docTypeName: 'O&M Manual', ...extra });
const OTHERS: Record<string, Record<string, unknown>> = {
  'PS Go-By': omm('PS', { psTemplateId: 'ps-go-by' }),
  'PS Housing Unit': omm('PS', { psTemplateId: 'ps-housing-unit' }),
  'PS WTP': omm('PS', { psTemplateId: 'ps-wtp' }),
  'TRT PLH Go-By (WET)': omm('TRT', { wetTemplateId: 'plh-goby' }),
  'TRT RO Template': omm('TRT', { wetTemplateId: 'ro-template' }),
  'FB O&M': omm('FB', {}),
  'Custom (user template, PS)': omm('PS', { psTemplateId: 'user:e2e9999997' }),
};

describe.each(Object.entries(OTHERS))('File > Blank document on %s (unchanged)', (_n, launch) => {
  it('opens with no stock text and stays flagged blank', () => {
    const { ctx, draft } = fileBlank(launch);
    const page = open(ctx, draft);
    expect(filled(page.fields)).toBe(0);
    expect(page.ctx.blankDocument).toBe(true);
  });
});

it('File > Blank document on MNT (MMF filter) is unchanged: it keeps the same 9 maintenance texts as before this change', () => {
  const { ctx, draft } = fileBlank({ ...omm('TRT', { wetTemplateId: 'mmf-filter-maint' }), documentNumber: num('TRT', 'MNT'), docType: 'MNT' });
  expect(filled(open(ctx, draft).fields)).toBe(9);
});
