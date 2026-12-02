// Zero lost edits on blank-flagged books (SG M1 at 21156ed and 66d1ea7, M2 at 66d1ea7).
// M1: work with no text yet (a heading-only added section, a titled empty table, a renamed section,
// a revision row or cover edit, a section alignment, the body text size) was dropped on open (the
// first-open-Blank path) and the next save stored the loss. Anything that differs from a fresh
// blank now keeps the stored book. M2: a book flagged blank never gets stock text back, content or not.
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
      // As the database: the row keeps the day it was first created.
      const createdAt = (store.rows.get(String(p.documentNumber))?.createdAt as string | undefined) ?? now;
      const row = { id: 'r1', ...p, createdAt, updatedAt: now };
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
import { defaultRevisionRows, newCover } from '@/lib/om-front-matter';
import { OWNER_EMAIL } from '@/lib/owner';

process.env.__OWNER__ = OWNER_EMAIL;
const base = { projectNumber: '9999997', client: 'E2E 9999997', description: 'BLANK DOC', revision: '0.1', revisionLabel: 'Initial draft for review' };
type Media = { tables?: { title?: string }[]; images?: unknown[]; alerts?: unknown[]; pdfs?: unknown[]; bodyAlign?: string };
type Page = {
  ctx: Record<string, unknown>;
  fields: Record<string, string>;
  mediaMap: Record<string, Media>;
  customSections: Record<string, unknown>;
  sectionOverrides: { titles?: Record<string, string> };
  cover: Record<string, unknown>;
  revisionRows: Record<string, unknown>[];
};
/** What OmBuilder holds after the open: every setter applyDraftToState calls. */
function open(launch: Record<string, unknown>, draft: unknown): Page {
  const parsed = normalizeContext(launch)!;
  const out = { ctx: parsed } as unknown as Page;
  applyDraftToState(parsed, draft as LoadedDraft, {
    setFields: (v) => (out.fields = v as Record<string, string>),
    setMediaMap: (v) => (out.mediaMap = v as Page['mediaMap']),
    setCustomSections: (v) => (out.customSections = v as Record<string, unknown>),
    setCover: (v) => (out.cover = v as unknown as Record<string, unknown>),
    setRevisionRows: (v) => (out.revisionRows = v as unknown as Record<string, unknown>[]),
    setSectionOverrides: (v) => (out.sectionOverrides = v as Page['sectionOverrides']),
    setCtx: (v) => (out.ctx = v as unknown as Record<string, unknown>),
  });
  return JSON.parse(JSON.stringify(out));
}
const filled = (f: Record<string, string>) => Object.values(f || {}).filter((v) => String(v).trim()).length;
const tableCount = (p: Page) => Object.values(p.mediaMap || {}).reduce((n, m) => n + (m?.tables?.length || 0), 0);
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

/** The body OmBuilder.postDraft sends: the page's own cover and revision rows, overrides top level and in ctx. */
const body = (key: string, p: Page, replaceWithEmpty: boolean) => ({
  documentNumber: key,
  ctx: { ...p.ctx, sectionOverrides: p.sectionOverrides },
  fields: p.fields,
  customSections: p.customSections,
  mediaMap: p.mediaMap,
  sectionOverrides: p.sectionOverrides,
  cover: p.cover,
  revisionRows: p.revisionRows,
  ...(replaceWithEmpty ? { replaceWithEmpty: true } : {}),
});
const row = (key: string) => store.rows.get(key) as Record<string, unknown>;
/** Number-only open (the launcher takes the stored book's details), the stored book's own ctx (Drafts list), and a reload in the same tab (this session's launcher ctx). */
const reopens = (key: string, session: Record<string, unknown>) => [
  open(fillContextFromStored({ documentNumber: key, num: key }, row(key).ctx), row(key)),
  open({ ...(row(key).ctx as Record<string, unknown>) }, row(key)),
  open(fillContextFromStored(session, row(key).ctx), row(key)),
];
const withText = (launch: Record<string, unknown>) => ({ id: 'r1', createdAt: '2026-09-14T00:00:00.000Z', updatedAt: '2026-11-24T13:00:00.000Z', documentNumber: launch.documentNumber, ctx: { ...launch }, fields: { s1: 'Stored 9999997 text' }, customSections: {}, mediaMap: {} });

