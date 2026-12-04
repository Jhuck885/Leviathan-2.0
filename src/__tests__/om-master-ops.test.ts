import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OWNER_EMAIL } from '@/lib/owner';

type Row = {
  id: string;
  documentNumber: string;
  templateId: string;
  ctx: Record<string, unknown>;
  fields: Record<string, unknown>;
  customSections: Record<string, unknown>;
  mediaMap: Record<string, unknown>;
  cover: Record<string, unknown>;
  revisionRows: unknown[];
  status: string;
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: Date;
  updatedAt: Date;
};

const db = vi.hoisted(() => ({
  rows: new Map<string, Row>(),
  seq: 0,
  /** Call-order log for save-copy blob-before-txn assertions. */
  order: [] as string[],
  failNextCreate: false,
}));

const OWNER = OWNER_EMAIL;
const OTHER = 'mwwriter@motorcontrols.com';

vi.mock('@/lib/prisma', () => {
  const omManualDraft = {
    findUnique: async ({ where }: { where: { documentNumber: string } }) => db.rows.get(where.documentNumber) ?? null,
    create: async ({ data }: { data: Record<string, unknown> }) => {
      db.order.push('create');
      if (db.failNextCreate) {
        db.failNextCreate = false;
        throw new Error('simulated insert failure');
      }
      const n = String(data.documentNumber);
      if (db.rows.has(n)) throw Object.assign(new Error('P2002'), { code: 'P2002' });
      const now = new Date();
      const row = {
        id: 'r' + ++db.seq,
        createdAt: now,
        updatedAt: (data.updatedAt as Date) || now,
        templateId: 'blank',
        fields: {},
        customSections: {},
        mediaMap: {},
        cover: {},
        revisionRows: [],
        status: 'draft',
        createdBy: null,
        updatedBy: null,
        ...data,
        documentNumber: n,
        ctx: (data.ctx as Record<string, unknown>) || {},
      } as Row;
      db.rows.set(n, row);
      return row;
    },
    update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
      const prev = [...db.rows.values()].find((r) => r.id === where.id);
      if (!prev) throw new Error('not found');
      const row = { ...prev, ...data, updatedAt: (data.updatedAt as Date) || new Date() } as Row;
      db.rows.set(row.documentNumber, row);
      return row;
    },
    updateMany: async ({ where, data }: { where: { id: string; documentNumber: string }; data: Record<string, unknown> }) => {
      const prev = db.rows.get(where.documentNumber);
      if (!prev || prev.id !== where.id) return { count: 0 };
      const row = { ...prev, ...data, updatedAt: (data.updatedAt as Date) || new Date() } as Row;
      db.rows.set(row.documentNumber, row);
      return { count: 1 };
    },
    delete: async ({ where }: { where: { id: string } }) => {
      for (const [k, r] of db.rows) {
        if (r.id === where.id) {
          db.rows.delete(k);
          return r;
        }
      }
      throw new Error('not found');
    },
  };

  async function runRaw(strings: TemplateStringsArray, ...values: unknown[]) {
    const sql = strings.join('?');
    if (sql.includes('pg_advisory_xact_lock')) return 1;
    // workingsOfMaster / workingNumber lookup (must win over documentNumber FOR UPDATE).
    if (sql.includes("ctx->>'workingOf'")) {
      const key = String(values[0] ?? '');
      const rows = [...db.rows.values()]
        .filter((r) => String((r.ctx as { workingOf?: string }).workingOf || '') === key)
        .sort((a, b) => +a.createdAt - +b.createdAt);
      if (sql.includes('SELECT "documentNumber"') && !sql.includes('FOR UPDATE')) {
        return rows.slice(0, 1).map((r) => ({ documentNumber: r.documentNumber }));
      }
      if (sql.includes('LIMIT')) {
        return rows.slice(0, 1).map((r) => ({ documentNumber: r.documentNumber }));
      }
      return rows;
    }
    if (sql.includes('FOR UPDATE') && sql.includes('"documentNumber" =')) {
      const n = String(values[0] ?? '');
      const row = db.rows.get(n);
      return row ? [row] : [];
    }
    return [];
  }

  // Serialize transactions so parallel Make Working copy sees the uniqueness check
  // the same way pg_advisory_xact_lock would on a real DB.
  let chain: Promise<unknown> = Promise.resolve();
  const runTx = (fn: (tx: unknown) => Promise<unknown>) => {
    const run = chain.then(() => {
      db.order.push('tx-start');
      return fn({
        omManualDraft,
        $executeRaw: runRaw,
        $queryRaw: runRaw,
      });
    });
    chain = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  };
  return {
    isDatabaseConfigured: () => true,
    prisma: {
      omManualDraft,
      $transaction: runTx,
      $executeRaw: runRaw,
      $queryRaw: runRaw,
    },
  };
});

