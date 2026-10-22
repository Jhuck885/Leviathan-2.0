import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { bookKey, checkDraftRow, columnMismatches, DRAFT_COLUMNS, draftContentSha, EXPECTED_COLUMNS, normalizeDraftRow, payloadBytes, sha256, type DraftRow } from '@/lib/drafts-import/check';
import {
  buildDraftPlan,
  draftBlockingCount,
  lev2IdentityHash,
  serializeDraftPlan,
  type DraftPlanInput,
  type Lev1Draft,
  type Lev2Draft,
  type Rulings,
} from '@/lib/drafts-import/plan';
import {
  ApplyRefusedError,
  applyDraftPlan,
  checkDraftBackupFile,
  checkFreshDraftPlanReadOnly,
  INSERT_DRAFT_SQL,
  LOCK_DRAFTS_SQL,
  parseDraftCopyIdentity,
  postCommitDraftProblems,
  SELECT_DRAFT_COLUMNS_SQL,
  SELECT_LEV2_DRAFTS_SQL,
  SELECT_REGISTER_NUMBERS_SQL,
  VERIFY_INSERTED_DRAFTS_SQL,
  type SqlTx,
  type TxRunner,
} from '@/lib/drafts-import/apply';
import { renderDraftReport } from '@/lib/drafts-import/report';
import { openCheck, openCheckRefuses } from '@/lib/drafts-import/open-check';

const WET_MASTER = 'UNNUMBERED-cnztfb3wvftg6ete7ccg';
const COLS = [...EXPECTED_COLUMNS];

function book(o: Partial<Lev1Draft> = {}): Lev1Draft {
  const documentNumber = o.documentNumber ?? 'MCI-PS-0001222-VSS-SOLEDAD WTP-OMM-REV0.1';
  const row: DraftRow = {
    id: 'lev1-a',
    documentNumber,
    templateId: 'flowtronex-ps-standard',
    ctx: JSON.stringify({ documentNumber, projectType: 'PS', client: 'VSS', description: 'SOLEDAD WTP' }),
    fields: '{"s1": "Body"}',
    customSections: '{}',
    mediaMap: '{}',
    cover: '{}',
    revisionRows: '[]',
    status: 'draft',
    createdBy: 'writer@example.com',
    updatedBy: 'writer@example.com',
    createdAt: '2026-09-01T12:00:00.123Z',
    updatedAt: '2026-09-02T13:00:00.456Z',
    ...o,
  };
  return { ...row, fingerprint: o.fingerprint ?? sha256(draftContentSha(row)).slice(0, 32) };
}
const l2 = (o: Partial<Lev2Draft> = {}): Lev2Draft => ({ id: 'lev2-x', documentNumber: 'MCI-CP-0000001-OMM-REV0.1', status: 'draft', updatedAt: '2026-10-01T00:00:00.000Z', fingerprint: 'f'.repeat(32), ...o });

function plan(lev1: Lev1Draft[], lev2: Lev2Draft[] = [], extra: Partial<DraftPlanInput> = {}) {
  return buildDraftPlan({ lev1, lev2, lev2RegisterNumbers: lev1.map((r) => r.documentNumber), columns: { lev1: COLS, lev2: COLS }, ...extra });
}
const disp = (p: ReturnType<typeof plan>, id: string) => p.items.find((i) => i.id === id)!;

describe('column contract', () => {
  it('both sides matching the contract: no mismatches; every difference is reported, nothing defaulted', () => {
    expect(columnMismatches('lev1', COLS)).toEqual([]);
    const lev2 = COLS.filter((c) => c.name !== 'updatedBy').map((c) => (c.name === 'cover' ? { ...c, type: 'json' } : c));
    lev2.push({ name: 'extraCol', type: 'text', notNull: false });
    expect(columnMismatches('lev2', lev2)).toEqual([
      'lev2: cover is json, expected jsonb',
      'lev2: extra column extraCol (text) is not mapped',
      'lev2: missing column updatedBy',
    ]);
    const p = plan([book()], [], { columns: { lev1: COLS, lev2 } });
    expect(p.columns.mismatches).toHaveLength(3);
    expect(draftBlockingCount(p)).toBe(3);
  });
  it('INSERT names every column, casts JSON to jsonb, timestamps to naive UTC, and has no ON CONFLICT', () => {
    for (const c of DRAFT_COLUMNS) expect(INSERT_DRAFT_SQL).toContain(`"${c}"`);
    expect(INSERT_DRAFT_SQL).toContain('$4::jsonb');
    expect(INSERT_DRAFT_SQL).toContain("($13::timestamptz AT TIME ZONE 'UTC')");
    expect(INSERT_DRAFT_SQL).not.toMatch(/ON CONFLICT|\bUPDATE\b|\bDELETE\b/i);
  });
  it('Lev2 is read as identity and fingerprint only, never content', () => {
    expect(SELECT_LEV2_DRAFTS_SQL).not.toMatch(/"(ctx|fields|customSections|mediaMap|cover|revisionRows)"::text/);
  });
  it('normalizeDraftRow keeps JSON text byte-exact and refuses parsed JSON', () => {
    const r = normalizeDraftRow({ ...book(), fields: '{"b": 1, "a": 2.50}', createdAt: new Date('2026-09-01T12:00:00.123Z') });
    expect(r.fields).toBe('{"b": 1, "a": 2.50}');
    expect(r.createdAt).toBe('2026-09-01T12:00:00.123Z');
    expect(() => normalizeDraftRow({ ...book(), fields: { a: 1 } })).toThrow(/as text/);
  });
});

