import { beforeEach, describe, expect, it, vi } from 'vitest';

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
}));

const OWNER = 'jhuckabee@motorcontrols.com';
const OTHER = 'mwwriter@motorcontrols.com';

vi.mock('@/lib/prisma', () => {
  const omManualDraft = {
    findUnique: async ({ where }: { where: { documentNumber: string } }) => db.rows.get(where.documentNumber) ?? null,
    create: async ({ data }: { data: Record<string, unknown> }) => {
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
    const run = chain.then(() =>
      fn({
        omManualDraft,
        $executeRaw: runRaw,
        $queryRaw: runRaw,
      })
    );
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

import { makeWorkingCopy, publishToMaster } from '@/lib/om-master-ops';
import { MasterLinkError } from '@/lib/om-master-link';
import { createHash } from 'crypto';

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

describe('MasterLinkError shape', () => {
  it('is an Error with status/code', () => {
    const e = new MasterLinkError(409, 'X', 'msg', { workingNumber: 'n' });
    expect(e).toBeInstanceOf(Error);
    expect(e.status).toBe(409);
    expect(e.extra.workingNumber).toBe('n');
  });
});
