// Deleting books and register entries against a real Postgres. Opt-in: set LEV2_TEST_PG_URL to a
// scratch database on this machine (localhost only) with the schema pushed
// (DATABASE_URL=$LEV2_TEST_PG_URL npx prisma db push --skip-generate). Without it the suite is skipped.
// It only creates, reads and deletes rows whose number contains TAG, and removes them afterwards.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

const pg = vi.hoisted(() => {
  const url = process.env.LEV2_TEST_PG_URL || '';
  let host = '';
  try {
    host = new URL(url).hostname;
  } catch {
    host = '';
  }
  const ok = !!url && ['localhost', '127.0.0.1', '::1', '[::1]'].includes(host);
  if (ok) process.env.DATABASE_URL = url;
  return { ok, reason: !url ? 'LEV2_TEST_PG_URL is not set' : ok ? '' : 'LEV2_TEST_PG_URL must point at localhost' };
});
const who = vi.hoisted(() => ({ email: '' }));
const drive = vi.hoisted(() => ({ files: new Set<string>(), fail: false, calls: 0 }));

vi.mock('next-auth', () => ({ getServerSession: async () => ({ user: { email: who.email } }) }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@/lib/drive-drafts', () => ({
  driveDraftsConfigured: () => true,
  saveDraftToDrive: vi.fn(),
  deleteDraftFromDrive: vi.fn(async (n: string) => {
    drive.calls++;
    if (drive.fail) throw new Error('Drive delete failed');
    return drive.files.delete(n);
  }),
  findDraftFileId: vi.fn(),
  loadDraftFromDrive: vi.fn(async () => null),
  listDraftsFromDrive: async () => [],
}));

import { prisma } from '@/lib/prisma';
import { DELETE as DELETE_BOOK } from '@/app/api/drafts/[documentNumber]/route';
import { DELETE as DELETE_ROW } from '@/app/api/register/[id]/route';
import { OWNER_EMAIL } from '@/lib/owner';

if (!pg.ok) console.info(`delete-register-local-pg: skipped (${pg.reason}).`);

const TAG = 'E2E DELREG PG';
const num = (rev: string, job = '9999997') => `MCI\u2013TRT-${job}\u2013${TAG}\u2013PLANT\u2013OMM\u2013REV${rev}`;
const R01 = num('0.1');
const RA = num('A');
const OTHER = num('0.1', '9999997-B');
const ROW_ONLY = num('0.1', '9999997-C');
const DASH = num('0.1', '9999997-D');
const BOOM = num('0.1', '9999997-E');
const SEL1 = num('0.1', '9999997-F');
const SEL2 = num('0.1', '9999997-G');
const KEEP = num('0.1', '9999997-H');
// Middle revision: REV0.1 -> REVA -> REVB on job -I; two predecessors of one number on job -J; two loose books on -K.
const M01 = num('0.1', '9999997-I');
const MA = num('A', '9999997-I');
const MB = num('B', '9999997-I');
const T0 = num('0', '9999997-J');
const T01 = num('0.1', '9999997-J');
const TA = num('A', '9999997-J');
const AMB = num('0.1', '9999997-K');

const book = (n: string) =>
  prisma.omManualDraft.create({ data: { documentNumber: n, ctx: {}, fields: {}, customSections: {}, mediaMap: {}, cover: {}, revisionRows: [] } });
const row = (n: string, baseKey: string, status = 'Current', supersededBy: string | null = null, revision = '0.1') =>
  prisma.documentRegisterEntry.create({
    data: {
      documentNumber: n, baseKey, projectType: 'TRT', projectTypeName: 'TRT', projectNumber: '9999997', client: 'E2E',
      description: 'DELREG', category: 'om', docType: 'OMM', docTypeName: 'OMM', revision, revisionType: 'IFC',
      revisionLabel: 'Rev ' + revision, status, supersededBy,
    },
  });
const mine = { contains: TAG };
const cleanup = async () => {
  await prisma.documentRegisterEntry.deleteMany({ where: { documentNumber: { contains: TAG, mode: 'insensitive' } } });
  await prisma.omManualDraft.deleteMany({ where: { documentNumber: { contains: TAG, mode: 'insensitive' } } });
};
const state = async () => ({
  books: (await prisma.omManualDraft.findMany({ where: { documentNumber: mine }, select: { documentNumber: true } })).map((b) => b.documentNumber).sort(),
  rows: (
    await prisma.documentRegisterEntry.findMany({
      where: { documentNumber: { contains: TAG, mode: 'insensitive' } },
      select: { documentNumber: true, status: true, supersededBy: true },
    })
  )
    .map((r) => `${r.documentNumber} ${r.status}${r.supersededBy ? ' by ' + r.supersededBy : ''}`)
    .sort(),
});
const rowId = async (n: string) => (await prisma.documentRegisterEntry.findUniqueOrThrow({ where: { documentNumber: n } })).id;
const delBook = (n: string) =>
  DELETE_BOOK(new Request('http://x/api/drafts/' + encodeURIComponent(n), { method: 'DELETE' }) as unknown as NextRequest, {
    params: Promise.resolve({ documentNumber: encodeURIComponent(n) }),
  });