/** The four blank paths SG named: File > Blank on PS and TRT OMM, ENG OMM from the register (blankDocument '1' on every open), and a WSP Blank (wsp-blank) book; plus File > Blank on WSP Blank. */
type Path = { key: string; session: Record<string, unknown>; start: () => Page; firstSaveReplaces: boolean };
const fromFileBlank = (launch: Record<string, unknown>): Path => {
  const { ctx, draft } = fileBlank(launch);
  return { key: String(launch.documentNumber), session: ctx, firstSaveReplaces: true, start: () => { store.rows.set(String(launch.documentNumber), withText(launch)); return open(ctx, draft); } };
};
const fromLaunch = (launch: Record<string, unknown>): Path => ({ key: String(launch.documentNumber), session: launch, firstSaveReplaces: false, start: () => open(launch, null) });
const PATHS: Record<string, () => Path> = {
  'PS OMM, File > Blank': () => fromFileBlank(BOOKS['PS OMM']),
  'TRT OMM, File > Blank': () => fromFileBlank(BOOKS['TRT OMM']),
  'ENG OMM from the register': () => fromLaunch({ ...omm('ENG', {}), blankDocument: '1' }),
  'WSP Blank (wsp-blank) book': () => fromLaunch(BOOKS['WSP Blank (PS)']),
  'WSP Blank, File > Blank': () => fromFileBlank(BOOKS['WSP Blank (PS)']),
};

/** Save, reopen (all three ways), save the reopened page, reopen: `check` holds on every opened page. */
async function twoRounds(path: Path, page: Page, check: (p: Page) => void) {
  await saveBook(OWNER_EMAIL, body(path.key, page, path.firstSaveReplaces));
  reopens(path.key, path.session).forEach(check);
  await saveBook(OWNER_EMAIL, body(path.key, reopens(path.key, path.session)[2], false));
  reopens(path.key, path.session).forEach(check);
}

// SG M1 at 21156ed: work with no text yet.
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

// SG M1 at 66d1ea7: cover and revision work, a section's alignment, the body text size.
const coverEdit = (patch: Record<string, unknown>) => (p: Page): Page => ({ ...p, cover: { ...p.cover, ...patch } });
const coverHas = (patch: Record<string, unknown>) => (p: Page) => expect(p.cover).toMatchObject(patch);
const FRONT = [
  [
    'a revision row edit (rev, date, description)',
    (p: Page): Page => ({ ...p, revisionRows: [{ ...p.revisionRows[0], revision: '0.2', date: '11.20.2026', description: 'Pump room 9999997 review' }] }),
    (p: Page) => expect(p.revisionRows[0]).toMatchObject({ revision: '0.2', date: '11.20.2026', description: 'Pump room 9999997 review' }),
  ],
  [
    'an edited Revision History table (cover.revisionTable, what the editor stores)',
    coverEdit({ revisionTable: { id: 'revision-history', title: '', headers: ['Issue', 'Revision', 'Date', 'Revised Sections', 'Amendment / Description Of Change'], rows: [['{b}IFR{/b}', '0.1', '11.24.2026', 'ALL', 'Rev edit 9999997']] } }),
    (p: Page) => expect((p.cover.revisionTable as { rows: string[][] }).rows[0][4]).toBe('Rev edit 9999997'),
  ],
  ['a second revision row', (p: Page): Page => ({ ...p, revisionRows: [...p.revisionRows, { issue: 'IFA', revision: '1.0', date: '11.24.2026', revisedSections: 'ALL', description: 'For approval 9999997' }] }), (p: Page) => expect(p.revisionRows.map((r) => r.description)).toContain('For approval 9999997')],
  ['cover numberLineAbove', coverEdit({ numberLineAbove: 'LINE 9999997' }), coverHas({ numberLineAbove: 'LINE 9999997' })],
  ['a cover gap', coverEdit({ gapBeforeTitle: 4 }), coverHas({ gapBeforeTitle: 4 })],
  ['cover logoWidthPercent', coverEdit({ logoWidthPercent: 33 }), coverHas({ logoWidthPercent: 33 })],
  ['a cleared cover title (projectTitle null)', coverEdit({ projectTitle: null }), (p: Page) => expect(p.cover.projectTitle).toBeNull()],
  [
    'an extra revision column with a value',
    (p: Page): Page => ({ ...p, cover: { ...p.cover, revisionExtraColumns: [{ id: 'x1', label: 'Checked' }] }, revisionRows: [{ ...p.revisionRows[0], extra: { x1: 'JH' } }] }),
    (p: Page) => {
      expect(p.cover.revisionExtraColumns).toEqual([{ id: 'x1', label: 'Checked' }]);
      expect(p.revisionRows[0].extra).toEqual({ x1: 'JH' });
    },
  ],
  ['a hidden revision column', coverEdit({ revisionHiddenColumns: ['revisedSections'] }), coverHas({ revisionHiddenColumns: ['revisedSections'] })],
  [
    'an edited issue-legend table',
    coverEdit({ issueLegendTable: { id: 'il', title: 'Issue Legend', headers: ['Code', 'Meaning'], rows: [['IFC', 'ISSUED FOR CONSTRUCTION 9999997']] } }),
    (p: Page) => expect((p.cover.issueLegendTable as { rows: string[][] }).rows[0][1]).toBe('ISSUED FOR CONSTRUCTION 9999997'),
  ],
  ['a section bodyAlign', (p: Page): Page => ({ ...p, mediaMap: { ...p.mediaMap, s1: { images: [], tables: [], alerts: [], pdfs: [], hmiPlates: [], bodyAlign: 'center' } as never } }), (p: Page) => expect(p.mediaMap.s1?.bodyAlign).toBe('center')],
  ['bodyFontSize', (p: Page): Page => ({ ...p, ctx: { ...p.ctx, bodyFontSize: 16 } }), (p: Page) => expect(p.ctx.bodyFontSize).toBe(16)],
] as const;

