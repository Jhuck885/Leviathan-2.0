// Zero lost edits (Designer, 21156ed): a typed title with no text yet ('Site Notes', or a renamed
// template section) is the user's work. On 21156ed the open dropped it on a blank-flagged book, the
// stored copy beat a local copy that held only it, and Save Draft refused it as empty.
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
import { bodyContentCount } from '@/lib/book-body-content';
import { OWNER_EMAIL } from '@/lib/owner';

process.env.__OWNER__ = OWNER_EMAIL;
const wspKey = (pt: string) => `MCI\u2013${pt}-9999997\u2013E2E 9999997\u2013BLANK DOC\u2013WSP\u2013REV0.1`;
import { resolveDraftForLoad, localCopyWins } from '@/lib/om-draft-merge';
import { fillContextFromStored } from '@/lib/om-open-context';
import { WTP_TITLES } from '@/lib/om-presets/ftx-wtp-verbiage';
import { emptiesStoredBody, typedTitleCount } from '@/lib/book-body-content';

const base = { projectNumber: '9999997', client: 'E2E 9999997', description: 'BLANK DOC', revision: '0.1', revisionLabel: 'Initial draft for review' };
type Page = { ctx: Record<string, unknown>; fields: Record<string, string>; mediaMap: Record<string, unknown>; customSections: Record<string, unknown>; sectionOverrides: Record<string, unknown> };
function open(launch: Record<string, unknown>, draft: unknown): Page {
  const parsed = normalizeContext(launch)!;
  const out = { ctx: parsed } as unknown as Page;
  applyDraftToState(parsed, draft as LoadedDraft, {
    setFields: (v) => (out.fields = v as Record<string, string>),
    setMediaMap: (v) => (out.mediaMap = v as Record<string, unknown>),
    setCustomSections: (v) => (out.customSections = v as Record<string, unknown>),
    setCover: () => {},
    setRevisionRows: () => {},
    setSectionOverrides: (v) => (out.sectionOverrides = v as unknown as Record<string, unknown>),
    setCtx: (v) => (out.ctx = v as unknown as Record<string, unknown>),
  });
  return JSON.parse(JSON.stringify(out));
}
const filled = (f: Record<string, string>) => Object.values(f || {}).filter((v) => String(v).trim()).length;
const titles = (p: Page) => Object.values(p.customSections || {}).flat().map((c) => (c as { title: string }).title);
function fileBlank(ctx0: Record<string, unknown>) {
  const ctx: Record<string, unknown> = { ...ctx0, blankDocument: true };
  const pt = String(ctx.projectType).toUpperCase();
  if (pt === 'TRT') ctx.wetTemplateId = 'blank';
  if (['PS', 'CP', 'FB', 'ENG'].includes(pt)) ctx.psTemplateId = 'blank';
  return { ctx, draft: blankBookPayload(String(ctx.documentNumber), ctx) };
}
const num = (pt: string, kind: string) => `MCI\u2013${pt}-9999997\u2013E2E 9999997\u2013BLANK DOC\u2013${kind}\u2013REV0.1`;
const wsp = (pt: string, wspTemplateId: string) => ({ ...base, documentNumber: num(pt, 'WSP'), projectType: pt, docType: 'WSP', docTypeName: 'Written Specification', wspTemplateId });
const omm = (projectType: string, extra: Record<string, unknown>) => ({ ...base, documentNumber: num(projectType, 'OMM'), projectType, docType: 'OMM', docTypeName: 'O&M Manual', ...extra });
const BOOKS: Record<string, Record<string, unknown>> = {
  'WSP Endurance (PS)': wsp('PS', 'wsp-endurance'),
  'WSP Blank (PS)': wsp('PS', 'wsp-blank'),
  'WSP TRT': wsp('TRT', 'wsp-trt-blank'),
  'WSP CP': wsp('CP', 'wsp-endurance'),
  'PS Go-By': omm('PS', { psTemplateId: 'ps-go-by' }),
  'TRT PLH Go-By (WET)': omm('TRT', { wetTemplateId: 'plh-goby' }),
  'FB O&M': omm('FB', {}),
};
beforeEach(() => { store.rows.clear(); store.writes = 0; store.last = null; });

const siteNotes = (p: Page): Page => ({ ...p, customSections: { 3: [{ id: 'c1', sectionNum: '3.9', title: 'Site Notes', content: '', level: 2, insertAfter: '3' }] } });
const renamed = (p: Page): Page => ({ ...p, sectionOverrides: { ...p.sectionOverrides, titles: { s1_1: 'Site Notes Scope' } } });
/** The body OmBuilder.postDraft sends (overrides both top level and in ctx). */
const body = (key: string, p: Page, replaceWithEmpty: boolean) => ({ documentNumber: key, ctx: { ...p.ctx, sectionOverrides: p.sectionOverrides }, fields: p.fields, customSections: p.customSections, mediaMap: p.mediaMap, sectionOverrides: p.sectionOverrides, cover: {}, revisionRows: [], savedAt: new Date().toISOString(), ...(replaceWithEmpty ? { replaceWithEmpty: true } : {}) });
/** A number-only open (dashboard, link, reload): the launcher takes the stored book's own details, as OmBuilder does. */
const reopen = (launch: Record<string, unknown>) => {
  const key = String(launch.documentNumber);
  const row = store.rows.get(key) as Record<string, unknown>;
  return open(fillContextFromStored({ documentNumber: key, num: key }, row.ctx), row);
};
const contentRow = (launch: Record<string, unknown>) => ({ id: 'r1', createdAt: '2026-09-14T00:00:00.000Z', updatedAt: '2026-11-24T13:00:00.000Z', documentNumber: launch.documentNumber, ctx: { ...launch }, fields: { s1: 'Stored 9999997 text' }, customSections: {}, mediaMap: {} });

