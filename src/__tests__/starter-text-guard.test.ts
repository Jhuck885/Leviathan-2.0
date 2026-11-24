// Starter-text guard: a save that carries only the book's own template starter text (none of the
// user's text) never replaces a stored book holding the user's text. Same helper on the client and
// the server (POST /api/drafts -> saveBook). Starter text comes from the book's own template
// (initialOmFields / initialOmMedia / selectBookTemplate), never a hard-coded list.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

const store = vi.hoisted(() => ({ rows: new Map<string, Record<string, unknown>>(), writes: 0 }));
const who = vi.hoisted(() => ({ email: '' }));
vi.mock('next-auth', () => ({ getServerSession: async () => ({ user: { email: who.email } }) }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@/lib/prisma', () => ({ isDatabaseConfigured: () => true, prisma: {} }));
vi.mock('@/repositories/implementations/prisma-om-manual-repository', () => ({
  getPrismaOmManualRepository: () => ({
    saveFull: async (p: Record<string, unknown>) => {
      store.writes += 1;
      const now = new Date().toISOString();
      const row = { id: 'r1', createdAt: now, updatedAt: now, ...p };
      store.rows.set(String(p.documentNumber), row);
      return row;
    },
    getFull: async (n: string) => store.rows.get(n) ?? null,
    listSummaries: async () => [],
  }),
}));

import { POST as SAVE_DRAFT } from '@/app/api/drafts/route';
import { saveBook } from '@/lib/draft-cabinet';
import { applyDraftToState, normalizeContext, type LoadedDraft, type OmBuilderContext } from '@/lib/om-builder-model';
import { bodyContentCount, emptiesStoredBody, STARTER_SAVE_CODE, STARTER_SAVE_MESSAGE } from '@/lib/book-body-content';
import { bookStarter, hasNoUserText, startersOverStoredText, userContentCount } from '@/lib/book-starter-content';
import { saveOverlaySubline } from '@/lib/om-save-overlay';
import { localCopyWins } from '@/lib/om-draft-merge';
import { requestStoredReload, takeStoredReload } from '@/lib/om-reload-stored';
import { FAILED_MESSAGES } from '@/lib/om-save-command';
import { wspBlankStoredBook, WSP_BLANK_STORED_CTX } from './fixtures/wsp-blank-stored-shape';
import { OWNER_EMAIL } from '@/lib/owner';

const base = { projectNumber: '9999997', client: 'E2E 9999997', description: 'STARTER GUARD', revision: '0.1', revisionLabel: 'Initial draft for review' };
const num = (pt: string, kind: string) => `MCI\u2013${pt}-9999997\u2013E2E 9999997\u2013STARTER GUARD\u2013${kind}\u2013REV0.1`;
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
  PCN: { ...base, documentNumber: num('PS', 'PCN'), projectType: 'PS', docType: 'PCN', docTypeName: 'Project Change Notification', psTemplateId: 'ps-go-by' },
};

type Body = { documentNumber: string; ctx: OmBuilderContext; fields: Record<string, string>; customSections: Record<string, unknown>; mediaMap: Record<string, unknown>; cover: Record<string, unknown>; revisionRows: unknown[] };

/** What the editor holds for this book after opening `draft` (null: a brand-new book). */
function editorBody(launch: Record<string, unknown>, draft: LoadedDraft | null): Body {
  const parsed = normalizeContext(launch)!;
  const out = { ctx: parsed } as unknown as Body;
  applyDraftToState(parsed, draft, {
    setFields: (v) => (out.fields = v as Record<string, string>),
    setMediaMap: (v) => (out.mediaMap = v as Record<string, unknown>),
    setCustomSections: (v) => (out.customSections = v as Record<string, unknown>),
    setCover: (v) => (out.cover = v as unknown as Record<string, unknown>),
    setRevisionRows: (v) => (out.revisionRows = v as unknown[]),
    setSectionOverrides: () => {},
    setCtx: (v) => (out.ctx = v),
  });
  return JSON.parse(JSON.stringify({ ...out, documentNumber: parsed.documentNumber }));
}

/** The stored book after the user typed their own text into it. */
const withUserText = (b: Body): Body => ({ ...b, fields: { ...b.fields, s1: 'USER TEXT 9999997 typed by the user' } });

describe.each(Object.entries(BOOKS))('%s', (_name, launch) => {
  const fresh = editorBody(launch, null);

  it("a new book's template text is starter text, and it saves (nothing stored, or only starter stored)", () => {
    expect(userContentCount(fresh, bookStarter(fresh))).toBe(0);
    expect(startersOverStoredText(fresh, null)).toBe(false);
    expect(startersOverStoredText(fresh, fresh)).toBe(false);
  });

  it("only starter text over the user's saved text is refused (empty body: the empty guard's case)", () => {
    const stored = withUserText(fresh);
    if (bodyContentCount(fresh) === 0) {
      expect(startersOverStoredText(fresh, stored)).toBe(false);
      expect(emptiesStoredBody(fresh, stored)).toBe(true);
    } else {
      expect(startersOverStoredText(fresh, stored)).toBe(true);
    }
  });

  it('a user who edits one default line has user text: the save goes through', () => {
    const stored = withUserText(fresh);
    const [id, text] = Object.entries(fresh.fields).find(([, v]) => String(v).trim()) || ['s1', ''];
    const edited = { ...fresh, fields: { ...fresh.fields, [id]: text ? text + ' Edited 9999997.' : 'Typed 9999997' } };
    expect(userContentCount(edited, bookStarter(edited, stored))).toBeGreaterThan(0);
    expect(startersOverStoredText(edited, stored)).toBe(false);
  });

  it('reopening the stored book with the user text and saving it is allowed', () => {
    const stored = withUserText(fresh);
    const reopened = editorBody(launch, JSON.parse(JSON.stringify(stored)) as LoadedDraft);
    expect(startersOverStoredText(reopened, stored)).toBe(false);
  });
});

// The repro: a newer empty copy in this browser; the editor filled template defaults (89 -> 27).
describe('regression: newer empty local copy, editor fills defaults (89 -> 27)', () => {
  const stored = { ...wspBlankStoredBook(), documentNumber: WSP_BLANK_STORED_CTX.documentNumber };
  const localEmpty = { ...stored, fields: {}, customSections: {}, mediaMap: {}, savedAt: '2099-01-01T00:00:00.000Z' } as unknown as LoadedDraft;
  const page = editorBody(WSP_BLANK_STORED_CTX, localEmpty);
  const filled = (f: Record<string, unknown>) => Object.values(f).filter((v) => String(v).trim()).length;

  it('the page holds only starter text (27 fields) over 89 user fields', () => {
    expect(filled(stored.fields)).toBe(89);
    expect(filled(page.fields)).toBe(27);
    expect(userContentCount(page, bookStarter(page, stored))).toBe(0);
    expect(startersOverStoredText(page, stored)).toBe(true);
    expect(hasNoUserText(page)).toBe(true);
  });

  it('an empty browser copy no longer opens over the stored book (#226 load rule)', () => {
    expect(localCopyWins({ ...stored, savedAt: '2026-11-24T14:00:00.000Z' } as never, localEmpty as never)).toBe(false);
  });

  it('a newer browser copy holding only that starter text still opens (not empty): this guard refuses its save, and Reload book drops it', () => {
    const starterLocal = { ...page, savedAt: '2099-01-01T00:00:00.000Z' };
    expect(localCopyWins({ ...stored, savedAt: '2026-11-24T14:00:00.000Z' } as never, starterLocal as never)).toBe(true);
    expect(startersOverStoredText(starterLocal, stored)).toBe(true);
    const m = new Map<string, string>();
    const mem = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
    const doc = String(stored.documentNumber);
    m.set('mci_om_draft_' + doc, '{}');
    requestStoredReload(doc, mem);
    expect(takeStoredReload(doc, starterLocal as never, mem, mem)).toBeNull();
    expect(m.has('mci_om_draft_' + doc)).toBe(false);
  });
});

// Server: the same helper in saveBook; the route answers 409 and writes nothing.
const OWNER = OWNER_EMAIL;
const KEY = 'UNNUMBERED-e2e9999997starterguard';
const post = (body: Record<string, unknown>) =>
  SAVE_DRAFT(new Request('http://localhost/api/drafts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) as unknown as NextRequest);
const goBy = () => ({ ...editorBody(BOOKS['PS Go-By'], null), documentNumber: KEY });
const asRow = (b: Body) => ({ id: 'r1', createdAt: '2026-09-14T00:00:00.000Z', updatedAt: '2026-11-24T13:14:06.032Z', status: 'draft', ...b, ctx: { ...b.ctx, documentNumber: KEY } });

describe('save path (POST /api/drafts -> saveBook)', () => {
  beforeEach(() => {
    who.email = OWNER_EMAIL;
    store.rows.clear();
    store.writes = 0;
  });

  it("starter text over the user's text: 409 STARTER_OVER_CONTENT, nothing written", async () => {
    store.rows.set(KEY, asRow(withUserText(goBy())));
    const before = JSON.stringify(store.rows.get(KEY));
    const res = await post({ ...goBy(), ctx: { ...goBy().ctx, documentNumber: KEY } });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: STARTER_SAVE_MESSAGE, code: STARTER_SAVE_CODE });
    expect(store.writes).toBe(0);
    expect(JSON.stringify(store.rows.get(KEY))).toBe(before);
  });

  it('the 89 -> 27 page over the stored WSP book: 409, nothing written', async () => {
    const stored = { ...wspBlankStoredBook(), documentNumber: KEY, ctx: { ...wspBlankStoredBook().ctx, documentNumber: KEY } };
    store.rows.set(KEY, { id: 'r1', createdAt: '2026-09-14T00:00:00.000Z', updatedAt: '2026-11-24T13:14:06.032Z', status: 'draft', ...stored });
    const local = { ...stored, fields: {}, customSections: {}, mediaMap: {}, savedAt: '2099-01-01T00:00:00.000Z' } as unknown as LoadedDraft;
    const page = editorBody({ ...WSP_BLANK_STORED_CTX, documentNumber: KEY }, local);
    const res = await post(page as unknown as Record<string, unknown>);
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe(STARTER_SAVE_CODE);
    expect(store.writes).toBe(0);
  });

  it('a brand-new book saves its template text', async () => {
    await saveBook(OWNER, { ...goBy(), ctx: { ...goBy().ctx, documentNumber: KEY } });
    expect(store.writes).toBe(1);
  });

  it('a stored book with no user text takes starter text', async () => {
    store.rows.set(KEY, asRow(goBy()));
    const res = await post({ ...goBy(), ctx: { ...goBy().ctx, documentNumber: KEY } });
    expect(res.status).toBe(200);
  });

  it('one edited default line is user text and saves', async () => {
    store.rows.set(KEY, asRow(withUserText(goBy())));
    const b = goBy();
    const [id, text] = Object.entries(b.fields).find(([, v]) => String(v).trim())!;
    const res = await post({ ...b, ctx: { ...b.ctx, documentNumber: KEY }, fields: { ...b.fields, [id]: text + ' Edited.' } });
    expect(res.status).toBe(200);
  });

  it('File > Blank document (replaceWithEmpty) still replaces', async () => {
    store.rows.set(KEY, asRow(withUserText(goBy())));
    await saveBook(OWNER, { ...goBy(), ctx: { ...goBy().ctx, documentNumber: KEY }, replaceWithEmpty: true });
    expect(store.writes).toBe(1);
  });
});

describe('the same card as the empty refusal', () => {
  it('has its own message and the Reload book card', () => {
    expect(FAILED_MESSAGES['starter-over-content']).toBe(STARTER_SAVE_MESSAGE);
    expect(saveOverlaySubline({ kind: 'failed', reason: 'starter-over-content' })).toBe(STARTER_SAVE_MESSAGE);
    expect(STARTER_SAVE_MESSAGE).toMatch(/Reload the book to see the saved copy\.$/);
  });
});

describe('client uses the same helper', () => {
  it('OmBuilder pre-checks with startersOverStoredText and maps the server code', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync('src/components/OmBuilder.tsx', 'utf8');
    expect(src).toContain('startersOverStoredText(');
    expect(src).toContain('data.code === STARTER_SAVE_CODE');
  });
});
