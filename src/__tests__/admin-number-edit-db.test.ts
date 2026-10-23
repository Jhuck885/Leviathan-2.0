/**
 * The owner's number edit against a throwaway Postgres. Skipped unless ADMIN_NUMBER_EDIT_TEST_PG_URL
 * points at a disposable local database whose schema came from `prisma db push`
 * (e.g. postgresql://user:pw@127.0.0.1:5432/lev2_renumber?sslmode=disable). Non-local hosts are refused.
 * Every row it writes uses project 9999997/9999974 and the ADMNUM client, and is removed afterwards.
 */
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/drive-drafts', () => ({
  driveDraftsConfigured: () => false,
  findDraftFileId: vi.fn(),
  saveDraftToDrive: vi.fn(),
  deleteDraftFromDrive: vi.fn(),
  listDraftsFromDrive: vi.fn(),
  loadDraftFromDrive: vi.fn(),
}));

const URL_ = process.env.ADMIN_NUMBER_EDIT_TEST_PG_URL;
const local = !!URL_ && /@(127\.0\.0\.1|localhost)(:\d+)?\//.test(URL_);
if (local) process.env.DATABASE_URL = URL_;

const OWNER = 'jhuckabee@motorcontrols.com';
const D = '\u2013';
const OLD = `MCI${D}PS-9999997${D}ADMNUM${D}PLANT${D}OMM${D}REVA`;
const NEW = `MCI${D}PS-9999974${D}ADMNUM${D}PLANT 2${D}OMM${D}REVB`;
const PREV = `MCI${D}PS-9999997${D}ADMNUM${D}PLANT${D}OMM${D}REV0`;

const reg = (documentNumber: string, o: Record<string, unknown> = {}) => ({
  documentNumber,
  baseKey: 'PS|9999997|OMM',
  projectType: 'PS',
  projectTypeName: 'Pump Station',
  projectNumber: '9999997',
  client: 'ADMNUM',
  description: 'PLANT',
  category: 'om',
  docType: 'OMM',
  docTypeName: 'O&M Manual',
  revision: 'A',
  revisionType: 'approval',
  revisionLabel: 'A',
  status: 'Current',
  createdBy: 'writer@example.com',
  ...o,
});