describe('protected skips (fail-first)', () => {
  it('skips the protected draft id, both protected numbers, the 0562 book and 9999997 test books', () => {
    const rows = [
      book({ id: 'cmvgz1fib0000l608bz18teh5', documentNumber: 'MCI-PS-0000777-X-OMM-REV0.1' }),
      book({ id: 'b-wet', documentNumber: WET_MASTER }),
      book({ id: 'b-2vd', documentNumber: 'unnumbered-2vdxj3qspqwlnh8dmgpe' }),
      book({ id: 'b-562', documentNumber: 'MCI\u2013TRT-0000562\u2013SANDALS\u2013OMM\u2013REV0.1' }),
      book({ id: 'b-562ctx', documentNumber: 'MCI-TRT-0000888-OMM-REV0.1', ctx: JSON.stringify({ projectNumber: '562' }) }),
      book({ id: 'b-test', documentNumber: 'MCI-PS-9999997-FLXBLUE-OMM-REV0' }),
      book({ id: 'b-ok' }),
    ];
    const p = plan(rows);
    expect(disp(p, 'cmvgz1fib0000l608bz18teh5').disposition).toBe('SKIP_PROTECTED');
    expect(disp(p, 'b-wet').reasons).toEqual(['protected-number']);
    expect(disp(p, 'b-2vd').disposition).toBe('SKIP_PROTECTED');
    expect(disp(p, 'b-562').reasons).toEqual(['protected-0562-book']);
    expect(disp(p, 'b-562ctx').disposition).toBe('SKIP_PROTECTED');
    expect(disp(p, 'b-test').disposition).toBe('SKIP_TEST');
    expect(disp(p, 'b-ok').disposition).toBe('INSERT');
    expect(p.summary.INSERT).toBe(1);
  });
  it('a ruling cannot bring a protected or test book in', () => {
    const rows = [book({ id: 'b-wet', documentNumber: WET_MASTER }), book({ id: 'b-test', documentNumber: 'MCI-PS-9999997-OMM-REV0' })];
    const p = plan(rows, [], { rulings: { 'b-wet': 'insert', 'b-test': 'insert' } });
    expect(p.items.map((i) => i.disposition)).toEqual(['SKIP_TEST', 'SKIP_PROTECTED']);
  });
  it('does not over-match: 5620 and 99999970 are ordinary books', () => {
    const p = plan([book({ id: 'a', documentNumber: 'MCI-TRT-5620-OMM-REV0.1' }), book({ id: 'b', documentNumber: 'MCI-PS-99999970-OMM-REV0.1' })]);
    expect(p.summary.INSERT).toBe(2);
  });
  it('a Lev1 book whose id or number is a guarded Lev2 row is protected, even under another id', () => {
    const lev2 = [l2({ id: 'cmvgz1fib0000l608bz18teh5', documentNumber: 'MCI-PS-0000123-OMM-REV0.1' })];
    const p = plan([book({ id: 'other', documentNumber: 'MCI\u2013PS-0000123-OMM-REV0.1' })], lev2);
    expect(disp(p, 'other').reasons).toEqual(['protected-lev2-row']);
  });
});

