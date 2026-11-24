// SG M1 (21156ed, zero lost edits): on a blank-flagged book, work with no text yet (a heading-only
// added section, a titled empty table, a renamed section) was dropped on open (the first-open-Blank
// path) and the next save stored the loss. Anything the user made now keeps the stored book;
// content alone decides stock text and the blank flag.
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
import { applyDraftToState, draftKeepsWork, normalizeContext, type LoadedDraft } from '@/lib/om-builder-model';
import { blankBookPayload } from '@/lib/om-start-blank';
import { bodyContentCount, emptiesStoredBody } from '@/lib/book-body-content';
import { localCopyWins } from '@/lib/om-draft-merge';
import { fillContextFromStored } from '@/lib/om-open-context';
import { OWNER_EMAIL } from '@/lib/owner';

process.env.__OWNER__ = OWNER_EMAIL;
const base = { projectNumber: '9999997', client: 'E2E 9999997', description: 'BLANK DOC', revision: '0.1', revisionLabel: 'Initial draft for review' };
type Page = { ctx: Record<string, unknown>; fields: Record<string, string>; mediaMap: Record<string, { tables?: { title?: string }[] }>; customSections: Record<string, unknown>; sectionOverrides: { titles?: Record<string, string> } };
function open(launch: Record<string, unknown>, draft: unknown): Page {
  const parsed = normalizeContext(launch)!;
  const out = { ctx: parsed } as unknown as Page;
  applyDraftToState(parsed, draft as LoadedDraft, {
    setFields: (v) => (out.fields = v as Record<string, string>),
    setMediaMap: (v) => (out.mediaMap = v as Page['mediaMap']),
    setCustomSections: (v) => (out.customSections = v as Record<string, unknown>),
    setCover: () => {},
    setRevisionRows: () => {},
    setSectionOverrides: (v) => (out.sectionOverrides = v as Page['sectionOverrides']),
    setCtx: (v) => (out.ctx = v as unknown as Record<string, unknown>),
  });
  return JSON.parse(JSON.stringify(out));
}
const filled = (f: Record<string, string>) => Object.values(f || {}).filter((v) => String(v).trim()).length;
/** File > Blank document: the launcher ctx flagged blank, and the blank payload as this browser's copy (startBlankOmSession). */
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
  'WSP Blank (PS)': wsp('PS', 'wsp-blank'),
  'WSP Endurance (PS)': wsp('PS', 'wsp-endurance'),
  'WSP TRT': wsp('TRT', 'wsp-trt-blank'),
  'WSP CP': wsp('CP', 'wsp-endurance'),
  'PS OMM': omm('PS', { psTemplateId: 'ps-go-by' }),
  'TRT OMM': omm('TRT', { wetTemplateId: 'plh-goby' }),
  'ENG OMM': omm('ENG', {}),
  'FB OMM': omm('FB', {}),
};
beforeEach(() => { store.rows.clear(); store.writes = 0; store.last = null; });

// Three things the user made that hold no text yet.
const ITEMS = [
  [
    'a heading-only added section',
    (p: Page): Page => ({ ...p, customSections: { 3: [{ id: 'c1', sectionNum: '3.9', title: 'Pump Room 9999997', content: '', level: 2, insertAfter: '3' }] } }),
    (p: Page) => expect(Object.values(p.customSections || {}).flat().map((c) => (c as { title: string }).title)).toContain('Pump Room 9999997'),
  ],
  [
    'a titled empty table',
    (p: Page): Page => ({ ...p, mediaMap: { ...p.mediaMap, s1: { images: [], alerts: [], pdfs: [], hmiPlates: [], tables: [{ id: 't1', title: 'Pump Schedule 9999997', headers: ['', ''], rows: [['', '']] }] } as never } }),
    (p: Page) => expect(Object.values(p.mediaMap || {}).flatMap((m) => m?.tables || []).map((t) => t.title)).toContain('Pump Schedule 9999997'),
  ],
  [
    'a title override (renamed section)',
    (p: Page): Page => ({ ...p, sectionOverrides: { ...p.sectionOverrides, titles: { s1: 'Pump Room Scope 9999997' } } }),
    (p: Page) => expect(p.sectionOverrides.titles?.s1).toBe('Pump Room Scope 9999997'),
  ],
] as const;

/** The body OmBuilder.postDraft sends (overrides top level and in ctx). */
const body = (key: string, p: Page, replaceWithEmpty: boolean) => ({ documentNumber: key, ctx: { ...p.ctx, sectionOverrides: p.sectionOverrides }, fields: p.fields, customSections: p.customSections, mediaMap: p.mediaMap, sectionOverrides: p.sectionOverrides, cover: {}, revisionRows: [], ...(replaceWithEmpty ? { replaceWithEmpty: true } : {}) });
const row = (key: string) => store.rows.get(key) as Record<string, unknown>;
/** Number-only open (dashboard, link, reload): the launcher takes the stored book's details (OmBuilder), and the stored book's own ctx (Drafts list). */
const reopens = (key: string, session?: Record<string, unknown>) => [
  open(fillContextFromStored({ documentNumber: key, num: key }, row(key).ctx), row(key)),
  open({ ...(row(key).ctx as Record<string, unknown>) }, row(key)),
  // A reload in the same tab: the launcher ctx this session wrote (mci_om_context) and the stored copy.
  ...(session ? [open(fillContextFromStored(session, row(key).ctx), row(key))] : []),
];
const withText = (launch: Record<string, unknown>) => ({ id: 'r1', createdAt: '2026-09-14T00:00:00.000Z', updatedAt: '2026-11-24T13:00:00.000Z', documentNumber: launch.documentNumber, ctx: { ...launch }, fields: { s1: 'Stored 9999997 text' }, customSections: {}, mediaMap: {} });

