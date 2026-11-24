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
    expect(bodyContentCount({ customSections: { 3: [{ id: 'c1', content: 'Added text 9999997' }] } })).toBe(1);
    expect(bodyContentCount(null)).toBe(0);
  });
  it('empties only when the incoming body is empty and the stored one is not', () => {
    expect(emptiesStoredBody(emptyPage(), wspBlankStoredBook())).toBe(true);
    expect(emptiesStoredBody(emptyPage(), null)).toBe(false);
    expect(emptiesStoredBody(emptyPage(), emptyPage())).toBe(false);
    expect(emptiesStoredBody({ fields: { s1: 'one line' } }, wspBlankStoredBook())).toBe(false);
  });
});

// Hollow leftovers: an empty grid or an added section with no text is not book content (SG M1).
const HOLLOW_TABLES = [
  { id: 't0', headers: [], rows: [] },
  { id: 't1', headers: ['', '<p></p>'], rows: [['', '&nbsp;'], ['<br>', ' ']] },
];
const hollowPage = () =>
  emptyPage({
    fields: {},
    customSections: { 3: [{ id: 'c1', sectionNum: '3.9', title: '', content: '<p>&nbsp;</p>', level: 2 }] },
    mediaMap: { s1: { images: [], tables: HOLLOW_TABLES, alerts: [], hmiPlates: [], pdfs: [] } },
  });

describe('hollow tables and added sections', () => {
  it('a table counts only when a header or cell has text (or a cell has a picture); an added section only when its text does', () => {
    expect(bodyContentCount(hollowPage())).toBe(0);
    const media = (tables: unknown[]) => ({ mediaMap: { s1: { tables } } });
    expect(bodyContentCount(media([{ headers: ['Pump'], rows: [] }]))).toBe(1);
    expect(bodyContentCount(media([{ headers: ['', ''], rows: [['', '<b>7.5 HP</b>']] }]))).toBe(1);
    expect(bodyContentCount(media([{ headers: [''], rows: [['']], cellImages: [['data:image/png;base64,AAAA']] }]))).toBe(1);
    expect(bodyContentCount({ customSections: { 3: [{ id: 'c1', content: '' }, { id: 'c2', content: 'Typed 9999997' }] } })).toBe(1);
    expect(emptiesStoredBody(hollowPage(), stored())).toBe(true);
  });

  it('the save path refuses a hollow page over the stored book: 409, nothing written', async () => {
    const before = JSON.stringify(store.rows.get(KEY));
    const res = await post(hollowPage());
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe(EMPTY_SAVE_CODE);
    expect(store.writes).toBe(0);
    expect(JSON.stringify(store.rows.get(KEY))).toBe(before);
  });
});

describe('a table cell picture counts only when it is a picture', () => {
  it("image data URLs, app image paths and http(s) image URLs count; blanks, stray text and other schemes do not", () => {
    const withCell = (img: string) => bodyContentCount({ mediaMap: { s1: { tables: [{ headers: [''], rows: [['']], cellImages: [[img]] }] } } });
    expect(withCell('data:image/png;base64,iVBORw0KGgo=')).toBe(1);
    expect(withCell('/branding/mci-logo.png')).toBe(1);
    expect(withCell('https://example.blob.vercel-storage.com/cells/pump.png')).toBe(1);
    for (const junk of ['', '   ', 'not-an-image', 'about:blank', 'javascript:alert(1)', 'data:text/plain;base64,AAAA', 'https://']) {
      expect(withCell(junk), junk).toBe(0);
    }
  });
});

describe('draftHasPayload follows the same content rule (one rule for open and save)', () => {
  it('empty leftovers are not work; text boxes and PDFs are; a filled cover still is', async () => {
    const { draftHasPayload } = await import('@/lib/om-builder-model');
    const d = (x: Record<string, unknown>) => draftHasPayload(x as never);
    expect(d({ fields: { s1: '<p></p>' } })).toBe(false);
    expect(d({ mediaMap: { s1: { tables: [{ headers: [], rows: [] }] } } })).toBe(false);
    expect(d({ customSections: { 3: [{ id: 'c1', content: '' }] } })).toBe(false);
    expect(d({ mediaMap: { s1: { tables: [{ headers: [''], rows: [['']], cellImages: [['about:blank']] }] } } })).toBe(false);
    expect(d({ fields: { s1: 'Text 9999997' } })).toBe(true);
    expect(d({ mediaMap: { s1: { textBoxes: [{ id: 'tb0', content: 'Box 9999997' }] } } })).toBe(true);
    expect(d({ mediaMap: { s1: { pdfs: [{ id: 'p1' }] } } })).toBe(true);
    expect(d({ cover: { projectTitle: 'Plant 9999997' } })).toBe(true);
  });
});

