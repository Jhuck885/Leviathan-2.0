import { spawnSync } from 'node:child_process';
import { mkdtempSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REGISTER_COLUMNS, checkRegisterRow, normalizeRow, type RegisterRow } from '@/lib/register-import/check';
import { buildPlan, rowsHash, serializePlan, sha256, type PlanInput, type Rulings } from '@/lib/register-import/plan';
import { isolationFor } from '@/lib/register-import/prisma-runner';
import {
  ApplyRefusedError,
  applyPlan,
  checkBackupFile,
  checkFreshPlanReadOnly,
  INSERT_REGISTER_SQL,
  parseRegisterCopy,
  LOCK_REGISTER_SQL,
  postCommitProblems,
  SELECT_BOOK_NUMBERS_SQL,
  SELECT_REGISTER_SQL,
  VERIFY_INSERTED_SQL,
  type SqlTx,
  type TxRunner,
} from '@/lib/register-import/apply';
import { poolerSafeUrl, redact } from '@/lib/register-import/db-url';
import { renderReport } from '@/lib/register-import/report';

const EN = '\u2013';

function mk(o: Partial<RegisterRow> = {}): RegisterRow {
  return {
    id: 'lev1a',
    documentNumber: 'MCI-PS-9999997-ACME-PLANT-OMM-REV0',
    baseKey: 'PS|9999997|OMM',
    projectType: 'PS',
    projectTypeName: 'Pump Station',
    projectNumber: '9999997',
    client: 'ACME',
    description: 'PLANT',
    category: 'om',
    docType: 'OMM',
    docTypeName: 'O&M Manual',
    revision: '0',
    revisionType: 'review',
    revisionLabel: '0',
    status: 'Current',
    supersededBy: null,
    createdBy: 'writer@example.com',
    createdAt: '2026-08-01T12:00:00.123Z',
    updatedAt: '2026-08-02T13:00:00.456Z',
    ...o,
  };
}

const rev = (n: string, o: Partial<RegisterRow> = {}) =>
  mk({ id: `lev1-r${n}`, documentNumber: `MCI-PS-9999997-ACME-PLANT-OMM-REV${n}`, revision: n, revisionLabel: n, ...o });

function plan(lev1: RegisterRow[], lev2: RegisterRow[] = [], extra: Partial<PlanInput> = {}) {
  const books = [...lev1, ...lev2].map((r) => r.documentNumber);
  return buildPlan({ lev1, lev2, lev2BookNumbers: books, ...extra });
}
const item = (p: ReturnType<typeof plan>, id: string) => p.items.find((i) => i.id === id)!;

describe('row checker (Lev2 number functions)', () => {
  it('accepts a clean MCI row and a clean PCN row', () => {
    expect(checkRegisterRow(mk())).toEqual({ invalid: [], warnings: [] });
    const pcn = mk({ documentNumber: 'PCN-12', docType: 'PCN', docTypeName: 'Project Change Notification', baseKey: 'ENG|12|PCN', projectType: 'ENG', projectTypeName: 'Engineering', projectNumber: '12', category: 'eng' });
    expect(checkRegisterRow(pcn).invalid).toEqual([]);
  });

  it('flags a division mismatch (number type differs from projectType)', () => {
    const r = mk({ projectType: 'TRT', projectTypeName: 'Treatment', baseKey: 'TRT|9999997|OMM' });
    expect(checkRegisterRow(r).invalid).toContain('division-mismatch');
  });

  it('flags a malformed PCN both ways, and a legacy en-dash PCN only as a warning', () => {
    expect(checkRegisterRow(mk({ docType: 'PCN', baseKey: 'PS|9999997|PCN' })).invalid).toContain('malformed-pcn');
    expect(checkRegisterRow(mk({ documentNumber: 'PCN-7' })).invalid).toContain('malformed-pcn');
    const legacy = mk({ documentNumber: `PCN${EN}7`, docType: 'PCN', docTypeName: 'Project Change Notification', baseKey: 'PS|9999997|PCN' });
    const c = checkRegisterRow(legacy);
    expect(c.invalid).not.toContain('malformed-pcn');
    expect(c.warnings).toContain('pcn-legacy-dash');
  });

  it('flags baseKey and revision mismatches, placeholders, templates, unknown type and status', () => {
    expect(checkRegisterRow(mk({ baseKey: 'PS|1|OMM' })).invalid).toContain('basekey-mismatch');
    expect(checkRegisterRow(mk({ revision: '1' })).invalid).toContain('revision-mismatch');
    expect(checkRegisterRow(mk({ documentNumber: 'UNNUMBERED-aaaaaaaaaaaaaaaaaaaa' })).invalid).toContain('placeholder-number');
    expect(checkRegisterRow(mk({ documentNumber: 'TEMPLATE::x' })).invalid).toContain('template-key');
    expect(checkRegisterRow(mk({ projectType: 'XX' })).invalid).toContain('unknown-project-type');
    expect(checkRegisterRow(mk({ status: 'Draft' })).invalid).toContain('unknown-status');
  });

  it('reads en-dash generator numbers and the Lev2 short form', () => {
    const en = mk({ documentNumber: `MCI${EN}PS-9999997${EN}ACME${EN}PLANT${EN}OMM${EN}REV0` });
    expect(checkRegisterRow(en).invalid).toEqual([]);
    expect(checkRegisterRow(mk({ documentNumber: 'MCI-PS-9999997-OMM-REV0' })).invalid).toEqual([]);
    expect(checkRegisterRow(mk({ documentNumber: 'OLD-FORMAT-1' })).warnings).toContain('unrevisable-in-lev2');
  });

  it('accepts a valid FP-CTX row and still flags a real baseKey mismatch', () => {
    const fb = mk({
      documentNumber: 'FP-CTX-9999997-OMM-REV0.1',
      baseKey: 'FB|CTX|9999997|OMM',
      projectType: 'FB',
      projectTypeName: 'FloBoy',
      projectNumber: '9999997',
      client: '',
      description: '',
      revision: '0.1',
      revisionLabel: 'Draft 1 – IFR',
    });
    expect(checkRegisterRow(fb).invalid).toEqual([]);
    // Same number but baseKey rebuilt without the station (the old check bug).
    expect(checkRegisterRow({ ...fb, baseKey: 'FB|9999997|OMM' }).invalid).toContain('basekey-mismatch');
    // Wrong station in the stored baseKey.
    expect(checkRegisterRow({ ...fb, baseKey: 'FB|ZZZ|9999997|OMM' }).invalid).toContain('basekey-mismatch');
  });

  it('normalizeRow keeps exact values and turns Dates into ISO ms', () => {
    const r = normalizeRow({ ...mk(), createdAt: new Date('2026-08-01T12:00:00.123Z'), client: ' ACME ' });
    expect(r.createdAt).toBe('2026-08-01T12:00:00.123Z');
    expect(r.client).toBe(' ACME ');
  });
});