describe('number clashes with Lev2 drafts (fail-first)', () => {
  it('exact clash, dash/case twin and drafts-list key twin are CONFLICT and block apply', () => {
    const lev2 = [l2({ id: 'x1', documentNumber: 'MCI-PS-0000001-A-OMM-REV0.1' }), l2({ id: 'x2', documentNumber: 'MCI-PS-0000002-B-OMM-REV0.1' }), l2({ id: 'x3', documentNumber: 'MCI-PS-0000003-C D-OMM-REV0.1' })];
    const rows = [
      book({ id: 'c1', documentNumber: 'MCI-PS-0000001-A-OMM-REV0.1' }),
      book({ id: 'c2', documentNumber: 'mci\u2013ps-0000002-b-omm-rev0.1' }),
      book({ id: 'c3', documentNumber: 'MCI-PS-0000003-CD-OMM-REV0.1' }),
    ];
    const p = plan(rows, lev2);
    expect(disp(p, 'c1').reasons).toEqual(['number-clash']);
    expect(disp(p, 'c2').reasons).toEqual(['book-key-twin']);
    expect(disp(p, 'c3').reasons).toEqual(['book-key-twin']);
    expect(p.summary.CONFLICT).toBe(3);
    expect(draftBlockingCount(p)).toBe(3);
  });
  it('a clash ruled insert stays CONFLICT; ruled skip resolves it', () => {
    const lev2 = [l2({ id: 'x1', documentNumber: 'MCI-PS-0000001-A-OMM-REV0.1' })];
    const rows = [book({ id: 'c1', documentNumber: 'MCI-PS-0000001-A-OMM-REV0.1' })];
    expect(disp(plan(rows, lev2, { rulings: { c1: 'insert' } }), 'c1').disposition).toBe('CONFLICT');
    const skipped = plan(rows, lev2, { rulings: { c1: 'skip' } });
    expect(disp(skipped, 'c1').disposition).toBe('SKIP_RULED');
    expect(draftBlockingCount(skipped)).toBe(0);
  });
  it('same id: identical fingerprint -> SKIP_IDENTICAL; different content -> CONFLICT', () => {
    const b = book();
    expect(disp(plan([b], [l2({ id: b.id, documentNumber: b.documentNumber, fingerprint: b.fingerprint })]), b.id).disposition).toBe('SKIP_IDENTICAL');
    expect(disp(plan([b], [l2({ id: b.id, documentNumber: b.documentNumber })]), b.id).reasons).toContain('id-content-mismatch');
  });
  it('two Lev1 books with one number clash with each other', () => {
    const p = plan([book({ id: 'a' }), book({ id: 'b' })]);
    expect(p.summary.CONFLICT).toBe(2);
  });
});

describe('TEMPLATE:: rows (fail-first)', () => {
  const tpl = (o: Partial<Lev1Draft> = {}) => book({ id: 't1', documentNumber: 'TEMPLATE::wet-goby', status: 'template', ctx: '{"id": "wet-goby", "name": "WET go-by"}', ...o });
  it('default is SKIP_TEMPLATE with proposed ruling skip, and does not block apply', () => {
    const p = plan([tpl(), book({ id: 'b-ok' })]);
    const t = disp(p, 't1');
    expect(t.disposition).toBe('SKIP_TEMPLATE');
    expect(t.proposedRuling).toBe('skip');
    expect(t.ruling).toBeNull();
    expect(draftBlockingCount(p)).toBe(0);
    expect(p.summary.INSERT).toBe(1);
  });
  it('a template ruled insert goes in only when no Lev2 template has its key; never over an existing one', () => {
    expect(disp(plan([tpl()], [], { rulings: { t1: 'insert' } }), 't1').disposition).toBe('INSERT');
    const lev2 = [l2({ id: 'lt', documentNumber: 'TEMPLATE::wet-goby', status: 'template' })];
    const p = plan([tpl()], lev2, { rulings: { t1: 'insert' } });
    expect(disp(p, 't1').disposition).toBe('CONFLICT');
    expect(disp(p, 't1').reasons).toEqual(['number-clash', 'template-clash']);
  });
  it('status template without the prefix is still a template', () => {
    expect(disp(plan([tpl({ documentNumber: 'my template' })]), 't1').disposition).toBe('SKIP_TEMPLATE');
  });
  it('Lev2 templates and the WET master are guarded rows; post-commit flags any change to them', () => {
    const lev2 = [l2({ id: 'lt', documentNumber: 'TEMPLATE::x', status: 'template' }), l2({ id: 'wet', documentNumber: WET_MASTER, fingerprint: 'a'.repeat(32) }), l2({ id: 'plain' })];
    const p = plan([book({ id: 'b-ok' })], lev2);
    expect(p.lev2Guard.map((g) => g.id)).toEqual(['lt', 'wet']);
    const after = [...lev2.map((r) => (r.id === 'wet' ? { ...r, fingerprint: 'b'.repeat(32) } : r)), l2({ id: 'b-ok', documentNumber: book().documentNumber, fingerprint: book({ id: 'b-ok' }).fingerprint })];
    expect(postCommitDraftProblems(after, p)).toEqual(['guarded Lev2 row wet changed or missing']);
  });
});