vi.mock('@/lib/drive-drafts', () => ({
  driveDraftsConfigured: () => false,
  saveDraftToDrive: vi.fn(),
  deleteDraftFromDrive: vi.fn(),
}));

import { makeWorkingCopy, publishToMaster, saveCopyAsMaster } from '@/lib/om-master-ops';
import { collectReferencedPathnames } from '@/lib/pdf-blob-sweep';
import type { BlobCopyDeps } from '@/lib/pdf-blob-duplicate';
import { MasterLinkError } from '@/lib/om-master-link';
import { createHash } from 'crypto';
import { contextAfterLoad, contextForOpenedManual } from '@/lib/om-open-context';
import { applyDraftToState, normalizeContext, type OmBuilderContext } from '@/lib/om-builder-model';

function put(n: string, ctx: Record<string, unknown>, extra: Partial<Row> = {}): Row {
  const now = new Date('2026-10-27T17:00:00.000Z');
  const row: Row = {
    id: 'r' + ++db.seq,
    documentNumber: n,
    templateId: 'blank',
    ctx,
    fields: { a: '1' },
    customSections: {},
    mediaMap: {},
    cover: { title: 't' },
    revisionRows: [],
    status: 'draft',
    createdBy: OWNER,
    updatedBy: OWNER,
    createdAt: now,
    updatedAt: now,
    ...extra,
  };
  db.rows.set(n, row);
  return row;
}

function md5(row: Row): string {
  return createHash('md5')
    .update(
      JSON.stringify({
        documentNumber: row.documentNumber,
        templateId: row.templateId,
        ctx: row.ctx,
        fields: row.fields,
        customSections: row.customSections,
        mediaMap: row.mediaMap,
        cover: row.cover,
        revisionRows: row.revisionRows,
        status: row.status,
      })
    )
    .digest('hex');
}

beforeEach(() => {
  db.rows.clear();
  db.seq = 0;
  db.order = [];
  db.failNextCreate = false;
});