describe.each(Object.keys(PATHS))('%s: work with no text yet survives save, reopen and save again, with no stock text (SG M1)', (pathName) => {
  it.each([...ITEMS, ...FRONT])('%s', async (_k, edit, kept) => {
    const path = PATHS[pathName]();
    const page = edit(path.start());
    kept(page);
    await twoRounds(path, page, (again) => {
      kept(again);
      expect(filled(again.fields)).toBe(0);
    });
  });
});

// Remaining File > Blank books, the first three items.
describe.each(['WSP Endurance (PS)', 'WSP TRT', 'WSP CP', 'ENG OMM', 'FB OMM'])('File > Blank document on %s, then work with no text yet', (name) => {
  it.each(ITEMS)('%s survives save, reopen, save and reopen, with no stock text', async (_k, edit, kept) => {
    const path = fromFileBlank(BOOKS[name]);
    const page = edit(path.start());
    await twoRounds(path, page, (again) => {
      kept(again);
      expect(filled(again.fields)).toBe(0);
    });
  });
});

// SG M2 (and S1): blank means no stock. A book flagged blank that holds content never gets the
// template's stock text or stock tables back.
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const section = (extra: Record<string, unknown>) => ({ images: [], tables: [], alerts: [], pdfs: [], hmiPlates: [], ...extra });
const CONTENT = [
  ['one typed word', (p: Page): Page => ({ ...p, fields: { ...p.fields, s1: 'Pump' } }), 1],
  ['a picture', (p: Page): Page => ({ ...p, mediaMap: { ...p.mediaMap, s1: section({ images: [{ id: 'i1', dataUrl: PNG, caption: '' }] }) as never } }), 0],
  ['an empty callout', (p: Page): Page => ({ ...p, mediaMap: { ...p.mediaMap, s1: section({ alerts: [{ id: 'a1', type: 'warning', message: '' }] }) as never } }), 0],
  ['a PDF', (p: Page): Page => ({ ...p, mediaMap: { ...p.mediaMap, s1: section({ pdfs: [{ id: 'p1', fileName: 'pump-9999997.pdf', dataUrl: 'data:application/pdf;base64,JVBERi0xLjQK', byteSize: 9, pageCount: 1 }] }) as never } }), 0],
  ['a cover logo', coverEdit({ logoDataUrl: PNG }), 0],
] as const;