describe.each(Object.entries(BOOKS))('File > Blank document on %s, then work with no text yet (SG M1, zero lost edits)', (_n, launch) => {
  const key = String(launch.documentNumber);
  it.each(ITEMS)('%s survives Save Draft, reopen, a second Save Draft and reopen, with no stock text', async (_k, edit, kept) => {
    const { ctx, draft } = fileBlank(launch);
    const page = edit(open(ctx, draft));
    kept(page);
    store.rows.set(key, withText(launch));
    await saveBook(OWNER_EMAIL, body(key, page, true)); // File > Blank's own Save Draft
    for (const again of reopens(key, ctx)) {
      kept(again);
      expect(filled(again.fields)).toBe(0);
    }
    await saveBook(OWNER_EMAIL, body(key, reopens(key, ctx)[2], false));
    expect(store.writes).toBe(2);
    for (const again of reopens(key, ctx)) {
      kept(again);
      expect(filled(again.fields)).toBe(0);
    }
  });
});

// A book made on the WSP Blank template (wsp-blank): every open is blank-locked (om-division-lock),
// so it is never read as a Written Spec here (om-wsp-detect) and took the first-open-Blank path.
describe('a WSP Blank (wsp-blank) book, no File > Blank', () => {
  const launch = BOOKS['WSP Blank (PS)'];
  const key = String(launch.documentNumber);
  it.each(ITEMS)('%s survives save, reopen, save and reopen', async (_k, edit, kept) => {
    const page = edit(open(launch, null));
    await saveBook(OWNER_EMAIL, body(key, page, false));
    for (const again of reopens(key, launch)) kept(again);
    await saveBook(OWNER_EMAIL, body(key, reopens(key, launch)[2], false));
    for (const again of reopens(key, launch)) {
      kept(again);
      expect(filled(again.fields)).toBe(0);
    }
  });
});

// ENG OMM from the register: the launcher always passes blankDocument '1' (om-register-launch).
describe('ENG OMM opened from the register (blankDocument "1" on every open)', () => {
  const launch = { ...omm('ENG', {}), blankDocument: '1' };
  const key = String(launch.documentNumber);
  it.each(ITEMS)('%s survives save, reopen, save and reopen', async (_k, edit, kept) => {
    const page = edit(open(launch, null));
    await saveBook(OWNER_EMAIL, body(key, page, false));
    const again = open(launch, row(key));
    kept(again);
    expect(filled(again.fields)).toBe(0);
    await saveBook(OWNER_EMAIL, body(key, again, false));
    kept(open(launch, row(key)));
  });
});

describe('draftKeepsWork: anything the user made keeps the stored book on open', () => {
  it('a heading, any table, a rename, a removed section keep it; the blank payload does not', () => {
    const blank = blankBookPayload('X', {}) as unknown as LoadedDraft;
    expect(draftKeepsWork(blank)).toBe(false);
    expect(draftKeepsWork({ ...blank, customSections: { 3: [{ title: 'Untitled', content: '' }] } })).toBe(true);
    expect(draftKeepsWork({ ...blank, mediaMap: { s1: { images: [], alerts: [], pdfs: [], hmiPlates: [], tables: [{ id: 't', headers: [], rows: [] }] } } })).toBe(true);
    expect(draftKeepsWork({ ...blank, sectionOverrides: { titles: { s1: 'Renamed' }, hidden: [], numbers: {} } })).toBe(true);
    expect(draftKeepsWork({ ...blank, sectionOverrides: undefined, ctx: { sectionOverrides: { titles: {}, hidden: ['s2'], numbers: {} } } })).toBe(true);
  });
});

// Unchanged on purpose: the save guard and the load rule stay content-only (an editor that opened
// empty must not replace a stored book because it carries a heading).
describe('the save guard and the load rule stay content-only', () => {
  const launch = BOOKS['WSP Blank (PS)'];
  const key = String(launch.documentNumber);
  it.each(ITEMS)('%s alone over a stored book with text: Save Draft is refused, and a newer browser copy does not beat it', async (_k, edit) => {
    const { ctx, draft } = fileBlank(launch);
    const page = edit(open(ctx, draft));
    expect(bodyContentCount(body(key, page, false))).toBe(0);
    store.rows.set(key, withText(launch));
    await expect(saveBook(OWNER_EMAIL, body(key, page, false))).rejects.toThrow(/Not saved/);
    expect(emptiesStoredBody(body(key, page, false), withText(launch))).toBe(true);
    const local = { ...body(key, page, false), savedAt: '2026-11-24T14:00:00.000Z' };
    expect(localCopyWins(withText(launch) as never, local as never)).toBe(false);
    // File > Blank still pending: that copy is meant to replace the stored one, so it wins.
    expect(localCopyWins(withText(launch) as never, local as never, 0, { blankPending: true })).toBe(true);
  });
});