describe('row checks', () => {
  it('flags bad JSON shapes, placeholders and unknown status; only rulable ones can be ruled in', () => {
    const r = book({ id: 'x', revisionRows: '{}', status: 'issued' });
    expect(checkDraftRow(r).invalid).toEqual(['json-shape:revisionRows', 'unknown-status']);
    expect(disp(plan([r], [], { rulings: { x: 'insert' } }), 'x').disposition).toBe('INSERT');
    const nul = book({ id: 'n', cover: '' });
    expect(disp(plan([nul], [], { rulings: { n: 'insert' } }), 'n').disposition).toBe('INVALID');
    expect(checkDraftRow(book({ documentNumber: 'UNNUMBERED-abcdefghij0123456789' })).invalid).toEqual(['placeholder-number']);
  });
  it('rulings for unknown ids block apply (typo guard)', () => {
    expect(draftBlockingCount(plan([book()], [], { rulings: { nope: 'skip' } }))).toBe(1);
  });
  it('payload bytes are the UTF-8 bytes of the six JSON columns; title is client and description', () => {
    const b = book({ fields: '{"s1": "\u00e9"}' });
    expect(payloadBytes(b)).toBe(Buffer.byteLength(b.ctx) + Buffer.byteLength('{"s1": "\u00e9"}') + 2 + 2 + 2 + 2);
    expect(disp(plan([b]), b.id).title).toBe('VSS \u2013 SOLEDAD WTP');
  });
  it('warns when an inserted book has no Lev2 register row', () => {
    const p = buildDraftPlan({ lev1: [book()], lev2: [], lev2RegisterNumbers: [], columns: { lev1: COLS, lev2: COLS } });
    expect(p.items[0].warnings).toContain('no-lev2-register-row');
  });
  it('bookKey matches the Lev2 drafts list key', () => {
    expect(bookKey('MCI\u2013PS-01 a')).toBe('MCIPS01A');
  });
});