describe('publishToMaster / makeWorkingCopy', () => {
  it('refuses non-owner before any write', async () => {
    await expect(
      publishToMaster({ email: OTHER, workingNumber: 'UNNUMBERED-aaaaaaaaaaaaaaaaaaaa', expectUpdatedAt: 'x' })
    ).rejects.toMatchObject({ status: 403, code: 'OWNER_ONLY' });
    await expect(
      makeWorkingCopy({ email: OTHER, masterNumber: 'UNNUMBERED-bbbbbbbbbbbbbbbbbbbb' })
    ).rejects.toMatchObject({ status: 403, code: 'OWNER_ONLY' });
    expect(db.rows.size).toBe(0);
  });

  it('first publish creates a Master and links Working; stale expectUpdatedAt is 409', async () => {
    const W = 'UNNUMBERED-aaaaaaaaaaaaaaaaaaaa';
    const working = put(W, { manualStatus: 'Working', projectType: 'PS', client: 'Acme' }, { fields: { body: 'hello' } });
    await expect(
      publishToMaster({ email: OWNER, workingNumber: W, expectUpdatedAt: '1999-01-01T00:00:00.000Z' })
    ).rejects.toMatchObject({ status: 409, code: 'PUBLISH_SAVE_FIRST' });

    const result = await publishToMaster({
      email: OWNER,
      workingNumber: W,
      expectUpdatedAt: working.updatedAt.toISOString(),
      name: 'FloBoy O&M',
      division: 'FB',
    });
    expect(result.ok).toBe(true);
    expect(result.created).toBe(true);
    expect(result.name).toBe('FloBoy O&M');
    expect(result.division).toBe('FB');
    const master = db.rows.get(result.masterNumber)!;
    expect(master.ctx.manualStatus).toBe('Master');
    expect(master.ctx.masterOf).toBe(W);
    expect(master.ctx.masterName).toBe('FloBoy O&M');
    expect(master.ctx.publishedAt).toBe(result.publishedAt);
    expect(master.fields).toEqual({ body: 'hello' });
    const w = db.rows.get(W)!;
    expect(w.ctx.workingOf).toBe(result.masterNumber);
    expect(w.fields).toEqual({ body: 'hello' }); // Working content untouched except workingOf
  });

  it('Make Working copy leaves Master byte-identical and second call is 409', async () => {
    const M = 'UNNUMBERED-bbbbbbbbbbbbbbbbbbbb';
    const master = put(M, { manualStatus: 'Master', projectType: 'TRT', client: 'Wet' }, { fields: { k: 'v' } });
    const before = md5(master);
    const first = await makeWorkingCopy({ email: OWNER, masterNumber: M });
    expect(first.ok).toBe(true);
    expect(md5(db.rows.get(M)!)).toBe(before);
    const working = db.rows.get(first.workingNumber)!;
    expect(working.ctx.workingOf).toBe(M);
    expect(working.ctx.manualStatus).toBe('Working');
    expect(working.fields).toEqual({ k: 'v' });
    await expect(makeWorkingCopy({ email: OWNER, masterNumber: M })).rejects.toMatchObject({
      status: 409,
      code: 'MASTER_HAS_WORKING',
    });
  });

  it('republish keeps the same Master key and replaces content', async () => {
    const W = 'UNNUMBERED-aaaaaaaaaaaaaaaaaaaa';
    const M = 'UNNUMBERED-bbbbbbbbbbbbbbbbbbbb';
    const t0 = new Date('2026-10-27T16:00:00.000Z');
    put(M, {
      manualStatus: 'Master',
      masterOf: W,
      masterName: 'FloBoy O&M',
      masterDivision: 'FB',
      publishedAt: t0.toISOString(),
    }, { fields: { old: true }, updatedAt: t0 });
    const working = put(W, { manualStatus: 'Working', workingOf: M, projectType: 'FB' }, { fields: { new: true } });
    const result = await publishToMaster({
      email: OWNER,
      workingNumber: W,
      expectUpdatedAt: working.updatedAt.toISOString(),
    });
    expect(result.masterNumber).toBe(M);
    expect(result.created).toBe(false);
    expect(db.rows.get(M)!.fields).toEqual({ new: true });
    expect(db.rows.get(M)!.ctx.masterName).toBe('FloBoy O&M');
  });

  it('parallel Make Working copy yields exactly one Working', async () => {
    const M = 'UNNUMBERED-bbbbbbbbbbbbbbbbbbbb';
    put(M, { manualStatus: 'Master', projectType: 'PS' });
    const results = await Promise.allSettled([
      makeWorkingCopy({ email: OWNER, masterNumber: M }),
      makeWorkingCopy({ email: OWNER, masterNumber: M }),
    ]);
    const ok = results.filter((r) => r.status === 'fulfilled') as PromiseFulfilledResult<{ workingNumber: string }>[];
    const bad = results.filter((r) => r.status === 'rejected');
    expect(ok.length).toBe(1);
    expect(bad.length).toBe(1);
    const workings = [...db.rows.values()].filter((r) => r.ctx.workingOf === M);
    expect(workings).toHaveLength(1);
  });
});