describe.skipIf(!local)('owner number edit (real Postgres)', () => {
  let pg: PrismaClient;
  let editBookNumber: typeof import('@/lib/admin-number-edit-db').editBookNumber;
  let saveBook: typeof import('@/lib/draft-cabinet').saveBookFromEditor;
  let repo: import('@/repositories/implementations/prisma-om-manual-repository').PrismaOmManualRepository;

  const clean = async () => {
    await pg.$executeRawUnsafe(`DELETE FROM "OmManualDraft" WHERE "documentNumber" LIKE '%ADMNUM%' OR "documentNumber" ILIKE '%admnum%'`);
    await pg.$executeRawUnsafe(`DELETE FROM "DocumentRegisterEntry" WHERE "client" ILIKE '%ADMNUM%' OR "documentNumber" ILIKE '%ADMNUM%'`);
  };

  beforeAll(async () => {
    pg = new PrismaClient({ datasources: { db: { url: URL_ } } });
    ({ editBookNumber } = await import('@/lib/admin-number-edit-db'));
    ({ saveBookFromEditor: saveBook } = await import('@/lib/draft-cabinet'));
    const { PrismaOmManualRepository } = await import('@/repositories/implementations/prisma-om-manual-repository');
    repo = new PrismaOmManualRepository();
    await pg.$executeRawUnsafe(`CREATE OR REPLACE FUNCTION admnum_fail() RETURNS trigger AS $$ BEGIN
      IF NEW."documentNumber" LIKE '%FAILME%' THEN RAISE EXCEPTION 'admnum test failure'; END IF; RETURN NEW; END $$ LANGUAGE plpgsql`);
    await pg.$executeRawUnsafe(`DROP TRIGGER IF EXISTS admnum_fail ON "DocumentRegisterEntry"`);
    await pg.$executeRawUnsafe(`CREATE TRIGGER admnum_fail BEFORE UPDATE ON "DocumentRegisterEntry" FOR EACH ROW EXECUTE FUNCTION admnum_fail()`);
  });
  afterAll(async () => {
    await clean();
    await pg.$executeRawUnsafe(`DROP TRIGGER IF EXISTS admnum_fail ON "DocumentRegisterEntry"`);
    await pg.$executeRawUnsafe(`DROP FUNCTION IF EXISTS admnum_fail()`);
    await pg.$disconnect();
    const { prisma } = await import('@/lib/prisma');
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    await clean();
    await pg.omManualDraft.create({
      data: {
        documentNumber: OLD,
        ctx: { documentNumber: OLD, projectType: 'PS', projectNumber: '9999997', client: 'ADMNUM', description: 'PLANT', docType: 'OMM', revision: 'A', revisionLabel: 'A' },
        fields: { s1_2: `Manual ${OLD}.` },
        customSections: {},
        mediaMap: {},
        cover: { documentNumber: OLD, projectTitle: 'Plant' },
        revisionRows: [{ rev: 'A', description: 'Issued for approval' }],
        status: 'issued',
        createdBy: 'writer@example.com',
      },
    });
    await pg.documentRegisterEntry.create({ data: reg(OLD) });
    await pg.documentRegisterEntry.create({ data: reg(PREV, { revision: '0', revisionType: 'review', revisionLabel: '0', status: 'Superseded', supersededBy: OLD }) });
  });

  const book = (n: string) => pg.omManualDraft.findUnique({ where: { documentNumber: n } });
  const row = (n: string) => pg.documentRegisterEntry.findUnique({ where: { documentNumber: n } });

  it('dry run plans the change and writes nothing', async () => {
    const r = await editBookNumber({ from: OLD, to: NEW, email: OWNER, dryRun: true });
    expect(r).toMatchObject({ dryRun: true, registerRows: 1, supersededLinks: 1, textMentions: 1 });
    expect(await book(OLD)).toBeTruthy();
    expect(await book(NEW)).toBeNull();
    expect((await row(PREV))?.supersededBy).toBe(OLD);
  });

  it('moves the book, its register row and the superseded link together, and writes the history entry', async () => {
    const before = await row(OLD);
    const r = await editBookNumber({ from: OLD, to: NEW, email: OWNER, dryRun: false });
    expect(r.dryRun).toBe(false);
    expect(await book(OLD)).toBeNull();
    const b = await book(NEW);
    const ctx = b!.ctx as Record<string, unknown>;
    expect(ctx).toMatchObject({ documentNumber: NEW, projectNumber: '9999974', description: 'PLANT 2', revision: 'B' });
    expect(ctx.numberEdits).toEqual([{ at: expect.any(String), by: OWNER, from: OLD, to: NEW, registerRows: 1 }]);
    expect((b!.cover as Record<string, unknown>).documentNumber).toBe(NEW);
    expect(b!.fields).toEqual({ s1_2: `Manual ${OLD}.` });
    expect(b!.updatedBy).toBe(OWNER);
    expect(b!.status).toBe('issued');
    expect(await row(OLD)).toBeNull();
    const after = await row(NEW);
    expect(after).toMatchObject({ id: before!.id, baseKey: 'PS|9999974|OMM', projectNumber: '9999974', description: 'PLANT 2', revision: 'B', status: 'Current', createdBy: 'writer@example.com' });
    expect(after!.createdAt.toISOString()).toBe(before!.createdAt.toISOString());
    expect((await row(PREV))?.supersededBy).toBe(NEW);
  });

  it('the history entry survives a later builder save that does not carry it (or tries to replace it)', async () => {
    await editBookNumber({ from: OLD, to: NEW, email: OWNER, dryRun: false });
    const b = (await book(NEW))!;
    const base = { documentNumber: NEW, templateId: b.templateId, fields: b.fields, customSections: b.customSections, mediaMap: b.mediaMap, cover: b.cover, revisionRows: b.revisionRows };
    await repo.saveFull({ ...base, ctx: { documentNumber: NEW, projectType: 'PS' } } as never);
    await repo.saveFull({ ...base, ctx: { documentNumber: NEW, numberEdits: [] } } as never);
    const edits = ((await book(NEW))!.ctx as Record<string, unknown>).numberEdits as unknown[];
    expect(edits).toHaveLength(1);
  });

  it('rejects a number already used by another book or register row, loosely (case, dash kind, spaces)', async () => {
    const OTHER = `MCI${D}PS-9999974${D}ADMNUM${D}OTHER${D}OMM${D}REV0`;
    await pg.documentRegisterEntry.create({ data: reg(OTHER, { projectNumber: '9999974', description: 'OTHER' }) });
    await expect(editBookNumber({ from: OLD, to: `  ${OTHER.toLowerCase().replace(/\u2013/g, '-')} `, email: OWNER, dryRun: false })).rejects.toMatchObject({ status: 409, code: 'NUMBER_TAKEN' });
    await pg.omManualDraft.create({ data: { documentNumber: 'MCI-PS-9999974-ADMNUM-BOOK-OMM-REV0', ctx: {}, fields: {}, customSections: {}, mediaMap: {}, cover: {}, revisionRows: [] } });
    await expect(editBookNumber({ from: OLD, to: `MCI${D}ps-9999974${D}admnum${D}book${D}OMM${D}rev0`, email: OWNER, dryRun: true })).rejects.toMatchObject({ status: 409, code: 'NUMBER_TAKEN' });
    expect(await book(OLD)).toBeTruthy();
    expect(await row(OLD)).toBeTruthy();
  });

  it('a stale dialog (book number already changed) fails cleanly; two racing edits leave exactly one', async () => {
    await expect(editBookNumber({ from: OLD + 'X', to: NEW, email: OWNER, dryRun: false })).rejects.toMatchObject({ status: 409, code: 'NUMBER_STALE' });
    const NEW2 = NEW.replace('PLANT 2', 'PLANT 3');
    const results = await Promise.allSettled([
      editBookNumber({ from: OLD, to: NEW, email: OWNER, dryRun: false }),
      editBookNumber({ from: OLD, to: NEW2, email: OWNER, dryRun: false }),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const failed = results.find((r) => r.status === 'rejected') as PromiseRejectedResult;
    expect(failed.reason).toMatchObject({ status: 409, code: 'NUMBER_STALE' });
    const n = await pg.omManualDraft.count({ where: { documentNumber: { in: [OLD, NEW, NEW2] } } });
    expect(n).toBe(1);
  });

  it('rolls everything back when a later step fails', async () => {
    const FAIL = NEW.replace('PLANT 2', 'FAILME');
    await expect(editBookNumber({ from: OLD, to: FAIL, email: OWNER, dryRun: false })).rejects.toBeTruthy();
    const b = await book(OLD);
    expect(b).toBeTruthy();
    expect((b!.ctx as Record<string, unknown>).numberEdits).toBeUndefined();
    expect(await book(FAIL)).toBeNull();
    expect(await row(OLD)).toBeTruthy();
    expect((await row(PREV))?.supersededBy).toBe(OLD);
  });

  it('a book with no register row moves alone', async () => {
    await pg.documentRegisterEntry.delete({ where: { documentNumber: OLD } });
    const r = await editBookNumber({ from: OLD, to: NEW, email: OWNER, dryRun: false });
    expect(r.registerRows).toBe(0);
    expect(await book(NEW)).toBeTruthy();
  });

  it('a stale tab saving under the old number is refused and does not recreate the old book', async () => {
    await editBookNumber({ from: OLD, to: NEW, email: OWNER, dryRun: false });
    const stale = { documentNumber: OLD, ctx: { documentNumber: OLD, projectType: 'PS' }, fields: { s1_2: 'stale tab' } };
    await expect(saveBook('writer@example.com', stale)).rejects.toMatchObject({ code: 'NUMBER_MOVED', from: OLD, to: NEW });
    const hyphen = OLD.replace(/\u2013/g, '-').toLowerCase();
    await expect(saveBook('writer@example.com', { ...stale, documentNumber: hyphen })).rejects.toMatchObject({ code: 'NUMBER_MOVED' });
    expect(await book(OLD)).toBeNull();
    expect(await book(hyphen)).toBeNull();
    expect((await book(NEW))!.fields).toEqual({ s1_2: `Manual ${OLD}.` });
    // Saves to the book's current number, and new books, still work.
    await saveBook('writer@example.com', { documentNumber: NEW, ctx: { documentNumber: NEW }, fields: { s1_2: 'saved' } });
    expect((await book(NEW))!.fields).toEqual({ s1_2: 'saved' });
    const FRESH = `MCI-PS-9999997-ADMNUM-FRESH-OMM-REV0`;
    await saveBook('writer@example.com', { documentNumber: FRESH, ctx: { documentNumber: FRESH }, fields: {} });
    expect(await book(FRESH)).toBeTruthy();
  });

  it('refuses protected books by id and number, and writes nothing', async () => {
    const bookId = (await book(OLD))!.id;
    await pg.omManualDraft.update({ where: { id: bookId }, data: { id: 'cmvgz1fib0000l608bz18teh5' } });
    await expect(editBookNumber({ from: OLD, to: NEW, email: OWNER, dryRun: true })).rejects.toMatchObject({ status: 403, code: 'NUMBER_PROTECTED' });
    expect(await book(OLD)).toBeTruthy();
    await pg.omManualDraft.update({ where: { id: 'cmvgz1fib0000l608bz18teh5' }, data: { id: bookId } });
    const regId = (await row(OLD))!.id;
    await pg.documentRegisterEntry.update({ where: { id: regId }, data: { id: 'cmvfpd9ei0000ia08jkflr9df' } });
    await expect(editBookNumber({ from: OLD, to: NEW, email: OWNER, dryRun: false })).rejects.toMatchObject({ status: 403, code: 'NUMBER_PROTECTED' });
    expect(await book(OLD)).toBeTruthy();
    expect(await book(NEW)).toBeNull();
    await pg.documentRegisterEntry.update({ where: { id: 'cmvfpd9ei0000ia08jkflr9df' }, data: { id: regId } });
    await expect(editBookNumber({ from: 'UNNUMBERED-2vdxj3qspqwlnh8dmgpe', to: NEW, email: OWNER, dryRun: true })).rejects.toMatchObject({ status: 403, code: 'NUMBER_PROTECTED' });
    await expect(editBookNumber({ from: OLD, to: 'MCI-TRT-0562-ADMNUM-OMM-REV0', email: OWNER, dryRun: true })).rejects.toMatchObject({ status: 403, code: 'NUMBER_PROTECTED' });
  });

  it('two books racing to the same number spelled with an en dash and a hyphen: exactly one wins', async () => {
    const OLD2 = OLD.replace('PLANT', 'SECOND');
    await pg.omManualDraft.create({ data: { documentNumber: OLD2, ctx: { documentNumber: OLD2 }, fields: {}, customSections: {}, mediaMap: {}, cover: {}, revisionRows: [] } });
    for (let i = 0; i < 5; i++) {
      const target = `MCI${D}PS-9999974${D}ADMNUM${D}RACE ${i}${D}OMM${D}REV0`;
      const [a, b] = i % 2 ? [OLD, OLD2] : [OLD2, OLD];
      const results = await Promise.allSettled([
        editBookNumber({ from: a, to: target, email: OWNER, dryRun: false }),
        editBookNumber({ from: b, to: target.replace(/\u2013/g, '-'), email: OWNER, dryRun: false }),
      ]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect((results.find((r) => r.status === 'rejected') as PromiseRejectedResult).reason).toMatchObject({ status: 409, code: 'NUMBER_TAKEN' });
      const winner = (results.find((r) => r.status === 'fulfilled') as PromiseFulfilledResult<{ to: string }>).value.to;
      // Put the winner back so the next round races the same two books.
      await editBookNumber({ from: winner, to: winner === target ? a : b, email: OWNER, dryRun: false });
    }
  });

  it('matches white space loosely: a run of spaces or a no-break space counts as one space', async () => {
    const OTHER = `MCI${D}PS-9999974${D}ADMNUM${D}TWO WORDS${D}OMM${D}REV0`;
    await pg.omManualDraft.create({ data: { documentNumber: OTHER, ctx: {}, fields: {}, customSections: {}, mediaMap: {}, cover: {}, revisionRows: [] } });
    await expect(editBookNumber({ from: OLD, to: OTHER.replace('TWO WORDS', 'two \u00a0  words'), email: OWNER, dryRun: true })).rejects.toMatchObject({ status: 409, code: 'NUMBER_TAKEN' });
    expect(await repo.findStoredNumber(OTHER.replace('TWO WORDS', 'TWO   WORDS'))).toBe(OTHER);
  });
});