describe('planner flags', () => {
  it('clean row -> INSERT with every column and the original timestamps', () => {
    const p = plan([mk()]);
    expect(item(p, 'lev1a').disposition).toBe('INSERT');
    expect(item(p, 'lev1a').row).toEqual(mk());
  });

  it('en-dash twin and case twin of a Lev2 number -> CONFLICT loose-twin', () => {
    const lev2 = mk({ id: 'lev2x', status: 'Superseded', supersededBy: 'X' });
    const en = mk({ documentNumber: `MCI${EN}PS-9999997-ACME-PLANT-OMM-REV0`, status: 'Superseded', supersededBy: 'X' });
    expect(item(plan([en], [lev2]), 'lev1a')).toMatchObject({ disposition: 'CONFLICT', reasons: expect.arrayContaining(['loose-twin']) });
    const lower = mk({ documentNumber: 'mci-ps-9999997-acme-plant-omm-rev0', status: 'Superseded', supersededBy: 'X' });
    expect(item(plan([lower], [lev2]), 'lev1a').reasons).toContain('loose-twin');
  });

  it('twins inside Lev1 are flagged on both rows', () => {
    const a = mk({ id: 'a' });
    const b = mk({ id: 'b', documentNumber: `MCI-PS-9999997-ACME-PLANT-OMM${EN}REV0` });
    const p = plan([a, b]);
    expect(item(p, 'a').reasons).toContain('loose-twin');
    expect(item(p, 'b').reasons).toContain('loose-twin');
  });

  it('a number that exists in Lev2 under another id -> CONFLICT number-clash', () => {
    const p = plan([mk()], [mk({ id: 'lev2other' })]);
    expect(item(p, 'lev1a')).toMatchObject({ disposition: 'CONFLICT', reasons: expect.arrayContaining(['number-clash']) });
  });

  it('same id, different content -> CONFLICT; same id, same content -> SKIP_IDENTICAL', () => {
    expect(item(plan([mk()], [mk({ client: 'OTHER' })]), 'lev1a')).toMatchObject({ disposition: 'CONFLICT', reasons: ['id-content-mismatch'] });
    expect(item(plan([mk()], [mk({ updatedAt: '2026-08-02T13:00:00.457Z' })]), 'lev1a').disposition).toBe('CONFLICT');
    expect(item(plan([mk()], [mk()]), 'lev1a').disposition).toBe('SKIP_IDENTICAL');
  });

  it('more than one Current per doc: Lev1 vs Lev2 and within Lev1', () => {
    const lev2Current = rev('1', { id: 'lev2-r1' });
    expect(item(plan([rev('0')], [lev2Current]), 'lev1-r0').reasons).toContain('multiple-current');
    const p = plan([rev('0'), rev('1')]);
    expect(item(p, 'lev1-r0').disposition).toBe('CONFLICT');
    expect(item(p, 'lev1-r1').reasons).toEqual(['multiple-current']);
  });

  it('broken supersededBy: dangling, missing, on a Current row, other document, cycle, not imported', () => {
    const dangling = plan([rev('0', { status: 'Superseded', supersededBy: 'MCI-PS-9999997-ACME-PLANT-OMM-REV9' })]);
    expect(item(dangling, 'lev1-r0').warnings).toContain('successor-dangling');
    expect(item(plan([rev('0', { status: 'Superseded' })]), 'lev1-r0').warnings).toContain('superseded-without-successor');
    const cur = plan([rev('0', { supersededBy: 'MCI-PS-9999997-ACME-PLANT-OMM-REV9' })]);
    expect(item(cur, 'lev1-r0').warnings).toContain('current-with-successor');
    const other = mk({ id: 'o', documentNumber: 'MCI-PS-9999998-ACME-PLANT-OMM-REV0', projectNumber: '9999998', baseKey: 'PS|9999998|OMM' });
    const p2 = plan([rev('0', { status: 'Superseded', supersededBy: other.documentNumber }), other]);
    expect(item(p2, 'lev1-r0').warnings).toContain('successor-other-document');
    const a = rev('0', { status: 'Superseded', supersededBy: rev('1').documentNumber });
    const b = rev('1', { status: 'Superseded', supersededBy: rev('0').documentNumber });
    expect(item(plan([a, b]), 'lev1-r0').warnings).toContain('successor-cycle');
    const blockedNext = rev('1', { projectType: 'TRT', projectTypeName: 'Treatment' });
    const p3 = plan([rev('0', { status: 'Superseded', supersededBy: blockedNext.documentNumber }), blockedNext]);
    expect(item(p3, 'lev1-r0').warnings).toContain('successor-not-imported');
  });

  it('chains are preserved exactly: status and supersededBy pass through untouched', () => {
    const chain = [
      rev('0', { status: 'Superseded', supersededBy: rev('1').documentNumber }),
      rev('1', { status: 'Superseded', supersededBy: `MCI${EN}PS-9999997${EN}ACME${EN}PLANT${EN}OMM${EN}REV2` }),
      mk({ id: 'lev1-r2', documentNumber: `MCI${EN}PS-9999997${EN}ACME${EN}PLANT${EN}OMM${EN}REV2`, revision: '2', revisionLabel: '2' }),
    ];
    const p = plan(chain);
    expect(p.summary).toMatchObject({ INSERT: 3, CONFLICT: 0, INVALID: 0, warnings: 0 });
    for (const r of chain) expect(item(p, r.id).row).toEqual(r);
  });

  it('flags rows with no Lev2 book (warning only)', () => {
    const p = buildPlan({ lev1: [mk()], lev2: [], lev2BookNumbers: [] });
    expect(item(p, 'lev1a')).toMatchObject({ disposition: 'INSERT', warnings: ['no-lev2-book'] });
  });
});