const delRow = (id: string) =>
  DELETE_ROW(new Request('http://x/api/register/' + id, { method: 'DELETE' }) as unknown as NextRequest, { params: Promise.resolve({ id }) });
const log = async (step: string) => console.log(`PG ${step}: ${JSON.stringify(await state())}`);

describe.skipIf(!pg.ok)('deleting against a real Postgres', () => {
  beforeAll(async () => {
    await cleanup();
    for (const n of [R01, RA, OTHER, DASH, BOOM, SEL1, SEL2, KEEP]) await book(n);
    await row(R01, 'TRT|9999997|OMM', 'Superseded', RA);
    await row(RA, 'TRT|9999997|OMM');
    await row(OTHER, 'TRT|9999997-B|OMM');
    await row(ROW_ONLY, 'TRT|9999997-C|OMM');
    await row(DASH.replace(/\u2013/g, '-').toLowerCase(), 'TRT|9999997-D|OMM');
    await row(BOOM, 'TRT|9999997-E|OMM');
    await row(SEL1, 'TRT|9999997-F|OMM');
    await row(SEL2, 'TRT|9999997-G|OMM');
    await row(KEEP, 'TRT|9999997-H|OMM');
    for (const n of [M01, MA, MB, T0, T01, TA, AMB, AMB.toLowerCase()]) await book(n);
    await row(M01, 'TRT|9999997-I|OMM', 'Superseded', MA, '0.1');
    await row(MA, 'TRT|9999997-I|OMM', 'Superseded', MB, 'A');
    await row(MB, 'TRT|9999997-I|OMM', 'Current', null, 'B');
    await row(T01, 'TRT|9999997-J|OMM', 'Superseded', TA, '0.1');
    // REV0 is touched last, so a newest-first pick would choose it.
    await row(T0, 'TRT|9999997-J|OMM', 'Superseded', TA, '0');
    await row(TA, 'TRT|9999997-J|OMM', 'Current', null, 'A');
    await log('seeded');
  });
  afterAll(async () => {
    await prisma.$executeRawUnsafe('DROP TRIGGER IF EXISTS lev2_delreg_boom ON "DocumentRegisterEntry"');
    await prisma.$executeRawUnsafe('DROP FUNCTION IF EXISTS lev2_delreg_boom()');
    await cleanup();
    await prisma.$disconnect();
  });
  beforeEach(() => {
    drive.fail = false;
    drive.calls = 0;
    who.email = OWNER_EMAIL;
  });

  it('anyone else gets 403 on a book and on a register entry before anything is written', async () => {
    const before = await state();
    who.email = 'writer@motorcontrols.com';
    drive.files.add(OTHER);
    expect((await delBook(OTHER)).status).toBe(403);
    expect((await delRow(await rowId(OTHER))).status).toBe(403);
    expect(drive.calls).toBe(0);
    expect(drive.files.has(OTHER)).toBe(true);
    expect(await state()).toEqual(before);
    drive.files.delete(OTHER);
    await log('non-owner 403 on book and entry, nothing changed');
  });

  it('deleting the newest revision makes the earlier one Current again', async () => {
    expect((await delBook(RA)).status).toBe(200);
    const s = await state();
    expect(s.books).not.toContain(RA);
    expect(s.books).toContain(R01);
    expect(s.rows).toContain(`${R01} Current`);
    expect(s.rows.some((r) => r.startsWith(RA))).toBe(false);
    await log('owner deleted REVA; REV0.1 Current again');
  });

  it('deleting a middle revision (0.1 -> A -> B, delete A) re-points 0.1 at B in the same transaction', async () => {
    expect((await delBook(MA)).status).toBe(200);
    const s = await state();
    expect(s.books).not.toContain(MA);
    expect(s.rows.some((r) => r.startsWith(MA))).toBe(false);
    expect(s.rows).toContain(`${M01} Superseded by ${MB}`);
    expect(s.rows).toContain(`${MB} Current`);
    expect(s.rows.filter((r) => r.includes(`by ${MA}`))).toEqual([]);
    await log('owner deleted middle REVA; REV0.1 now Superseded by REVB');
  });

  it('two rows superseded by the deleted number: the highest revision becomes Current, the other points at it', async () => {
    expect((await delBook(TA)).status).toBe(200);
    const s = await state();
    expect(s.rows).toContain(`${T01} Current`);
    expect(s.rows).toContain(`${T0} Superseded by ${T01}`);
    await log('owner deleted REVA with two predecessors; REV0.1 Current, REV0 Superseded by REV0.1');
  });

  it('two books matching only loosely: 409 before Drive is touched; nothing deleted', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    drive.files.add(AMB);
    const before = await state();
    const res = await delBook(AMB.replace(/\u2013/g, '-'));
    expect(res.status).toBe(409);
    expect(String((await res.json()).error)).toMatch(/Nothing was deleted/);
    expect(drive.calls).toBe(0);
    expect(drive.files.has(AMB)).toBe(true);
    expect(await state()).toEqual(before);
    drive.files.delete(AMB);
    await log('loose ambiguity refused before Drive; nothing deleted');
  });

  it('Delete on a register entry with a book deletes Drive copy, book and row; the number can be used again', async () => {
    drive.files.add(OTHER);
    expect((await delRow(await rowId(OTHER))).status).toBe(200);
    expect(drive.files.has(OTHER)).toBe(false);
    let s = await state();
    expect(s.books).not.toContain(OTHER);
    expect(s.rows.some((r) => r.startsWith(OTHER))).toBe(false);
    await book(OTHER);
    await row(OTHER, 'TRT|9999997-B|OMM');
    s = await state();
    expect(s.books).toContain(OTHER);
    await log('owner Delete on entry with book; number reused');
  });

  it('Delete on a register entry without a book deletes just that row', async () => {
    const before = (await state()).books;
    expect((await delRow(await rowId(ROW_ONLY))).status).toBe(200);
    const s = await state();
    expect(s.rows.some((r) => r.startsWith(ROW_ONLY))).toBe(false);
    expect(s.books).toEqual(before);
    await log('owner Delete on entry with no book');
  });

  it('a row spelled with other dashes and case goes with its book', async () => {
    expect((await delBook(DASH)).status).toBe(200);
    const s = await state();
    expect(s.books).not.toContain(DASH);
    expect(s.rows.some((r) => r.toUpperCase().startsWith(DASH.replace(/\u2013/g, '-').toUpperCase()))).toBe(false);
    await log('owner deleted en-dash book; hyphen/lowercase row went too');
  });

  it('Delete selected: each selected entry is deleted with its book; the others stay', async () => {
    for (const n of [SEL1, SEL2]) expect((await delRow(await rowId(n))).status).toBe(200);
    const s = await state();
    for (const n of [SEL1, SEL2]) {
      expect(s.books).not.toContain(n);
      expect(s.rows.some((r) => r.startsWith(n))).toBe(false);
    }
    expect(s.books).toContain(KEEP);
    expect(s.rows).toContain(`${KEEP} Current`);
    await log('owner deleted 2 selected entries; unselected stays');
  });

  it('Drive failing: nothing is deleted; once Drive works, the delete goes through', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    drive.files.add(KEEP);
    drive.fail = true;
    const before = await state();
    expect((await delBook(KEEP)).status).toBe(500);
    expect(await state()).toEqual(before);
    expect(drive.files.has(KEEP)).toBe(true);
    await log('Drive failed; nothing deleted');
    drive.fail = false;
    expect((await delBook(KEEP)).status).toBe(200);
    expect((await state()).books).not.toContain(KEEP);
    await log('retry after Drive failure deleted book and row');
  });

  it('a failing row delete rolls the book back; with Drive already gone, trying again finishes it', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await prisma.$executeRawUnsafe(
      `CREATE OR REPLACE FUNCTION lev2_delreg_boom() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'injected row delete failure'; END $$ LANGUAGE plpgsql`
    );
    await prisma.$executeRawUnsafe(
      `CREATE TRIGGER lev2_delreg_boom BEFORE DELETE ON "DocumentRegisterEntry" FOR EACH ROW WHEN (OLD."documentNumber" = '${BOOM}') EXECUTE FUNCTION lev2_delreg_boom()`
    );
    drive.files.add(BOOM);
    expect((await delBook(BOOM)).status).toBe(500);
    expect(drive.files.has(BOOM)).toBe(false);
    let s = await state();
    expect(s.books).toContain(BOOM);
    expect(s.rows).toContain(`${BOOM} Current`);
    await log('row delete failed in the transaction; book and row both kept');
    await prisma.$executeRawUnsafe('DROP TRIGGER lev2_delreg_boom ON "DocumentRegisterEntry"');
    expect((await delBook(BOOM)).status).toBe(200);
    s = await state();
    expect(s.books).not.toContain(BOOM);
    expect(s.rows.some((r) => r.startsWith(BOOM))).toBe(false);
    await log('retry finished the delete');
  });
});