const KINDS = [
  ['an added section titled Site Notes', siteNotes, (p: Page) => expect(titles(p)).toContain('Site Notes')],
  ['a template section renamed (title override)', renamed, (p: Page) => expect((p.sectionOverrides.titles as Record<string, string>).s1_1).toBe('Site Notes Scope')],
] as const;

describe.each(Object.entries(BOOKS))('Typed title with no text on a blank-flagged %s (zero lost edits)', (_n, launch) => {
  const key = String(launch.documentNumber);
  const storedRow = () => store.rows.get(key) as Record<string, unknown>;

  it.each(KINDS)('%s: the server draft keeps it, with no stock text, on every reopen and the next Save Draft', async (_k, edit, kept) => {
    const { ctx, draft } = fileBlank(launch);
    const page = edit(open(ctx, draft));
    kept(page);
    store.rows.set(key, contentRow(launch));
    await saveBook(OWNER_EMAIL, body(key, page, true)); // File > Blank's own Save Draft
    // Number-only open (dashboard, link) and an open with the stored book's own ctx (blank-flagged, as the Drafts list launches it).
    for (const again of [reopen(launch), open({ ...(storedRow().ctx as Record<string, unknown>) }, storedRow())]) {
      kept(again);
      expect(filled(again.fields)).toBe(0);
    }
    // A normal Save Draft of the reopened page keeps it, still with no stock text.
    await saveBook(OWNER_EMAIL, body(key, reopen(launch), false));
    expect(store.writes).toBe(2);
    expect(filled(storedRow().fields as Record<string, string>)).toBe(0);
    kept(reopen(launch));
    kept(open({ ...(storedRow().ctx as Record<string, unknown>) }, storedRow()));
  });

  it.each(KINDS)('%s: the local working copy wins over the stored copy, and opens with it', (_k, edit, kept) => {
    const { ctx, draft } = fileBlank(launch);
    const local = { ...body(key, edit(open(ctx, draft)), false), savedAt: '2026-11-24T14:00:00.000Z' };
    const storedBlank = { ...contentRow(launch), fields: { s1: '' } };
    const storedText = contentRow(launch);
    for (const pick of [{}, { blankPending: true }]) {
      for (const server of [storedBlank, storedText]) {
        expect(localCopyWins(server as never, local as never, 0, pick)).toBe(true);
        const page = open(ctx, resolveDraftForLoad(server as never, local as never, 0, pick));
        kept(page);
        expect(filled(page.fields)).toBe(0);
      }
    }
    expect(emptiesStoredBody(local as never, storedText as never)).toBe(false);
  });

  it.each(KINDS)('%s: Save Draft is not refused as empty over a stored copy with text', async (_k, edit, kept) => {
    const { ctx, draft } = fileBlank(launch);
    const page = edit(open(ctx, draft));
    store.rows.set(key, contentRow(launch));
    await saveBook(OWNER_EMAIL, body(key, page, false));
    expect(store.writes).toBe(1);
    kept(open({ ...(storedRow().ctx as Record<string, unknown>) }, storedRow()));
  });
});

describe('what is not a typed title (unchanged: still not work)', () => {
  const launch = BOOKS['WSP Endurance (PS)'];
  const key = String(launch.documentNumber);
  it.each([
    ['an added section left Untitled (the + Add Section default)', (p: Page) => ({ ...p, customSections: { 3: [{ id: 'c1', sectionNum: '3.9', title: 'Untitled', content: '', level: 2 }] } })],
    ['an added section with an empty title', (p: Page) => ({ ...p, customSections: { 3: [{ id: 'c1', sectionNum: '3.9', title: ' <p></p> ', content: '', level: 2 }] } })],
    ['a title override left empty', (p: Page) => ({ ...p, sectionOverrides: { ...p.sectionOverrides, titles: { s1_1: '  ' } } })],
  ])('%s: no body, the guard still refuses it over stored text, and the blank still opens blank', async (_k, edit) => {
    const { ctx, draft } = fileBlank(launch);
    const page = edit(open(ctx, draft));
    expect(bodyContentCount(body(key, page, false))).toBe(0);
    store.rows.set(key, contentRow(launch));
    await expect(saveBook(OWNER_EMAIL, body(key, page, false))).rejects.toThrow(/Not saved/);
    expect(emptiesStoredBody(body(key, page, false), contentRow(launch))).toBe(true);
  });
});

describe('typedTitleCount / bodyContentCount', () => {
  it('counts a typed added-section title and a title override, top level or in ctx (as stored)', () => {
    const c = { customSections: { 2: [{ title: 'Site Notes', content: '' }, { title: 'Untitled', content: '' }, { title: 'Has text', content: '<p>x</p>' }] } };
    expect(typedTitleCount(c)).toBe(1);
    expect(bodyContentCount(c)).toBe(2);
    expect(bodyContentCount({ sectionOverrides: { titles: { s1_1: 'Site Notes Scope', s2: '' } } })).toBe(1);
    expect(bodyContentCount({ ctx: { sectionOverrides: { titles: { s1_1: 'Site Notes Scope' } } } })).toBe(1);
    expect(bodyContentCount({ sectionOverrides: { titles: {} }, ctx: { sectionOverrides: { titles: {} } } })).toBe(0);
  });

  it('the PS WTP preset titles the open adds are not typed titles; renaming one is', () => {
    expect(bodyContentCount({ sectionOverrides: { titles: { ...WTP_TITLES } } })).toBe(0);
    expect(bodyContentCount({ sectionOverrides: { titles: { ...WTP_TITLES, s3_1: 'Site Start-Up' } } })).toBe(1);
  });
});