describe('protected items are skipped and reported, never written', () => {
  const cases: [string, Partial<RegisterRow>][] = [
    ['register row id', { id: 'cmvfpd9ei0000ia08jkflr9df' }],
    ['WET-free placeholder', { documentNumber: 'UNNUMBERED-2vdxj3qspqwlnh8dmgpe' }],
    ['placeholder, loose case', { documentNumber: 'unnumbered-2VDXJ3QSPQWLNH8DMGPE' }],
    ['prod WET master key', { documentNumber: 'UNNUMBERED-cnztfb3wvftg6ete7ccg' }],
    ['0000562 book, en dash', { documentNumber: `MCI${EN}TRT-0000562${EN}MCI${EN}X${EN}OMM${EN}REV0`, projectType: 'TRT', projectNumber: '0000562', baseKey: 'TRT|0000562|OMM' }],
    ['0562 number', { documentNumber: 'MCI-TRT-0562-OMM-REV0' }],
    ['row superseded by the 0562 book', { supersededBy: 'MCI-TRT-0000562-OMM-REV1', status: 'Superseded' }],
  ];
  for (const [name, o] of cases) {
    it(name, () => {
      const p = plan([mk(o)]);
      const it0 = p.items[0];
      expect(it0.disposition).toBe('SKIP_PROTECTED');
      expect(it0.row).toBeNull();
      expect(p.summary.INSERT).toBe(0);
    });
  }

  it('a protected row that also exists in Lev2 with other content is still only skipped', () => {
    const p = plan([mk({ id: 'cmvfpd9ei0000ia08jkflr9df' })], [mk({ id: 'cmvfpd9ei0000ia08jkflr9df', client: 'Z' })]);
    expect(p.items[0]).toMatchObject({ disposition: 'SKIP_PROTECTED', reasons: ['protected-id'] });
  });

  it('does not over-match: 5620 and 15621 are not the 0562 book', () => {
    expect(plan([mk({ documentNumber: 'MCI-PS-5620-OMM-REV0', projectNumber: '5620', baseKey: 'PS|5620|OMM' })]).items[0].disposition).not.toBe('SKIP_PROTECTED');
  });
});

describe('rulings and re-runs', () => {
  it('re-run against Lev2 holding the same rows is all SKIP_IDENTICAL and flags a same-DB suspicion', () => {
    const rows = [rev('0', { status: 'Superseded', supersededBy: rev('1').documentNumber }), rev('1')];
    const p = plan(rows, rows);
    expect(p.summary).toMatchObject({ INSERT: 0, SKIP_IDENTICAL: 2 });
    expect(p.sameDatabaseSuspected).toBe(true);
  });

  it('skip ruling resolves a two-Current clash for the other row; insert ruling only for rulable reasons', () => {
    const rulings: Rulings = { 'lev1-r0': 'skip' };
    const p = plan([rev('0'), rev('1')], [], { rulings });
    expect(item(p, 'lev1-r0').disposition).toBe('SKIP_RULED');
    expect(item(p, 'lev1-r1').disposition).toBe('INSERT');
    const div = mk({ projectType: 'TRT', projectTypeName: 'Treatment', baseKey: 'TRT|9999997|OMM' });
    expect(item(plan([div], [], { rulings: { lev1a: 'insert' } }), 'lev1a')).toMatchObject({ disposition: 'INSERT', ruling: 'insert' });
    const clash = plan([mk()], [mk({ id: 'lev2other' })], { rulings: { lev1a: 'insert' } });
    expect(item(clash, 'lev1a').disposition).toBe('CONFLICT');
  });

  it('serializes deterministically', () => {
    const a = serializePlan(plan([rev('1'), rev('0', { status: 'Superseded', supersededBy: rev('1').documentNumber })]));
    const b = serializePlan(plan([rev('0', { status: 'Superseded', supersededBy: rev('1').documentNumber }), rev('1')]));
    expect(a).toBe(b);
  });
});