describe.each(Object.keys(PATHS))('%s with content: no stock text or stock tables after two rounds (SG M2, S1)', (pathName) => {
  it.each(CONTENT)('%s', async (_k, edit, words) => {
    const path = PATHS[pathName]();
    await twoRounds(path, edit(path.start()), (again) => {
      expect(filled(again.fields)).toBe(words);
      expect(tableCount(again)).toBe(0);
      expect(again.ctx.blankDocument).toBeTruthy();
    });
  });
});

// Unchanged: a blank nobody touched stays a fresh blank, on its first save and on later days.
describe.each(Object.keys(PATHS))('%s, untouched: stays a fresh blank', (pathName) => {
  it('its saved copy holds no work, and it reopens as a fresh blank', async () => {
    const path = PATHS[pathName]();
    const page = path.start();
    await saveBook(OWNER_EMAIL, body(path.key, page, path.firstSaveReplaces));
    expect(draftKeepsWork(row(path.key) as LoadedDraft)).toBe(false);
    for (const again of reopens(path.key, path.session)) {
      expect(filled(again.fields)).toBe(0);
      expect(tableCount(again)).toBe(0);
      expect(again.customSections).toEqual({});
      expect(again.revisionRows).toHaveLength(1);
    }
  });
});

describe('draftKeepsWork: what differs from a fresh blank', () => {
  const ctx = { revision: '0.1', revisionLabel: 'Initial draft for review' };
  const fresh = { ...blankBookPayload('X', ctx), ctx, cover: newCover() } as unknown as LoadedDraft;
  it('a fresh blank, with its default revision row dated the day it was opened or created, is no work', () => {
    expect(draftKeepsWork(blankBookPayload('X', {}) as unknown as LoadedDraft)).toBe(false);
    expect(draftKeepsWork({ ...fresh, revisionRows: defaultRevisionRows(ctx) })).toBe(false);
    const created = '2026-09-14T15:00:00.000Z';
    expect(draftKeepsWork({ ...fresh, createdAt: created, revisionRows: defaultRevisionRows(ctx, created) })).toBe(false);
    // Saved on a day (savedAt) and reopened later: the row the first open dated is still the default.
    const saved = '2026-11-02T15:00:00.000Z';
    expect(draftKeepsWork({ ...fresh, createdAt: created, savedAt: saved, revisionRows: defaultRevisionRows(ctx, saved) })).toBe(false);
  });
  it('a heading, any table, a rename, a removed section, a changed revision row or cover key is work', () => {
    expect(draftKeepsWork({ ...fresh, customSections: { 3: [{ title: 'Untitled', content: '' }] } })).toBe(true);
    expect(draftKeepsWork({ ...fresh, mediaMap: { s1: section({ tables: [{ id: 't', headers: [], rows: [] }] }) as never } })).toBe(true);
    expect(draftKeepsWork({ ...fresh, sectionOverrides: { titles: { s1: 'Renamed' }, hidden: [], numbers: {} } })).toBe(true);
    expect(draftKeepsWork({ ...fresh, sectionOverrides: undefined, ctx: { ...ctx, sectionOverrides: { titles: {}, hidden: ['s2'], numbers: {} } } })).toBe(true);
    expect(draftKeepsWork({ ...fresh, revisionRows: [{ ...defaultRevisionRows(ctx)[0], date: '01.02.2025' }] })).toBe(true);
    expect(draftKeepsWork({ ...fresh, cover: { ...newCover(), gapBeforeBanner: 7 } })).toBe(true);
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

  // SG note: a stored book whose only work is a heading has a body count of 0, so the guard does not
  // stop an empty page saving over it. What protects it is OmBuilder's load gate (no save before the
  // book has loaded), not this guard. Pinned so a change here is a decision, not an accident.
  it('a stored heading-only book is not protected by the guard (count 0): only the load gate stands', () => {
    const headingOnly = { fields: { s1: '' }, customSections: { 3: [{ id: 'c1', title: 'Pump Room 9999997', content: '' }] }, mediaMap: {} };
    expect(bodyContentCount(headingOnly)).toBe(0);
    expect(emptiesStoredBody({ fields: {}, customSections: {}, mediaMap: {} }, headingOnly)).toBe(false);
  });
});
