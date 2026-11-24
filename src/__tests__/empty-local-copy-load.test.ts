// An empty browser copy never beats a server copy with a body on open, however new it is, so the
// editor never fills template text into an empty page and saves it over the user's book (SG M1:
// WSP Blank 90 -> 12, PS Go-By 90 -> 43). File > Blank document not saved yet still wins.
// One rule (localCopyWins), used by resolveDraftForLoad and by every OmBuilder load decision.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { localCopyWins, resolveDraftForLoad, type DraftLike } from '@/lib/om-draft-merge';
import { applyDraftToState, normalizeContext, type LoadedDraft } from '@/lib/om-builder-model';
import { bodyContentCount } from '@/lib/book-body-content';
import { wspBlankStoredBook, WSP_BLANK_STORED_CTX } from './fixtures/wsp-blank-stored-shape';

const base = { projectNumber: '9999997', client: 'E2E 9999997', description: 'EMPTY LOCAL', revision: '0.1', revisionLabel: 'Initial draft for review' };
const num = (pt: string, kind: string) => `MCI\u2013${pt}-9999997\u2013E2E 9999997\u2013EMPTY LOCAL\u2013${kind}\u2013REV0.1`;
const omm = (projectType: string, extra: Record<string, unknown>) => ({ ...base, documentNumber: num(projectType, 'OMM'), projectType, docType: 'OMM', docTypeName: 'O&M Manual', ...extra });
const wsp = (projectType: string, wspTemplateId: string, extra: Record<string, unknown> = {}) => ({ ...base, documentNumber: num(projectType, 'WSP'), projectType, docType: 'WSP', docTypeName: 'Written Specification', wspTemplateId, ...extra });

// Every builder and book type: WET/TRT, RO, PS, FB, CP, custom (user template), WSP, PCN, MNT.
const BOOKS: Record<string, Record<string, unknown>> = {
  'PS Go-By': omm('PS', { psTemplateId: 'ps-go-by' }),
  'PS Housing Unit': omm('PS', { psTemplateId: 'ps-housing-unit' }),
  'PS WTP': omm('PS', { psTemplateId: 'ps-wtp' }),
  'PS Blank': omm('PS', { psTemplateId: 'blank', blankDocument: true }),
  'CP VMS': omm('CP', { psTemplateId: 'cp-vms-omm' }),
  'TRT PLH Go-By (WET)': omm('TRT', { wetTemplateId: 'plh-goby' }),
  'TRT RO Template': omm('TRT', { wetTemplateId: 'ro-template' }),
  'TRT Blank': omm('TRT', { wetTemplateId: 'blank', blankDocument: true }),
  'MNT (MMF filter)': { ...omm('TRT', { wetTemplateId: 'mmf-filter-maint' }), documentNumber: num('TRT', 'MNT'), docType: 'MNT' },
  'FB O&M': omm('FB', {}),
  'Custom (user template, PS)': omm('PS', { psTemplateId: 'user:e2e9999997' }),
  'WSP Endurance': wsp('PS', 'wsp-endurance'),
  'WSP Blank': wsp('PS', 'wsp-blank', { blankDocument: true }),
  'WSP TRT': wsp('TRT', 'wsp-trt-blank'),
  'WSP CP': wsp('CP', 'wsp-endurance'),
  'PCN (PS)': { ...base, documentNumber: num('PS', 'PCN'), projectType: 'PS', docType: 'PCN', docTypeName: 'Project Change Notification', psTemplateId: 'ps-go-by' },
  'PCN (TRT)': { ...base, documentNumber: num('TRT', 'PCN'), projectType: 'TRT', docType: 'PCN', docTypeName: 'Project Change Notification', wetTemplateId: 'plh-goby' },
};

type Body = { ctx: unknown; fields: Record<string, string>; customSections: Record<string, unknown>; mediaMap: Record<string, unknown> };