/** In-memory Lev2 that records every statement and commits or rolls back like Postgres. */
class FakeLev2 implements TxRunner {
  log: string[] = [];
  committed: Lev2Draft[];
  constructor(rows: Lev2Draft[], public register: string[] = [], public failOnInsert = -1) {
    this.committed = [...rows];
  }
  async transaction<T>(fn: (tx: SqlTx) => Promise<T>, opts: { readOnly: boolean; lockFirst?: string }): Promise<T> {
    this.log.push(opts.lockFirst ? 'BEGIN READ COMMITTED' : opts.readOnly ? 'BEGIN READ ONLY' : 'BEGIN SERIALIZABLE');
    if (opts.lockFirst) this.log.push(opts.lockFirst);
    const pending: Lev2Draft[] = [];
    let inserts = 0;
    const tx: SqlTx = {
      query: async <R,>(sql: string, params: unknown[] = []) => {
        this.log.push(sql);
        const all = [...this.committed, ...pending];
        if (sql === SELECT_LEV2_DRAFTS_SQL) return all as R[];
        if (sql === SELECT_REGISTER_NUMBERS_SQL) return this.register.map((documentNumber) => ({ documentNumber })) as R[];
        if (sql === SELECT_DRAFT_COLUMNS_SQL) return COLS as R[];
        if (sql === VERIFY_INSERTED_DRAFTS_SQL) return all.filter((r) => (params[0] as string[]).includes(r.id)).map((r) => ({ id: r.id, fingerprint: r.fingerprint })) as R[];
        throw new Error(`unexpected query ${sql}`);
      },
      execute: async (sql: string, params: unknown[] = []) => {
        this.log.push(sql);
        if (opts.readOnly) throw new Error('read-only transaction');
        if (inserts++ === this.failOnInsert) throw new Error('simulated failure mid-transaction');
        const row = Object.fromEntries(DRAFT_COLUMNS.map((c, i) => [c, params[i]])) as unknown as DraftRow;
        if ([...this.committed, ...pending].some((r) => r.id === row.id || r.documentNumber === row.documentNumber)) throw new Error('unique violation');
        const src = SOURCE.get(row.id)!;
        pending.push({ id: row.id, documentNumber: row.documentNumber, status: row.status, updatedAt: row.updatedAt, fingerprint: src.fingerprint });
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
const SOURCE = new Map<string, Lev1Draft>();

function reviewed(lev1: Lev1Draft[], lev2: Lev2Draft[], register: string[], rulings: Rulings = {}) {
  lev1.forEach((r) => SOURCE.set(r.id, r));
  const bytes = serializeDraftPlan(buildDraftPlan({ lev1, lev2, lev2RegisterNumbers: register, columns: { lev1: COLS, lev2: COLS }, rulings }));
  return { bytes, sha: sha256(bytes) };
}

describe('apply: insert-only, one locked transaction, plan-sha gate (fail-first)', () => {
  const lev1 = [book({ id: 'a1', documentNumber: 'MCI-PS-0000011-A-OMM-REV0.1' }), book({ id: 'a2', documentNumber: 'MCI-PS-0000012-B-OMM-REV0.1' })];
  const guard = [l2({ id: 'wet', documentNumber: WET_MASTER }), l2({ id: 'lt', documentNumber: 'TEMPLATE::x', status: 'template' })];
  const register = lev1.map((r) => r.documentNumber);
  const src = { rows: lev1, columns: COLS };

  it('locks first, inserts exactly the INSERT books with only SELECT/INSERT, and leaves guarded rows alone', async () => {
    const db = new FakeLev2(guard, register);
    const { bytes, sha } = reviewed(lev1, guard, register);
    const res = await applyDraftPlan({ reviewedPlanBytes: bytes, planSha: sha, lev1: src, lev2: db });
    expect(res.insertedIds).toEqual(['a1', 'a2']);
    expect(db.log[0]).toBe('BEGIN READ COMMITTED');
    expect(db.log[1]).toBe(LOCK_DRAFTS_SQL);
    expect(LOCK_DRAFTS_SQL).toBe('LOCK TABLE "OmManualDraft" IN SHARE ROW EXCLUSIVE MODE');
    for (const s of db.log.slice(2, -1)) {
      expect(s).toMatch(/^(SELECT|INSERT) /);
      expect(s).not.toMatch(/\b(UPDATE|DELETE|TRUNCATE|DROP|ALTER|MERGE)\b|ON CONFLICT/i);
    }
    expect(db.log.filter((s) => s === INSERT_DRAFT_SQL)).toHaveLength(2);
    expect(db.committed.slice(0, 2)).toEqual(guard);
    expect(postCommitDraftProblems(db.committed, JSON.parse(bytes))).toEqual([]);
  });
  it('refuses a wrong --plan-sha before touching the database', async () => {
    const db = new FakeLev2(guard, register);
    const { bytes } = reviewed(lev1, guard, register);
    await expect(applyDraftPlan({ reviewedPlanBytes: bytes, planSha: 'a'.repeat(64), lev1: src, lev2: db })).rejects.toBeInstanceOf(ApplyRefusedError);
    expect(db.log).toEqual([]);
  });
  it('sha drift: Lev2 change, guarded-row change, Lev1 change or an edited plan is refused with 0 rows', async () => {
    const { bytes, sha } = reviewed(lev1, guard, register);
    const lev2Moved = new FakeLev2([...guard, l2({ id: 'new' })], register);
    await expect(applyDraftPlan({ reviewedPlanBytes: bytes, planSha: sha, lev1: src, lev2: lev2Moved })).rejects.toThrow(/differs from the reviewed plan/);
    expect(lev2Moved.log.filter((s) => s.startsWith('INSERT'))).toEqual([]);
    const masterSaved = new FakeLev2(guard.map((g) => (g.id === 'wet' ? { ...g, fingerprint: '0'.repeat(32) } : g)), register);
    await expect(applyDraftPlan({ reviewedPlanBytes: bytes, planSha: sha, lev1: src, lev2: masterSaved })).rejects.toThrow(/differs/);
    const lev1Edited = { rows: [lev1[0], { ...lev1[1], fields: '{"s1": "changed"}' }], columns: COLS };
    await expect(applyDraftPlan({ reviewedPlanBytes: bytes, planSha: sha, lev1: lev1Edited, lev2: new FakeLev2(guard, register) })).rejects.toThrow(/differs/);
    const edited = bytes.replace('"payloadBytes": ', '"payloadBytes": 1');
    await expect(applyDraftPlan({ reviewedPlanBytes: edited, planSha: sha256(edited), lev1: src, lev2: new FakeLev2(guard, register) })).rejects.toThrow(/differs/);
    await expect(checkFreshDraftPlanReadOnly({ reviewedPlanBytes: bytes, planSha: sha, lev1: src, lev2: lev2Moved })).rejects.toThrow(/differs/);
  });
  it('any error mid-transaction rolls everything back', async () => {
    const db = new FakeLev2(guard, register, 1);
    const { bytes, sha } = reviewed(lev1, guard, register);
    await expect(applyDraftPlan({ reviewedPlanBytes: bytes, planSha: sha, lev1: src, lev2: db })).rejects.toThrow('simulated failure');
    expect(db.log.at(-1)).toBe('ROLLBACK');
    expect(db.committed).toEqual(guard);
  });
  it('refuses a plan with blocking rows or nothing to insert', async () => {
    const clash = reviewed([book({ id: 'z', documentNumber: WET_MASTER.replace('cnzt', 'zzzz') }), book({ id: 'z2', documentNumber: WET_MASTER.replace('cnzt', 'zzzz') })], [], []);
    await expect(applyDraftPlan({ reviewedPlanBytes: clash.bytes, planSha: clash.sha, lev1: src, lev2: new FakeLev2([]) })).rejects.toThrow(/blocking/);
    const none = reviewed([book({ id: 't', documentNumber: 'TEMPLATE::a', status: 'template' })], [], []);
    await expect(applyDraftPlan({ reviewedPlanBytes: none.bytes, planSha: none.sha, lev1: src, lev2: new FakeLev2([]) })).rejects.toThrow(/nothing to insert/);
  });
  it('a verify fingerprint mismatch rolls back', async () => {
    const db = new FakeLev2(guard, register);
    const { bytes, sha } = reviewed(lev1, guard, register);
    const lying: TxRunner = {
      transaction: (fn, opts) =>
        db.transaction((tx) => fn({ ...tx, query: async (s, p) => (s === VERIFY_INSERTED_DRAFTS_SQL ? ([{ id: 'a1', fingerprint: 'x' }, { id: 'a2', fingerprint: 'y' }] as never) : tx.query(s, p)) }), opts),
    };
    await expect(applyDraftPlan({ reviewedPlanBytes: bytes, planSha: sha, lev1: src, lev2: lying })).rejects.toThrow(/matching content/);
    expect(db.committed).toEqual(guard);
  });
});

describe('backup gate', () => {
  const dir = mkdtempSync(join(tmpdir(), 'draftsimport-'));
  writeFileSync(join(dir, 'ok.dump'), 'PGDMP\u0001rest');
  const list = () => ({ ok: true, output: ';     dbname: postgres\n327; 1259 1 TABLE public OmManualDraft postgres\n3777; 0 1 TABLE DATA public OmManualDraft postgres\n' });
  const lev2 = [l2({ id: 'wet', documentNumber: WET_MASTER, updatedAt: '2026-10-19T20:24:24.280Z' })];
  const copy = 'COPY public."OmManualDraft" (id, "documentNumber", "templateId", ctx, status, "updatedAt") FROM stdin;\nwet\t' + WET_MASTER + '\tx\t{}\tdraft\t2026-10-19 20:24:24.28\n\\.\n';
  it('accepts a dump whose books match the plan, refuses another count or set', () => {
    expect(parseDraftCopyIdentity(copy)).toEqual([{ id: 'wet', documentNumber: WET_MASTER, status: 'draft', updatedAt: '2026-10-19T20:24:24.280Z' }]);
    const expected = { rows: 1, sha256: lev2IdentityHash(lev2) };
    const readData = () => ({ ok: true, output: copy });
    expect(checkDraftBackupFile(join(dir, 'ok.dump'), { notOlderThanMs: 0, expectedDbName: 'postgres', expectedLev2: expected, list, readData })).toEqual([]);
    expect(checkDraftBackupFile(join(dir, 'ok.dump'), { notOlderThanMs: 0, expectedLev2: { ...expected, rows: 2 }, list, readData }).join(' ')).toMatch(/holds 1 books/);
    expect(checkDraftBackupFile(join(dir, 'ok.dump'), { notOlderThanMs: 0, expectedLev2: { ...expected, sha256: 'f'.repeat(64) }, list, readData }).join(' ')).toMatch(/sha256 mismatch/);
    const reg = () => ({ ok: true, output: ';     dbname: postgres\n3777; 0 1 TABLE DATA public DocumentRegisterEntry postgres\n' });
    expect(checkDraftBackupFile(join(dir, 'ok.dump'), { notOlderThanMs: 0, list: reg }).join(' ')).toMatch(/no TABLE DATA entry for public "OmManualDraft"/);
    expect(checkDraftBackupFile(undefined, { notOlderThanMs: 0 })[0]).toMatch(/--backup/);
  });
});

describe('report and open check', () => {
  it('report has the number/title/size/owner/ruling columns and every section', () => {
    const p = plan([book({ id: 'b-ok' }), book({ id: 't1', documentNumber: 'TEMPLATE::x', status: 'template' })]);
    const md = renderDraftReport(p, { planSha: 'a'.repeat(64), generatedAt: 'now' });
    expect(md).toContain('| number | title | size (bytes) | owner / updatedAt | ruling |');
    expect(md).toContain('skip (proposed)');
    for (const h of ['## Column mapping', '## CONFLICT', '## INSERT', '## SKIP_TEMPLATE', '## SKIP_PROTECTED', '## SKIP_TEST', '## Guarded Lev2 rows']) expect(md).toContain(h);
  });
  it('opens only INSERT books, refuses guarded numbers before loading, and reports load or render failures', async () => {
    const p = plan([book({ id: 'b1', documentNumber: 'MCI-PS-0000011-A-OMM-REV0.1' }), book({ id: 'b2', documentNumber: 'MCI-PS-0000012-B-OMM-REV0.1' }), book({ id: 'b3', documentNumber: WET_MASTER })]);
    const loaded: string[] = [];
    const res = await openCheck(p, {
      loadBook: async (n) => {
        loaded.push(n);
        return n.includes('0000012') ? null : { documentNumber: n, ctx: {}, fields: {}, customSections: {}, mediaMap: {}, cover: {}, revisionRows: [] };
      },
      render: () => '<html>ok</html>',
    });
    expect(loaded).not.toContain(WET_MASTER);
    expect(res.map((r) => [r.id, r.ok])).toEqual([['b1', true], ['b2', false]]);
    expect(openCheckRefuses(WET_MASTER)).toBe('protected-number');
    expect(openCheckRefuses('TEMPLATE::x')).toBe('guarded');
    expect(openCheckRefuses('MCI-TRT-0000562-OMM-REV0.1')).toBe('protected-0562-book');
  });
});

describe('r2: Lev1 twins resolved by skipping one (M1)', () => {
  const a = () => book({ id: 'twinA', documentNumber: 'MCI-CP-000001-VMS (A-OMM-REV0.1' });
  const b = () => book({ id: 'twinB', documentNumber: 'MCI-CP-000001-VMS (A)-OMM-REV0.1' });
  it('skipping one twin lets the other INSERT', () => {
    const p = plan([a(), b()], [], { rulings: { twinA: 'skip' } });
    expect(disp(p, 'twinA').disposition).toBe('SKIP_RULED');
    expect(disp(p, 'twinB').disposition).toBe('INSERT');
    expect(disp(p, 'twinB').reasons).toEqual([]);
    expect(draftBlockingCount(p)).toBe(0);
  });
  it('skipping both leaves nothing blocking', () => {
    const p = plan([a(), b()], [], { rulings: { twinA: 'skip', twinB: 'skip' } });
    expect(p.summary.SKIP_RULED).toBe(2);
    expect(draftBlockingCount(p)).toBe(0);
  });
  it('a protected or test twin does not block its pair; an exact Lev2 clash still does', () => {
    const p = plan([book({ id: 'p', documentNumber: 'MCI-TRT-0000562-X-OMM' }), book({ id: 'q', documentNumber: 'MCI-TRT-0000562-X OMM' })]);
    expect(p.summary.SKIP_PROTECTED).toBe(2);
    const t = plan([book({ id: 't', documentNumber: 'MCI-PS-9999997-OMM' }), book({ id: 'u', documentNumber: 'MCI-PS-9999997 OMM' })]);
    expect(t.summary.SKIP_TEST).toBe(2);
    const lev2 = [l2({ id: 'x', documentNumber: 'MCI-CP-000001-VMS (A)-OMM-REV0.1' })];
    expect(disp(plan([a(), b()], lev2, { rulings: { twinA: 'skip' } }), 'twinB').disposition).toBe('CONFLICT');
  });
});

describe('r2: clashes are skip-only (S1)', () => {
  it('ruled insert stays CONFLICT for book-key-twin, id-content-mismatch and template-clash', () => {
    const twin = plan([book({ id: 'k' , documentNumber: 'MCI-PS-1-A B'})], [l2({ id: 'x', documentNumber: 'MCI-PS-1-AB' })], { rulings: { k: 'insert' } });
    expect(disp(twin, 'k')).toMatchObject({ disposition: 'CONFLICT', reasons: ['book-key-twin'] });
    const b = book({ id: 'same' });
    const idm = plan([b], [l2({ id: 'same', documentNumber: b.documentNumber })], { rulings: { same: 'insert' } });
    expect(disp(idm, 'same')).toMatchObject({ disposition: 'CONFLICT', reasons: ['id-content-mismatch'] });
    const tpl = plan(
      [book({ id: 't', documentNumber: 'TEMPLATE::a', status: 'template' })],
      [l2({ id: 'lt', documentNumber: 'TEMPLATE:: a', status: 'template' })],
      { rulings: { t: 'insert' } }
    );
    expect(disp(tpl, 't')).toMatchObject({ disposition: 'CONFLICT', reasons: ['book-key-twin', 'template-clash'] });
  });
});

describe('r2: section PDF note and template-like numbers (S2)', () => {
  const media = JSON.stringify({
    s1: { pdfs: [{ id: 'a', fileName: 'a.pdf', byteSize: 10, dataUrl: '' }, { id: 'b', fileName: 'b.pdf', byteSize: 10, dataUrl: '', blob: { pathname: 'p/b.pdf', size: 10 } }] },
    s2: { pdfs: [{ id: 'c', fileName: 'c.pdf', byteSize: 10, dataUrl: 'data:application/pdf;base64,' + 'JVBERi0xLjQK'.repeat(4) }, { id: 'd', fileName: 'd.pdf', byteSize: 5, dataUrl: '' }] },
  });
  it('counts entries with neither bytes nor a blob and words the note neutrally', () => {
    const p = plan([book({ id: 'm', mediaMap: media })]);
    expect(disp(p, 'm').sectionPdfsWithoutFile).toBe(2);
    const md = renderDraftReport(p, { planSha: 'a'.repeat(64), generatedAt: 'now' });
    expect(md).toContain('2 section PDF entries have no stored file; the PDF is not part of this import');
    expect(md).toContain('## Section PDF entries without a stored file');
    expect(md).not.toMatch(/\b(lost|recover|re-attach)/i);
    expect(disp(plan([book({ id: 'z' })]), 'z').sectionPdfsWithoutFile).toBe(0);
  });
  it('a TEMPLATE-like number that is not a TEMPLATE:: record imports by default and shows ruling pending', () => {
    const p = plan([book({ id: 'w', documentNumber: 'MCI-TRT-TEMPLATE-WET-FULL RO SYS-OMM-REV0.1' })]);
    expect(disp(p, 'w').disposition).toBe('INSERT');
    expect(disp(p, 'w').warnings).toContain('template-like-number');
    expect(renderDraftReport(p, { planSha: 'a'.repeat(64), generatedAt: 'now' })).toContain('pending (VERT)');
    expect(disp(plan([book({ id: 'w', documentNumber: 'MCI-TRT-TEMPLATE-X' })], [], { rulings: { w: 'skip' } }), 'w').warnings).not.toContain('template-like-number');
  });
});

describe('r2: open-check renders through the builder load model (M2)', () => {
  it('a book saved with cover {} renders (builder newCover) instead of throwing', async () => {
    const { renderLoadedBook, builderStateForBook } = await import('@/lib/drafts-import/open-render');
    const doc = 'MCI-PS-0001222-VSS-SOLEDAD WTP-OMM-REV0.1';
    const loaded = { documentNumber: doc, ctx: { documentNumber: doc, num: doc, projectType: 'PS', client: 'VSS', description: 'SOLEDAD WTP' }, fields: {}, customSections: {}, mediaMap: {}, cover: {}, revisionRows: [], createdAt: new Date('2026-09-01T12:00:00Z'), updatedAt: new Date('2026-09-02T12:00:00Z') };
    const st = builderStateForBook(loaded, doc);
    expect(typeof st.cover.systemSpecs).toBe('string');
    expect(st.revisionRows.length).toBeGreaterThan(0);
    expect(renderLoadedBook(loaded).length).toBeGreaterThan(1000);
  });
  it('a Lev1-shaped book (old cover keys, Lev1 media with a PDF entry, custom sections) renders', async () => {
    const { renderLoadedBook, builderStateForBook } = await import('@/lib/drafts-import/open-render');
    const doc = 'MCI\u2013TRT-0000516\u2013PLAYA 3\u2013RO+BOOSTER\u2013OMM\u2013REVA';
    const loaded = {
      documentNumber: doc,
      ctx: { documentNumber: doc, num: doc, projectType: 'TRT', client: 'MIDDLE EAST INV', description: 'RO+BOOSTER', sectionOverrides: { hidden: [], titles: {}, numbers: {} } },
      fields: { s1: 'Intro text' },
      customSections: { '2': [{ id: 'c1', level: 2, sectionNum: '2.9', title: 'Extra', content: 'Body', insertAfter: '2.8' }] },
      mediaMap: { s1: { images: [{ id: 'i', dataUrl: 'data:image/png;base64,AAAA', caption: 'x' }], tables: [], alerts: [], pdfs: [{ id: 'p', fileName: 'cut.pdf', byteSize: 9, dataUrl: '' }], hmiPlates: [] } },
      cover: { projectTitle: 'PLAYA 3', systemSpecs: 'RO 100 GPM' },
      revisionRows: [{ rev: 'A', date: '2026-08-26', description: 'Issued', by: 'JH' }],
      createdAt: '2026-08-20T10:00:00.000Z',
      updatedAt: '2026-08-26T18:45:26.461Z',
    };
    const st = builderStateForBook(loaded as never, doc);
    expect(st.cover.projectTitle).toBe('PLAYA 3');
    expect(typeof st.cover.bannerTitle).toBe('string');
    expect(st.mediaMap.s1?.pdfs?.length).toBe(1);
    const html = renderLoadedBook(loaded as never);
    expect(html).toContain('PLAYA 3');
    expect(html).toContain('Intro text');
  });
});
