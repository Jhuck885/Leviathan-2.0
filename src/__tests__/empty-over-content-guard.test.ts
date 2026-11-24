// An empty book body is never saved over a stored book that has one, on the one save path every
// builder uses (POST /api/drafts -> saveBook). File > Blank document's own Save Draft is the one
// deliberate replace.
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
import { bodyContentCount, emptiesStoredBody, EMPTY_SAVE_CODE, EMPTY_SAVE_MESSAGE } from '@/lib/book-body-content';
import { wspBlankStoredBook } from './fixtures/wsp-blank-stored-shape';
import { OWNER_EMAIL } from '@/lib/owner';

const OWNER = OWNER_EMAIL;
const KEY = 'UNNUMBERED-e2e9999997emptyguard';
const stored = () => ({ ...wspBlankStoredBook(), documentNumber: KEY, ctx: { ...wspBlankStoredBook().ctx, documentNumber: KEY } });
const emptyPage = (extra: Record<string, unknown> = {}) => ({
  documentNumber: KEY,
  ctx: { documentNumber: KEY, projectType: 'PS', docType: 'WSP', wspTemplateId: 'wsp-blank', blankDocument: true },
  // What an editor that opened empty sends: every template field blank, default cover.
  fields: Object.fromEntries(Object.keys(wspBlankStoredBook().fields).map((k) => [k, ''])),
  customSections: {},
  mediaMap: { s1: { images: [], tables: [], alerts: [], hmiPlates: [], pdfs: [] } },
  cover: { bannerTitle: 'TITLE' },
  revisionRows: [],
  ...extra,
});
const post = (body: Record<string, unknown>) =>
  SAVE_DRAFT(new Request('http://localhost/api/drafts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) as unknown as NextRequest);

beforeEach(() => {
  who.email = OWNER_EMAIL;
  store.rows.clear();
  store.rows.set(KEY, { id: 'r1', createdAt: '2026-09-14T00:00:00.000Z', updatedAt: '2026-11-24T13:14:06.032Z', status: 'draft', ...stored() });
  store.writes = 0;
});

describe('bodyContentCount / emptiesStoredBody', () => {
  it('counts filled fields, added sections and media items; not the cover', () => {
    expect(bodyContentCount(wspBlankStoredBook())).toBe(89 + 1);
    expect(bodyContentCount(emptyPage())).toBe(0);
    expect(bodyContentCount({ customSections: { 3: [{ id: 'c1' }] } })).toBe(1);
    expect(bodyContentCount(null)).toBe(0);
  });
  it('empties only when the incoming body is empty and the stored one is not', () => {
    expect(emptiesStoredBody(emptyPage(), wspBlankStoredBook())).toBe(true);
    expect(emptiesStoredBody(emptyPage(), null)).toBe(false);
    expect(emptiesStoredBody(emptyPage(), emptyPage())).toBe(false);
    expect(emptiesStoredBody({ fields: { s1: 'one line' } }, wspBlankStoredBook())).toBe(false);
  });
});

describe('save path refuses an empty page over a stored book', () => {
  it('POST /api/drafts answers 409 EMPTY_OVER_CONTENT and writes nothing', async () => {
    const before = JSON.stringify(store.rows.get(KEY));
    const res = await post(emptyPage());
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: EMPTY_SAVE_MESSAGE, code: EMPTY_SAVE_CODE });
    expect(store.writes).toBe(0);
    expect(JSON.stringify(store.rows.get(KEY))).toBe(before);
  });

  it('a save with body text still saves', async () => {
    const res = await post(emptyPage({ fields: { s1: 'Edited text' } }));
    expect(res.status).toBe(200);
    expect(store.writes).toBe(1);
  });

  it('File > Blank document (replaceWithEmpty) replaces it, and the flag is not stored', async () => {
    await saveBook(OWNER, emptyPage({ replaceWithEmpty: true }));
    expect(store.writes).toBe(1);
    const row = store.rows.get(KEY)!;
    expect(bodyContentCount(row)).toBe(0);
    expect('replaceWithEmpty' in row).toBe(false);
  });

  it('a new book (nothing stored) saves even when empty', async () => {
    store.rows.clear();
    await saveBook(OWNER, emptyPage());
    expect(store.writes).toBe(1);
  });
});