/** In-memory Lev2 that records every statement and commits or rolls back like Postgres. */
class FakeLev2 implements TxRunner {
  log: string[] = [];
  committed: RegisterRow[];
  constructor(
    rows: RegisterRow[],
    public books: string[],
    public failOnInsert = -1,
    public verifyOffset = 0
  ) {
    this.committed = [...rows];
  }
  async transaction<T>(fn: (tx: SqlTx) => Promise<T>, opts: { readOnly: boolean; lockFirst?: string }): Promise<T> {
    this.log.push(opts.lockFirst ? 'BEGIN READ COMMITTED' : opts.readOnly ? 'BEGIN READ ONLY' : 'BEGIN SERIALIZABLE');
    if (opts.lockFirst) this.log.push(opts.lockFirst);
    const pending: RegisterRow[] = [];
    let inserts = 0;
    const tx: SqlTx = {
      query: async <R,>(sql: string, params: unknown[] = []) => {
        this.log.push(sql);
        if (sql === SELECT_REGISTER_SQL) return [...this.committed, ...pending] as R[];
        if (sql === SELECT_BOOK_NUMBERS_SQL) return this.books.map((documentNumber) => ({ documentNumber })) as R[];
        if (sql === VERIFY_INSERTED_SQL) {
          const ids = params[0] as string[];
          return [{ n: [...this.committed, ...pending].filter((r) => ids.includes(r.id)).length + this.verifyOffset }] as R[];
        }
        throw new Error(`unexpected query ${sql}`);
      },
      execute: async (sql: string, params: unknown[] = []) => {
        this.log.push(sql);
        if (opts.readOnly) throw new Error('read-only transaction');
        if (inserts++ === this.failOnInsert) throw new Error('simulated failure mid-transaction');
        const row = Object.fromEntries(REGISTER_COLUMNS.map((c, i) => [c, params[i]])) as unknown as RegisterRow;
        if ([...this.committed, ...pending].some((r) => r.id === row.id || r.documentNumber === row.documentNumber)) throw new Error('unique violation');
        pending.push(row);
        return 1;
      },
    };
    try {
      const out = await fn(tx);
      this.committed.push(...pending);
      this.log.push('COMMIT');
      return out;
    } catch (e) {
      this.log.push('ROLLBACK');
      throw e;
    }
  }
}

function reviewed(lev1: RegisterRow[], lev2: RegisterRow[], books: string[], rulings: Rulings = {}) {
  const bytes = serializePlan(buildPlan({ lev1, lev2, lev2BookNumbers: books, rulings }));
  return { bytes, sha: sha256(bytes) };
}