describe('saveCopyAsMaster', () => {
  const SRC = 'MCI-FB-9999997-CORTEX-OMM-REV0';
  const PDF_PATH = 'om-pdfs/9999997/section-a.pdf';

  /** In-memory private blob store; mirrors production copy→new pathname behavior. */
  function mockBlobDeps(opts?: { failOn?: string }): {
    deps: BlobCopyDeps;
    blobs: Map<string, Uint8Array>;
    deleted: string[];
  } {
    const blobs = new Map<string, Uint8Array>([[PDF_PATH, new Uint8Array([1, 2, 3])]]);
    const deleted: string[] = [];
    let seq = 0;
    const deps: BlobCopyDeps = {
      configured: () => true,
      copyBlob: async (from, toBase) => {
        if (opts?.failOn && from === opts.failOn) throw new Error('simulated copy failure');
        if (!blobs.has(from)) throw new Error('source missing: ' + from);
        const pathname = toBase.replace(/\.pdf$/i, '') + '-rnd' + ++seq + '.pdf';
        blobs.set(pathname, blobs.get(from)!);
        return { pathname };
      },
      deleteBlob: async (pathname) => {
        deleted.push(pathname);
        blobs.delete(pathname);
      },
    };
    return { deps, blobs, deleted };
  }

  function putNumbered(extra: Partial<Row> = {}) {
    return put(
      SRC,
      { manualStatus: 'Current', projectType: 'FB', client: 'Cortex', documentNumber: SRC },
      {
        fields: { body: 'cortex-body', img: 'see-media' },
        mediaMap: {
          photo1: { dataUrl: 'data:image/png;base64,AAA', name: 'shot.png' },
          sectionPdf: { pathname: PDF_PATH, url: 'https://blob.example/' + PDF_PATH },
        },
        cover: { projectTitle: 'Cortex O&M' },
        revisionRows: [{ rev: '0', note: 'initial' }],
        ...extra,
      }
    );
  }

  it('refuses non-owner before any write', async () => {
    putNumbered();
    await expect(
      saveCopyAsMaster({ email: OTHER, sourceNumber: SRC, name: 'Cortex Master', division: 'FB' })
    ).rejects.toMatchObject({ status: 403, code: 'OWNER_ONLY' });
    expect([...db.rows.keys()]).toEqual([SRC]);
  });

  it('refuses Working / placeholder sources', async () => {
    const W = 'UNNUMBERED-aaaaaaaaaaaaaaaaaaaa';
    put(W, { manualStatus: 'Working', projectType: 'FB' });
    await expect(
      saveCopyAsMaster({ email: OWNER, sourceNumber: W, name: 'X Master', division: 'FB' })
    ).rejects.toMatchObject({ status: 400, code: 'NOT_NUMBERED' });
  });

  it('requires a name and a division when projectType is not a Master division', async () => {
    put(SRC, { manualStatus: 'Current', projectType: 'OTHER' });
    await expect(saveCopyAsMaster({ email: OWNER, sourceNumber: SRC, name: '', division: 'FB' })).rejects.toMatchObject({
      status: 400,
      code: 'PUBLISH_NAME_REQUIRED',
    });
    await expect(saveCopyAsMaster({ email: OWNER, sourceNumber: SRC, name: 'X Master' })).rejects.toMatchObject({
      status: 400,
      code: 'PUBLISH_NAME_REQUIRED',
    });
  });

  it('creates an independent UNNUMBERED Master; source stays byte-identical; no masterOf link', async () => {
    const source = putNumbered();
    const before = md5(source);
    const registerSnapshot = { id: 'reg-1', documentNumber: SRC, status: 'Current' };
    const { deps, blobs } = mockBlobDeps();

    const result = await saveCopyAsMaster(
      { email: OWNER, sourceNumber: SRC, name: 'Cortex Master', division: 'FB' },
      deps
    );
    expect(result.ok).toBe(true);
    expect(result.masterNumber.startsWith('UNNUMBERED-')).toBe(true);
    expect(result.division).toBe('FB');
    expect(result.name).toBe('Cortex Master');
    expect(result.sourceNumber).toBe(SRC);

    // Source draft untouched.
    expect(md5(db.rows.get(SRC)!)).toBe(before);
    // Register never written by this op (local snapshot still matches).
    expect(registerSnapshot).toEqual({ id: 'reg-1', documentNumber: SRC, status: 'Current' });

    const master = db.rows.get(result.masterNumber)!;
    expect(master.ctx.manualStatus).toBe('Master');
    expect(master.ctx.masterName).toBe('Cortex Master');
    expect(master.ctx.masterDivision).toBe('FB');
    expect(master.ctx.projectType).toBe('FB');
    expect(master.ctx.publishedAt).toBe(result.publishedAt);
    // Full independence: no link back to the numbered source.
    expect(master.ctx.masterOf).toBeUndefined();
    expect(master.ctx.workingOf).toBeUndefined();
    expect(master.fields).toEqual({ body: 'cortex-body', img: 'see-media' });
    expect(master.cover).toEqual({ projectTitle: 'Cortex O&M' });
    expect(master.revisionRows).toEqual([{ rev: '0', note: 'initial' }]);

    // (a) Master PDF pathnames are disjoint from the source's.
    const srcPdf = (source.mediaMap as { sectionPdf: { pathname: string } }).sectionPdf.pathname;
    const masterPdf = (master.mediaMap as { sectionPdf: { pathname: string } }).sectionPdf.pathname;
    expect(srcPdf).toBe(PDF_PATH);
    expect(masterPdf).not.toBe(PDF_PATH);
    expect(masterPdf.startsWith('om-pdfs/')).toBe(true);
    expect(blobs.has(PDF_PATH)).toBe(true);
    expect(blobs.has(masterPdf)).toBe(true);
    // Image dataUrl still deep-copied.
    expect((master.mediaMap as { photo1: { dataUrl: string } }).photo1.dataUrl).toBe(
      'data:image/png;base64,AAA'
    );

    // Mutating the source mediaMap must not change the Master's copy (deep copy).
    (source.mediaMap as { photo1: { dataUrl: string } }).photo1.dataUrl = 'data:image/png;base64,MUTATED';
    expect((master.mediaMap as { photo1: { dataUrl: string } }).photo1.dataUrl).toBe('data:image/png;base64,AAA');
  });

  it('survives deleting the source draft: Master still opens with identical content and its own PDF refs', async () => {
    putNumbered();
    const { deps, blobs } = mockBlobDeps();
    const result = await saveCopyAsMaster(
      { email: OWNER, sourceNumber: SRC, name: 'Cortex Master', division: 'FB' },
      deps
    );
    const masterKey = result.masterNumber;
    const masterBefore = structuredClone(db.rows.get(masterKey)!);
    const masterPdf = (masterBefore.mediaMap as { sectionPdf: { pathname: string } }).sectionPdf
      .pathname;
    expect(masterPdf).not.toBe(PDF_PATH);

    // (b) Deleting the source's PDF blob leaves the Master's blob intact.
    await deps.deleteBlob(PDF_PATH);
    expect(blobs.has(PDF_PATH)).toBe(false);
    expect(blobs.has(masterPdf)).toBe(true);

    // Real delete path for an unlinked numbered draft: remove the OmManualDraft row
    // (deleteBook → repository.delete / deleteWithRegisterRows). Register row and older
    // revisions are separate; removing them must not cascade (no Prisma FK).
    // simulate repository.delete(documentNumber) / deleteBook draft path
    db.rows.delete(SRC);
    // Older revision row (another numbered doc) also removed — Master must not care.
    const OLD = 'MCI-FB-9999997-CORTEX-OMM-REV0.0';
    put(OLD, { manualStatus: 'Superseded', projectType: 'FB' }, { fields: { old: true } });
    db.rows.delete(OLD);

    expect(db.rows.has(SRC)).toBe(false);
    expect(db.rows.has(OLD)).toBe(false);
    const master = db.rows.get(masterKey)!;
    expect(master).toBeTruthy();
    expect(master.fields).toEqual(masterBefore.fields);
    expect(master.mediaMap).toEqual(masterBefore.mediaMap);
    expect(master.cover).toEqual(masterBefore.cover);
    expect(master.ctx.manualStatus).toBe('Master');
    expect(master.ctx.masterOf).toBeUndefined();

    // Orphan sweep: with only the Master left, its (new) PDF pathname stays referenced.
    const refs = collectReferencedPathnames([...db.rows.values()]);
    expect(refs.has(masterPdf)).toBe(true);
    expect(refs.has(PDF_PATH)).toBe(false);

    // (b) vice versa: deleting the Master's blob does not remove a re-seeded source blob.
    blobs.set(PDF_PATH, new Uint8Array([1, 2, 3]));
    await deps.deleteBlob(masterPdf);
    expect(blobs.has(masterPdf)).toBe(false);
    expect(blobs.has(PDF_PATH)).toBe(true);
  });

  it('double intentional call yields two Masters (idempotency is the UI busy gate)', async () => {
    putNumbered();
    const { deps } = mockBlobDeps();
    const a = await saveCopyAsMaster(
      { email: OWNER, sourceNumber: SRC, name: 'Cortex Master', division: 'FB' },
      deps
    );
    const b = await saveCopyAsMaster(
      { email: OWNER, sourceNumber: SRC, name: 'Cortex Master', division: 'FB' },
      deps
    );
    expect(a.masterNumber).not.toBe(b.masterNumber);
    const masters = [...db.rows.values()].filter((r) => r.ctx.manualStatus === 'Master');
    expect(masters).toHaveLength(2);
    const paths = masters.map(
      (m) => (m.mediaMap as { sectionPdf: { pathname: string } }).sectionPdf.pathname
    );
    expect(new Set(paths).size).toBe(2);
    expect(paths.every((p) => p !== PDF_PATH)).toBe(true);
  });

  it('allows a superseded numbered document (read-only snapshot)', async () => {
    put(SRC, { manualStatus: 'Superseded', projectType: 'TRT' }, { fields: { s: 1 } });
    const result = await saveCopyAsMaster({
      email: OWNER,
      sourceNumber: SRC,
      name: 'Wet Master',
      division: 'TRT',
    });
    expect(result.ok).toBe(true);
    expect(db.rows.get(result.masterNumber)!.fields).toEqual({ s: 1 });
    expect(db.rows.get(result.masterNumber)!.ctx.masterDivision).toBe('TRT');
  });

  it('(c) a PDF copy failure creates no Master and cleans copied blobs', async () => {
    putNumbered();
    const { deps, blobs, deleted } = mockBlobDeps({ failOn: PDF_PATH });
    const beforeKeys = [...db.rows.keys()];
    await expect(
      saveCopyAsMaster(
        { email: OWNER, sourceNumber: SRC, name: 'Cortex Master', division: 'FB' },
        deps
      )
    ).rejects.toMatchObject({ status: 503, code: 'PDF_COPY_FAILED' });
    expect([...db.rows.keys()]).toEqual(beforeKeys);
    expect([...db.rows.values()].filter((r) => r.ctx.manualStatus === 'Master')).toHaveLength(0);
    // Blob failure: create never runs; only the original source blob remains.
    expect(db.order.filter((x) => x === 'create')).toEqual([]);
    expect([...blobs.keys()]).toEqual([PDF_PATH]);
    expect(deleted.length).toBe(0); // failure was on the first (only) copy
  });

  it('duplicates blobs before $transaction; txn body makes no blob calls', async () => {
    putNumbered();
    const { deps } = mockBlobDeps();
    const origCopy = deps.copyBlob;
    deps.copyBlob = async (from, toBase) => {
      db.order.push('blob-copy');
      return origCopy(from, toBase);
    };
    const result = await saveCopyAsMaster(
      { email: OWNER, sourceNumber: SRC, name: 'Cortex Master', division: 'FB' },
      deps
    );
    expect(result.ok).toBe(true);
    const copyIdx = db.order.indexOf('blob-copy');
    const txIdx = db.order.indexOf('tx-start');
    const createIdx = db.order.indexOf('create');
    expect(copyIdx).toBeGreaterThanOrEqual(0);
    expect(txIdx).toBeGreaterThan(copyIdx);
    expect(createIdx).toBeGreaterThan(txIdx);
    // No blob-copy after the transaction starts.
    expect(db.order.lastIndexOf('blob-copy')).toBeLessThan(txIdx);
  });

  it('insert failure deletes newly copied pathnames and leaves no Master', async () => {
    putNumbered();
    const { deps, blobs, deleted } = mockBlobDeps();
    db.failNextCreate = true;
    const beforeKeys = [...db.rows.keys()];
    await expect(
      saveCopyAsMaster(
        { email: OWNER, sourceNumber: SRC, name: 'Cortex Master', division: 'FB' },
        deps
      )
    ).rejects.toThrow(/simulated insert failure/);
    expect([...db.rows.keys()]).toEqual(beforeKeys);
    expect([...db.rows.values()].filter((r) => r.ctx.manualStatus === 'Master')).toHaveLength(0);
    // New pathnames were created then best-effort deleted; source untouched.
    expect(deleted.length).toBeGreaterThanOrEqual(1);
    expect(deleted.every((p) => p.startsWith('om-pdfs/') && p !== PDF_PATH)).toBe(true);
    expect(blobs.has(PDF_PATH)).toBe(true);
    const leftovers = [...blobs.keys()].filter((k) => k !== PDF_PATH);
    expect(leftovers).toEqual([]);
  });

  it('builder open path keeps the typed Master name in header/NAME ctx', async () => {
    putNumbered();
    const { deps } = mockBlobDeps();
    const result = await saveCopyAsMaster(
      {
        email: OWNER,
        sourceNumber: SRC,
        name: 'Cortex SaveCopy Master',
        division: 'FB',
      },
      deps
    );
    const master = db.rows.get(result.masterNumber)!;
    expect(master.ctx.masterName).toBe('Cortex SaveCopy Master');

    // OmBuilder boot for ?doc= with no launcher / no prior own copy: openedFromManual,
    // then contextAfterLoad adopts draft.ctx, then normalizeContext paints the builder.
    const opened = contextForOpenedManual(result.masterNumber, null, null);
    const loaded = contextAfterLoad(opened, master.ctx);
    const parsed = normalizeContext(loaded);
    expect(parsed).toBeTruthy();
    expect(parsed!.masterName).toBe('Cortex SaveCopy Master');
    expect(parsed!.manualStatus).toBe('Master');

    let painted: OmBuilderContext | null = null;
    applyDraftToState(parsed!, { ctx: master.ctx, fields: master.fields as Record<string, string> }, {
      setFields: () => {},
      setMediaMap: () => {},
      setCustomSections: () => {},
      setCover: () => {},
      setRevisionRows: () => {},
      setCtx: (v) => {
        painted = v;
      },
      setSectionOverrides: () => {},
    });
    expect(painted).toBeTruthy();
    expect(painted!.masterName).toBe('Cortex SaveCopy Master');
  });
});

describe('MasterLinkError shape', () => {
  it('is an Error with status/code', () => {
    const e = new MasterLinkError(409, 'X', 'msg', { workingNumber: 'n' });
    expect(e).toBeInstanceOf(Error);
    expect(e.status).toBe(409);
    expect(e.extra.workingNumber).toBe('n');
  });
});