/** What the editor holds after opening `draft` for this launch (null: a brand-new book). */
function open(launch: Record<string, unknown>, draft: LoadedDraft | null): Body {
  const parsed = normalizeContext(launch)!;
  const out = { ctx: parsed } as unknown as Body;
  applyDraftToState(parsed, draft, {
    setFields: (v) => (out.fields = v as Record<string, string>),
    setMediaMap: (v) => (out.mediaMap = v as Record<string, unknown>),
    setCustomSections: (v) => (out.customSections = v as Record<string, unknown>),
    setCover: () => {},
    setRevisionRows: () => {},
    setSectionOverrides: () => {},
    setCtx: (v) => (out.ctx = v),
  });
  return JSON.parse(JSON.stringify(out));
}

const SERVER_AT = '2026-11-24T14:00:00.000Z';
const LOCAL_AT = '2026-11-24T15:00:00.000Z'; // the browser copy is newer
const USER = 'USER TEXT 9999997';

/** A full stored book: every field the template has, filled with the user's text. */
function fullServer(launch: Record<string, unknown>) {
  const fresh = open(launch, null);
  const keys = Object.keys(fresh.fields).length ? Object.keys(fresh.fields) : ['s1'];
  const fields = Object.fromEntries(keys.map((k) => [k, `${USER} ${k}`]));
  return { ...fresh, fields, savedAt: SERVER_AT, updatedAt: SERVER_AT } as unknown as DraftLike;
}
const emptyLocalOf = (server: DraftLike) => ({
  ctx: server.ctx,
  fields: Object.fromEntries(Object.keys((server.fields as Record<string, string>) || {}).map((k) => [k, ''])),
  customSections: {},
  mediaMap: {},
  savedAt: LOCAL_AT,
}) as unknown as DraftLike;
const userFields = (b: Body) => Object.values(b.fields).filter((v) => String(v).startsWith(USER)).length;

describe.each(Object.entries(BOOKS))('%s', (_name, launch) => {
  it('a newer empty browser copy and a full server copy: the server copy opens with every item', () => {
    const server = fullServer(launch);
    const local = emptyLocalOf(server);
    expect(localCopyWins(server, local)).toBe(false);
    const opened = open(launch, resolveDraftForLoad(server, local) as LoadedDraft);
    expect(userFields(opened)).toBe(Object.keys(server.fields as object).length);
    expect(bodyContentCount(opened)).toBeGreaterThanOrEqual(bodyContentCount(server));
  });

  it('File > Blank document not saved yet still wins', () => {
    const server = fullServer(launch);
    const local = emptyLocalOf(server);
    expect(localCopyWins(server, local, 0, { blankPending: true })).toBe(true);
    const shown = resolveDraftForLoad(server, local, 0, { blankPending: true });
    expect(Object.values((shown?.fields as Record<string, string>) || {}).filter((v) => v.trim()).length).toBe(0);
  });

  it.each([
    ['an empty table', { fields: {}, mediaMap: { s1: { images: [], tables: [{ id: 't0', headers: [], rows: [] }], alerts: [], hmiPlates: [], pdfs: [] } } }],
    ['a table with blank cells', { fields: {}, mediaMap: { s1: { tables: [{ id: 't1', headers: ['', '<p></p>'], rows: [['&nbsp;', '']] }] } } }],
    ['an added section with no text and no typed title', { fields: {}, customSections: { 3: [{ id: 'c1', sectionNum: '3.9', title: 'Untitled', content: '<p></p>', level: 2 }] } }],
  ])('a newer browser copy holding only %s does not beat the full server copy', (_n, hollow) => {
    const server = fullServer(launch);
    const local = { ...emptyLocalOf(server), ...hollow } as unknown as DraftLike;
    expect(localCopyWins(server, local)).toBe(false);
    const opened = open(launch, resolveDraftForLoad(server, local) as LoadedDraft);
    expect(userFields(opened)).toBe(Object.keys(server.fields as object).length);
  });

  // Zero lost edits: a typed title is the user's work, as text in a field is, so that copy is the newer one.
  it.each([
    ['an added section titled Site Notes', { fields: {}, customSections: { 3: [{ id: 'c1', sectionNum: '3.9', title: 'Site Notes', content: '<p></p>', level: 2 }] } }],
    ['a renamed section', { fields: {}, sectionOverrides: { hidden: [], numbers: {}, titles: { s1_1: 'Site Notes Scope' } } }],
  ])('a newer browser copy holding only %s (typed, no text) wins, so the title is kept', (_n, typed) => {
    const server = fullServer(launch);
    const local = { ...emptyLocalOf(server), ...typed } as unknown as DraftLike;
    expect(localCopyWins(server, local)).toBe(true);
  });

  it('a newer browser copy with text still wins (normal newer-local-wins)', () => {
    const server = fullServer(launch);
    const local = { ...emptyLocalOf(server), fields: { s1: 'Edited here 9999997' } } as unknown as DraftLike;
    expect(localCopyWins(server, local)).toBe(true);
  });
});