describe('apply: insert-only, one transaction, plan-hash gate', () => {
  const lev1 = [rev('0', { status: 'Superseded', supersededBy: rev('1').documentNumber }), rev('1')];
  const lev2Existing = [mk({ id: 'lev2-keep', documentNumber: 'MCI-CP-9999997-OMM-REV0', projectType: 'CP', projectTypeName: 'Control Panel', baseKey: 'CP|9999997|OMM' })];
  const books = [...lev1, ...lev2Existing].map((r) => r.documentNumber);

  it('inserts exactly the INSERT rows, in one transaction, with only SELECT and INSERT statements', async () => {
    const db = new FakeLev2(lev2Existing, books);
    const { bytes, sha } = reviewed(lev1, lev2Existing, books);
    const res = await applyPlan({ reviewedPlanBytes: bytes, planSha: sha, lev1Rows: lev1, lev2: db });
    expect(res.insertedIds).toEqual(['lev1-r0', 'lev1-r1']);
    expect(db.log[0]).toBe('BEGIN READ COMMITTED');
    // The table lock is the first statement, before the snapshot-taking SELECT.
    expect(db.log[1]).toBe(LOCK_REGISTER_SQL);
    expect(LOCK_REGISTER_SQL).toBe('LOCK TABLE "DocumentRegisterEntry" IN SHARE ROW EXCLUSIVE MODE');
    expect(db.log.filter((s) => s.startsWith('LOCK'))).toHaveLength(1);
    expect(db.log.at(-1)).toBe('COMMIT');
    expect(db.log.filter((s) => s.startsWith('BEGIN'))).toHaveLength(1);
    const stmts = db.log.slice(2, -1);
    for (const s of stmts) {
      expect(s).toMatch(/^(SELECT|INSERT) /);
      expect(s).not.toMatch(/\b(UPDATE|DELETE|TRUNCATE|DROP|ALTER|MERGE|UPSERT)\b|ON CONFLICT/i);
    }
    expect(stmts.filter((s) => s === INSERT_REGISTER_SQL)).toHaveLength(2);
    // Existing Lev2 rows untouched; ids, timestamps, status and chain kept exactly.
    expect(db.committed[0]).toEqual(lev2Existing[0]);
    expect(db.committed.slice(1)).toEqual(lev1);
  });

  it('the INSERT statement names every column, has no ON CONFLICT, and stores timestamps as UTC', () => {
    expect(INSERT_REGISTER_SQL.startsWith('INSERT INTO "DocumentRegisterEntry" (')).toBe(true);
    for (const c of REGISTER_COLUMNS) expect(INSERT_REGISTER_SQL).toContain(`"${c}"`);
    expect(INSERT_REGISTER_SQL).toContain("($18::timestamptz AT TIME ZONE 'UTC')");
    expect(INSERT_REGISTER_SQL).not.toMatch(/ON CONFLICT|\bUPDATE\b|\bDELETE\b/i);
  });

  it('any error mid-transaction rolls everything back and nothing is committed', async () => {
    const db = new FakeLev2(lev2Existing, books, 1);
    const { bytes, sha } = reviewed(lev1, lev2Existing, books);
    await expect(applyPlan({ reviewedPlanBytes: bytes, planSha: sha, lev1Rows: lev1, lev2: db })).rejects.toThrow('simulated failure');
    expect(db.log.at(-1)).toBe('ROLLBACK');
    expect(db.log).not.toContain('COMMIT');
    expect(db.committed).toEqual(lev2Existing);
  });

  it('refuses a wrong --plan-sha before touching the database', async () => {
    const db = new FakeLev2(lev2Existing, books);
    const { bytes } = reviewed(lev1, lev2Existing, books);
    await expect(applyPlan({ reviewedPlanBytes: bytes, planSha: 'a'.repeat(64), lev1Rows: lev1, lev2: db })).rejects.toBeInstanceOf(ApplyRefusedError);
    expect(db.log).toEqual([]);
  });

  it('refuses when the fresh plan is not byte-equal: Lev2 drift, Lev1 drift, or an edited plan file', async () => {
    const { bytes, sha } = reviewed(lev1, lev2Existing, books);
    const drifted = new FakeLev2([...lev2Existing, mk({ id: 'new', documentNumber: 'MCI-FB-9999997-OMM-REV0', projectType: 'FB', projectTypeName: 'FloBoy', baseKey: 'FB|9999997|OMM' })], books);
    await expect(applyPlan({ reviewedPlanBytes: bytes, planSha: sha, lev1Rows: lev1, lev2: drifted })).rejects.toThrow(/differs from the reviewed plan/);
    expect(drifted.log.filter((s) => s.startsWith('INSERT'))).toEqual([]);
    expect(drifted.log.at(-1)).toBe('ROLLBACK');

    const db2 = new FakeLev2(lev2Existing, books);
    await expect(applyPlan({ reviewedPlanBytes: bytes, planSha: sha, lev1Rows: [...lev1, rev('2')], lev2: db2 })).rejects.toThrow(/differs/);

    const edited = bytes.replace('"client": "ACME"', '"client": "EVIL"');
    const db3 = new FakeLev2(lev2Existing, books);
    await expect(applyPlan({ reviewedPlanBytes: edited, planSha: sha256(edited), lev1Rows: lev1, lev2: db3 })).rejects.toThrow(/differs/);
    expect(db3.committed).toEqual(lev2Existing);
  });

  it('refuses a plan with CONFLICT/INVALID rows, or with nothing to insert', async () => {
    const bad = reviewed([rev('0'), rev('1')], [], books);
    await expect(applyPlan({ reviewedPlanBytes: bad.bytes, planSha: bad.sha, lev1Rows: [], lev2: new FakeLev2([], books) })).rejects.toThrow(/CONFLICT\/INVALID/);
    const none = reviewed(lev1, lev1, books);
    await expect(applyPlan({ reviewedPlanBytes: none.bytes, planSha: none.sha, lev1Rows: lev1, lev2: new FakeLev2(lev1, books) })).rejects.toThrow(/nothing to insert/);
  });

  it('applies rulings carried in the reviewed plan', async () => {
    const rows = [rev('0'), rev('1')];
    const { bytes, sha } = reviewed(rows, [], books, { 'lev1-r0': 'skip' });
    const db = new FakeLev2([], books);
    const res = await applyPlan({ reviewedPlanBytes: bytes, planSha: sha, lev1Rows: rows, lev2: db });
    expect(res.insertedIds).toEqual(['lev1-r1']);
  });

  it('never inserts a protected row even when everything else is clean', async () => {
    const rows = [rev('1'), mk({ id: 'cmvfpd9ei0000ia08jkflr9df', documentNumber: 'MCI-PS-9999996-OMM-REV0', projectNumber: '9999996', baseKey: 'PS|9999996|OMM' })];
    const { bytes, sha } = reviewed(rows, [], books);
    const db = new FakeLev2([], books);
    await applyPlan({ reviewedPlanBytes: bytes, planSha: sha, lev1Rows: rows, lev2: db });
    expect(db.committed.map((r) => r.id)).toEqual(['lev1-r1']);
  });
});