describe("text a user typed with '<' and '>' is text", () => {
  it("'<>' and 'a < b > c' count; real tags, comments and &nbsp; do not", () => {
    const f = (v: string) => bodyContentCount({ fields: { s1: v } });
    expect(f('<>')).toBe(1);
    expect(f('<p><></p>')).toBe(1);
    expect(f('flow < 5 GPM > 2 GPM')).toBe(1);
    expect(f('<p></p>')).toBe(0);
    expect(f('<br/>')).toBe(0);
    expect(f('<p class="x">&nbsp;</p>')).toBe(0);
    expect(f('<!-- note -->')).toBe(0);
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

// A text box is book content: the same helper decides on the client (OmBuilder) and the server (saveBook).
const boxOnly = (content: string, legacy = false) => ({
  documentNumber: KEY,
  ctx: { documentNumber: KEY, projectType: 'PS', docType: 'OMM', psTemplateId: 'blank', blankDocument: true },
  fields: { s1: '', s1_01: '' },
  customSections: {},
  mediaMap: {
    s1: legacy
      ? { textBox: { id: 'tb0', content, align: 'left', border: true } }
      : { textBoxes: [{ id: 'tb0', content, align: 'left', border: true }, { id: 'tb1', content: '  ', align: 'left', border: true }] },
  },
  cover: {},
  revisionRows: [],
});

describe('text boxes count as book content', () => {
  it('a text box with text counts (list and legacy single box); a blank one does not', () => {
    expect(bodyContentCount(boxOnly('Box text 9999997'))).toBe(1);
    expect(bodyContentCount(boxOnly('Box text 9999997', true))).toBe(1);
    expect(bodyContentCount(boxOnly('   '))).toBe(0);
    expect(bodyContentCount(boxOnly('<p>&nbsp;</p>'))).toBe(0);
    expect(emptiesStoredBody(emptyPage(), boxOnly('Box text 9999997'))).toBe(true);
    expect(emptiesStoredBody(emptyPage(), boxOnly('Box text 9999997', true))).toBe(true);
  });

  it('fields are read as text the same way: empty markup is no text', () => {
    const page = (fields: Record<string, string>) => ({ fields, customSections: {}, mediaMap: {} });
    expect(bodyContentCount(page({ s1: '<p></p>', s1_01: '<p>&nbsp;</p>', s2: '\u00a0' }))).toBe(0);
    expect(bodyContentCount(page({ s1: '<p>Pump 9999997</p>' }))).toBe(1);
    expect(emptiesStoredBody(page({ s1: '<p><br></p>' }), page({ s1: 'Stored 9999997' }))).toBe(true);
  });

  it('a stored book whose only content is a text box is protected: 409, nothing written', async () => {
    for (const legacy of [false, true]) {
      store.rows.set(KEY, { id: 'r1', createdAt: '2026-09-14T00:00:00.000Z', updatedAt: '2026-11-24T13:14:06.032Z', status: 'draft', ...boxOnly('Box text 9999997', legacy) });
      store.writes = 0;
      const before = JSON.stringify(store.rows.get(KEY));
      const res = await post(emptyPage());
      expect(res.status).toBe(409);
      expect((await res.json()).code).toBe(EMPTY_SAVE_CODE);
      expect(store.writes).toBe(0);
      expect(JSON.stringify(store.rows.get(KEY))).toBe(before);
    }
  });

  it('fields cleared but the text box kept: the save goes through (no 409)', async () => {
    for (const legacy of [false, true]) {
      store.writes = 0;
      const res = await post(boxOnly('Box text 9999997', legacy));
      expect(res.status).toBe(200);
      expect(store.writes).toBe(1);
      expect(bodyContentCount(store.rows.get(KEY))).toBe(1);
    }
  });

  it('the client refusal does not keep the empty page, and points to Reload book', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync('src/components/OmBuilder.tsx', 'utf8');
    const at = src.indexOf('emptiesStoredBody(');
    const block = src.slice(at, src.indexOf("reason: 'empty-over-content'", at));
    expect(block).not.toContain('persistLocalNow(');
    expect(EMPTY_SAVE_MESSAGE).toBe('Not saved: this page shows no book text, but the saved copy has text, so it was not replaced. Reload the book to see the saved copy.');
  });
});