describe('the stored WSP Blank book (89 fields) and the defaults-fill repro', () => {
  const stored = { ...wspBlankStoredBook(), savedAt: SERVER_AT, updatedAt: SERVER_AT } as unknown as DraftLike;
  const filled = (f: Record<string, unknown>) => Object.values(f).filter((v) => String(v).trim()).length;

  it.each([
    ['fields all empty strings', (s: DraftLike) => emptyLocalOf(s)],
    ['no fields at all', () => ({ ctx: WSP_BLANK_STORED_CTX, fields: {}, customSections: {}, mediaMap: {}, savedAt: LOCAL_AT }) as unknown as DraftLike],
    ['fields holding only empty markup', (s: DraftLike) => ({ ...emptyLocalOf(s), fields: { s1: '<p></p>', s1_01: '&nbsp;' } }) as unknown as DraftLike],
    ['no fields and a hollow table', () => ({ ctx: WSP_BLANK_STORED_CTX, fields: {}, customSections: {}, mediaMap: { s1: { tables: [{ id: 't0', headers: [], rows: [] }] } }, savedAt: LOCAL_AT }) as unknown as DraftLike],
    ['no fields and an empty added section', () => ({ ctx: WSP_BLANK_STORED_CTX, fields: {}, customSections: { 3: [{ id: 'c1', content: '' }] }, mediaMap: {}, savedAt: LOCAL_AT }) as unknown as DraftLike],
  ])('newer browser copy with %s: the 89 stored fields open, no defaults fill in', (_n, mk) => {
    const opened = open(WSP_BLANK_STORED_CTX, resolveDraftForLoad(stored, mk(stored)) as LoadedDraft);
    expect(filled(opened.fields)).toBe(89);
    expect(filled(opened.fields)).toBe(filled(stored.fields as Record<string, unknown>));
  });

  it('a server copy with no body does not block an empty browser copy', () => {
    const emptyServer = { ...stored, fields: {}, mediaMap: {}, customSections: {} } as unknown as DraftLike;
    expect(localCopyWins(emptyServer, emptyLocalOf(stored))).toBe(true);
  });
});

describe('OmBuilder makes every load decision through the same rule', () => {
  const src = readFileSync('src/components/OmBuilder.tsx', 'utf8');
  it('passes the pending-Blank flag to localCopyWins and resolveDraftForLoad, and reuses one result', () => {
    expect(src).toContain('const pick = { blankPending: blankPendingRef.current };');
    expect(src).toContain('localCopyWins(serverDraft, localDraft, shift, pick)');
    expect(src).toContain('resolveDraftForLoad(serverDraft, localDraft, shift, pick)');
    expect(src.match(/localCopyWins\(/g)?.length).toBe(1);
    expect(src.match(/resolveDraftForLoad\(/g)?.length).toBe(1);
  });
  it('sync-on-open (unsent browser changes) uses the same result: an empty browser copy is never sent', () => {
    expect(src).toMatch(/!master &&\s*localWins &&/);
  });
});