describe('backup gate', () => {
  const dir = mkdtempSync(join(tmpdir(), 'regimport-'));
  const goodList = (db = 'postgres') => () => ({
    ok: true,
    output: `;\n;     dbname: ${db}\n;\n218; 1259 16465 TABLE public DocumentRegisterEntry box\n3428; 0 16465 TABLE DATA public DocumentRegisterEntry box\n`,
  });
  writeFileSync(join(dir, 'ok.dump'), 'PGDMP\u0001rest');

  it('requires a non-empty custom-format pg_dump newer than the reviewed plan', () => {
    expect(checkBackupFile(undefined, { notOlderThanMs: 0 })[0]).toMatch(/--backup/);
    expect(checkBackupFile(join(dir, 'missing'), { notOlderThanMs: 0 })[0]).toMatch(/not found/);
    writeFileSync(join(dir, 'empty'), '');
    expect(checkBackupFile(join(dir, 'empty'), { notOlderThanMs: 0 })[0]).toMatch(/empty/);
    writeFileSync(join(dir, 'text'), 'hello');
    expect(checkBackupFile(join(dir, 'text'), { notOlderThanMs: 0, list: goodList() }).join(' ')).toMatch(/not a custom-format pg_dump/);
    writeFileSync(join(dir, 'plain.sql'), '--\n-- PostgreSQL database dump\n--\n');
    expect(checkBackupFile(join(dir, 'plain.sql'), { notOlderThanMs: 0, list: goodList() }).join(' ')).toMatch(/custom-format/);
    expect(checkBackupFile(join(dir, 'ok.dump'), { notOlderThanMs: 0, list: goodList(), expectedDbName: 'postgres' })).toEqual([]);
    const old = join(dir, 'old.dump');
    writeFileSync(old, 'PGDMP\u0001rest');
    utimesSync(old, new Date(1000), new Date(1000));
    expect(checkBackupFile(old, { notOlderThanMs: Date.now(), list: goodList() }).join(' ')).toMatch(/older than the reviewed plan/);
  });

  it('refuses a dump pg_restore rejects, one without the register TABLE DATA, or from another database', () => {
    expect(checkBackupFile(join(dir, 'ok.dump'), { notOlderThanMs: 0, list: () => ({ ok: false, output: 'pg_restore: error: unsupported version' }) }).join(' ')).toMatch(/rejected/);
    const schemaOnly = () => ({ ok: true, output: ';     dbname: postgres\n218; 1259 16465 TABLE public DocumentRegisterEntry box\n3429; 0 16400 TABLE DATA public User box\n' });
    expect(checkBackupFile(join(dir, 'ok.dump'), { notOlderThanMs: 0, list: schemaOnly }).join(' ')).toMatch(/no TABLE DATA entry/);
    expect(checkBackupFile(join(dir, 'ok.dump'), { notOlderThanMs: 0, list: goodList('other'), expectedDbName: 'postgres' }).join(' ')).toMatch(/different database/);
  });

  const hasPgRestore = !spawnSync('pg_restore', ['--version']).error;
  it.skipIf(!hasPgRestore)('a junk file with a valid PGDMP header fails real pg_restore --list', () => {
    writeFileSync(join(dir, 'junk.dump'), 'PGDMPjunk');
    expect(checkBackupFile(join(dir, 'junk.dump'), { notOlderThanMs: 0 }).join(' ')).toMatch(/pg_restore --list rejected/);
  });
});

describe('connection handling', () => {
  it('adds sslmode=require and pooler-safe params without dropping existing ones', () => {
    const u = new URL(poolerSafeUrl('postgresql://lev_register_ro.ref:pw@aws-0-us-east-1.pooler.supabase.com:5432/postgres'));
    expect(u.searchParams.get('sslmode')).toBe('require');
    expect(u.searchParams.get('pgbouncer')).toBe('true');
    expect(u.searchParams.get('connection_limit')).toBe('1');
    expect(u.port).toBe('5432');
    expect(new URL(poolerSafeUrl('postgres://u:p@h/db?sslmode=verify-full')).searchParams.get('sslmode')).toBe('verify-full');
    expect(() => poolerSafeUrl('not a url secret')).toThrow(/value not shown/);
  });

  it('redacts URLs and passwords from error text', () => {
    const url = 'postgresql://u:s3cr%40t@h:5432/db';
    const msg = redact(`failed for ${url} with password s3cr@t`, [url]);
    expect(msg).not.toContain('s3cr');
    expect(msg).not.toContain('postgresql://');
    const host = redact("Can't reach database server at `db.abc.supabase.co:5432` as lev_ro.abc", ['postgresql://lev_ro.abc:pw@db.abc.supabase.co:5432/postgres']);
    expect(host).not.toMatch(/supabase\.co|lev_ro/);
  });
});

describe('report', () => {
  it('lists every section and the blocking state', () => {
    const p = plan([rev('0'), rev('1'), mk({ id: 'cmvfpd9ei0000ia08jkflr9df', documentNumber: 'X', baseKey: 'PS|9999996|OMM', projectNumber: '9999996' })]);
    const md = renderReport(p, { planSha: 'f'.repeat(64), generatedAt: 'Oct 21, 2026, 9:00 PM CT' });
    for (const h of ['## CONFLICT', '## INVALID', '## SKIP_PROTECTED', '## INSERT', '## Warnings', 'Apply is blocked']) expect(md).toContain(h);
    expect(md).toContain('cmvfpd9ei0000ia08jkflr9df');
  });
});

describe('protected register row: its whole document is protected (M3)', () => {
  const PID = 'cmvfpd9ei0000ia08jkflr9df';
  const protectedLev2 = rev('0', { id: PID, documentNumber: 'MCI-PS-9999997-ACME-PLANT-OMM-REV0' });

  it('a REV1 Current with the protected baseKey, ruled insert, is SKIP_PROTECTED', () => {
    const p = plan([rev('1')], [protectedLev2], { rulings: { 'lev1-r1': 'insert' } });
    expect(item(p, 'lev1-r1')).toMatchObject({ disposition: 'SKIP_PROTECTED', reasons: ['protected-document'], row: null });
    expect(p.protected.documentBaseKeys).toEqual(['PS|9999997|OMM']);
  });

  it('an older revision whose supersededBy is the protected number is SKIP_PROTECTED', () => {
    const older = mk({ id: 'older', documentNumber: 'OLD-NUMBER-1', baseKey: 'PS|1|OMM', projectNumber: '1', status: 'Superseded', supersededBy: `MCI${EN}PS-9999997-ACME-PLANT-OMM-REV0` });
    expect(item(plan([older], [protectedLev2]), 'older')).toMatchObject({ disposition: 'SKIP_PROTECTED', reasons: ['protected-document'] });
  });

  it('works when the protected row is on the Lev1 side, and leaves other documents alone', () => {
    const other = mk({ id: 'other', documentNumber: 'MCI-PS-9999998-OMM-REV0', projectNumber: '9999998', baseKey: 'PS|9999998|OMM' });
    const p = plan([protectedLev2, rev('1'), other]);
    expect(item(p, PID).reasons).toEqual(['protected-id']);
    expect(item(p, 'lev1-r1').disposition).toBe('SKIP_PROTECTED');
    expect(item(p, 'other').disposition).toBe('INSERT');
  });
});

describe('mutant killers (S1)', () => {
  it('m2: protects on projectNumber alone and on baseKey alone', () => {
    expect(plan([mk({ projectNumber: '0000562' })]).items[0].reasons).toEqual(['protected-0562-book']);
    expect(plan([mk({ baseKey: 'TRT|00562|OMM' })]).items[0].reasons).toEqual(['protected-0562-book']);
  });

  it('m3: protects a bare 562 number', () => {
    expect(plan([mk({ documentNumber: 'MCI-TRT-562-OMM-REV0' })]).items[0].reasons).toEqual(['protected-0562-book']);
  });

  it('m4: protected id matches regardless of case', () => {
    expect(plan([mk({ id: 'CMVFPD9EI0000IA08JKFLR9DF' })]).items[0].reasons).toEqual(['protected-id']);
  });

  it('m6: a loose twin ruled insert stays CONFLICT', () => {
    const lev2 = mk({ id: 'lev2x', status: 'Superseded', supersededBy: 'X' });
    const en = mk({ documentNumber: `MCI${EN}PS-9999997-ACME-PLANT-OMM-REV0`, status: 'Superseded', supersededBy: 'X' });
    const p = plan([en], [lev2], { rulings: { lev1a: 'insert' } });
    expect(item(p, 'lev1a')).toMatchObject({ disposition: 'CONFLICT', reasons: ['loose-twin'], row: null });
  });

  it('m10: supersededBy holding the protected id is protected', () => {
    expect(plan([mk({ status: 'Superseded', supersededBy: 'cmvfpd9ei0000ia08jkflr9df' })]).items[0].reasons).toEqual(['protected-id']);
  });

  it('m11: a verify count that does not match rolls back', async () => {
    const lev1 = [rev('1')];
    const { bytes, sha } = reviewed(lev1, [], [rev('1').documentNumber]);
    const db = new FakeLev2([], [rev('1').documentNumber], -1, -1);
    await expect(applyPlan({ reviewedPlanBytes: bytes, planSha: sha, lev1Rows: lev1, lev2: db })).rejects.toThrow(/verify found/);
    expect(db.log.at(-1)).toBe('ROLLBACK');
    expect(db.committed).toEqual([]);
  });
});

describe('multiple-current is skip-only (S2)', () => {
  it('an insert ruling cannot bring in a second Current', () => {
    const p = plan([rev('0')], [rev('1', { id: 'lev2-r1' })], { rulings: { 'lev1-r0': 'insert' } });
    expect(item(p, 'lev1-r0')).toMatchObject({ disposition: 'CONFLICT', reasons: ['multiple-current'] });
    const both = plan([rev('0', { projectType: 'TRT', projectTypeName: 'Treatment', baseKey: 'PS|9999997|OMM' })], [rev('1', { id: 'lev2-r1' })], { rulings: { 'lev1-r0': 'insert' } });
    expect(item(both, 'lev1-r0').disposition).toBe('CONFLICT');
  });
});

describe('post-commit re-check (M2)', () => {
  it('passes for a clean import, fails on a case twin or a second Current in a touched document', () => {
    const a = rev('0', { status: 'Superseded', supersededBy: rev('1').documentNumber });
    const b = rev('1');
    expect(postCommitProblems([a, b], [a.id, b.id])).toEqual([]);
    const twin = mk({ id: 'app', documentNumber: b.documentNumber.toLowerCase(), status: 'Superseded' });
    expect(postCommitProblems([a, b, twin], [a.id, b.id]).join(' ')).toMatch(/twin numbers: lev1-r1, app/);
    const second = rev('2', { id: 'app2' });
    expect(postCommitProblems([a, b, second], [a.id, b.id]).join(' ')).toMatch(/more than one Current for PS\|9999997\|OMM/);
    expect(postCommitProblems([a], [a.id, b.id]).join(' ')).toMatch(/found 1 of 2/);
    const elsewhere = mk({ id: 'x', documentNumber: 'MCI-CP-1-OMM-REV0', baseKey: 'CP|1|OMM' });
    expect(postCommitProblems([a, b, elsewhere, { ...elsewhere, id: 'y', documentNumber: 'MCI-CP-1-OMM-REV1' }], [a.id, b.id])).toEqual([]);
  });
});

describe('r3: isolation, read-only re-plan, dump contents', () => {
  it('a lockFirst transaction runs READ COMMITTED; reads stay SERIALIZABLE', () => {
    expect(isolationFor({ lockFirst: 'LOCK TABLE x' })).toBe('read committed');
    expect(isolationFor({})).toBe('serializable');
  });

  it('checkFreshPlanReadOnly refuses a stale plan in a READ ONLY transaction and writes nothing', async () => {
    const lev1 = [rev('1')];
    const books = [rev('1').documentNumber];
    const { bytes, sha } = reviewed(lev1, [], books);
    const ok = new FakeLev2([], books);
    await checkFreshPlanReadOnly({ reviewedPlanBytes: bytes, planSha: sha, lev1Rows: lev1, lev2: ok });
    expect(ok.log[0]).toBe('BEGIN READ ONLY');
    const drift = new FakeLev2([mk({ id: 'app', documentNumber: rev('1').documentNumber.toLowerCase(), status: 'Superseded', supersededBy: 'x' })], books);
    await expect(checkFreshPlanReadOnly({ reviewedPlanBytes: bytes, planSha: sha, lev1Rows: lev1, lev2: drift })).rejects.toThrow(/differs from the reviewed plan/);
    expect(drift.log.filter((l) => /^(INSERT|LOCK)/.test(l))).toEqual([]);
  });

  const copyOf = (rows: RegisterRow[]) => {
    const esc = (v: string | null) => (v == null ? '\\N' : v.replace(/\\/g, '\\\\').replace(/\t/g, '\\t').replace(/\n/g, '\\n'));
    const ts = (iso: string) => iso.replace('T', ' ').replace('Z', '').replace(/\.?0+$/, '');
    const head = `COPY public."DocumentRegisterEntry" (id, "documentNumber", "baseKey", "projectType", "projectTypeName", "projectNumber", client, description, category, "docType", "docTypeName", revision, "revisionType", "revisionLabel", status, "supersededBy", "createdBy", "createdAt", "updatedAt") FROM stdin;`;
    const lines = rows.map((r) => REGISTER_COLUMNS.map((c) => (c === 'createdAt' || c === 'updatedAt' ? ts(r[c] as string) : esc(r[c] as string | null))).join('\t'));
    return ['--', '-- PostgreSQL database dump', head, ...lines, '\\.', '', ''].join('\n');
  };

  it('parses pg_restore COPY text back to the exact rows (escapes, nulls, trimmed ms)', () => {
    const rows = [
      mk({ id: 'a', client: 'tab\there', description: 'line\nbreak \\ back', createdBy: null, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.100Z' }),
      rev('1', { status: 'Superseded', supersededBy: 'MCI-PS-9999997-ACME-PLANT-OMM-REV2' }),
    ];
    const parsed = parseRegisterCopy(copyOf(rows));
    expect(parsed).toEqual(rows);
    expect(rowsHash(parsed)).toBe(rowsHash(rows));
    expect(() => parseRegisterCopy('no copy here')).toThrow(/no COPY block/);
    expect(() => parseRegisterCopy(copyOf(rows).replace('\\.', ''))).toThrow(/unterminated|malformed/);
  });

  it('the backup gate compares the dump\'s register rows with the reviewed plan\'s Lev2 rows', () => {
    const dir = mkdtempSync(join(tmpdir(), 'regimport-'));
    const f = join(dir, 'b.dump');
    writeFileSync(f, 'PGDMP\u0001');
    const list = () => ({ ok: true, output: ';     dbname: postgres\n3428; 0 16465 TABLE DATA public DocumentRegisterEntry box\n' });
    const lev2 = [rev('0'), rev('1', { id: 'b' })];
    const expectedLev2 = { rows: 2, sha256: rowsHash(lev2) };
    const base = { notOlderThanMs: 0, list, expectedDbName: 'postgres', expectedLev2 };
    expect(checkBackupFile(f, { ...base, readData: () => ({ ok: true, output: copyOf(lev2) }) })).toEqual([]);
    expect(checkBackupFile(f, { ...base, readData: () => ({ ok: true, output: copyOf([lev2[0]]) }) }).join(' ')).toMatch(/holds 1 register rows; the reviewed plan read 2/);
    expect(checkBackupFile(f, { ...base, readData: () => ({ ok: true, output: copyOf([lev2[0], { ...lev2[1], client: 'OTHER PROJECT' }]) }) }).join(' ')).toMatch(/sha256 mismatch/);
    expect(checkBackupFile(f, { ...base, readData: () => ({ ok: false, output: 'boom' }) }).join(' ')).toMatch(/could not read the register data/);
    expect(checkBackupFile(f, { ...base, readData: () => ({ ok: true, output: 'garbage' }) }).join(' ')).toMatch(/unreadable/);
  });
});
