import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  assertSweepablePath,
  collectReferencedPathnames,
  cronAuthorized,
  runSweep,
  extractBlobPathnames,
  redactAuditText,
  SWEEP_AUDIT_SAMPLE,
  type ListedBlob,
  type SweepAuditRecord,
  type SweepDeps,
} from '@/lib/pdf-blob-sweep';
import { PDF_BLOB_ORPHAN_GRACE_MS } from '@/lib/pdf-blob-config';
import { uploadPdfAndScheduleSave } from '@/lib/pdf-blob-client';

const NOW = Date.parse('2026-10-18T12:00:00Z');
const OLD = new Date(NOW - PDF_BLOB_ORPHAN_GRACE_MS - 60_000);
const NEW = new Date(NOW - 60_000);
const blob = (pathname: string, uploadedAt: Date = OLD): ListedBlob => ({ pathname, size: 10, uploadedAt });
const draft = (pathnameOrUrl: string) => ({
  mediaMap: { 'sec-6': { pdfs: [{ id: 'a', fileName: 'a.pdf', blob: { pathname: pathnameOrUrl, size: 10 } }] } },
});

function deps(blobs: ListedBlob[], drafts: unknown[], pageSize = 1000) {
  const del = vi.fn(async (paths: string[]) => void paths);
  const listPage = vi.fn(async (cursor?: string) => {
    const start = cursor ? Number(cursor) : 0;
    const page = blobs.slice(start, start + pageSize);
    const next = start + pageSize;
    return { blobs: page, cursor: next < blobs.length ? String(next) : undefined, hasMore: next < blobs.length };
  });
  const rows: SweepAuditRecord[] = [];
  const audit = {
    write: vi.fn(async (rec: SweepAuditRecord) => {
      rows.push(rec);
      return String(rows.length - 1);
    }),
    finish: vi.fn(async (id: string, rec: SweepAuditRecord) => {
      rows[Number(id)] = rec;
    }),
  };
  const d: SweepDeps = { listPage, loadDrafts: async () => drafts, del, audit, now: () => NOW };
  return { d, del, listPage, audit, rows };
}

// Enough referenced blobs that one orphan stays under the 25% breaker.
const filler = Array.from({ length: 8 }, (_, i) => `om-pdfs/keep-${i}.pdf`);
const fillerDrafts = filler.map(draft);

describe('assertSweepablePath', () => {
  it('accepts om-pdfs/ PDFs only', () => {
    expect(() => assertSweepablePath('om-pdfs/x/a.pdf')).not.toThrow();
    for (const p of ['library/cutsheet.pdf', 'library/om-pdfs/a.pdf', 'other/a.pdf', 'om-pdfs/../library/a.pdf', 'om-pdfs/a.txt', '', 42]) {
      expect(() => assertSweepablePath(p)).toThrow();
    }
  });
});

describe('references', () => {
  it('normalizes full blob URLs to pathnames', () => {
    expect(extractBlobPathnames('https://abc.private.blob.vercel-storage.com/om-pdfs/u/a%20b.pdf?x=1')).toContain('om-pdfs/u/a b.pdf');
    expect(extractBlobPathnames('https://abc.blob.vercel-storage.com/om-pdfs%2Fu%2Fc.pdf')).toContain('om-pdfs/u/c.pdf');
    expect(extractBlobPathnames('om-pdfs/u/a.pdf')).toEqual(['om-pdfs/u/a.pdf']);
    expect(extractBlobPathnames('library/a.pdf')).toEqual([]);
  });
  it('finds pathnames embedded in rich-text HTML', () => {
    const html = '<p>See <a href="https://x.public.blob.vercel-storage.com/om-pdfs/foo-abc.pdf">cutsheet</a> and om-pdfs/bar-1.pdf.</p>';
    const got = extractBlobPathnames(html);
    expect(got).toContain('om-pdfs/foo-abc.pdf');
    expect(got).toContain('om-pdfs/bar-1.pdf');
    expect(got.some((p) => /[."']$/.test(p) && !p.endsWith('.pdf'))).toBe(false);
    expect(got.every((p) => p.endsWith('.pdf'))).toBe(true);
  });
  it('emits every .pdf-terminated candidate (names containing ".pdf")', () => {
    const got = extractBlobPathnames('om-pdfs/report.pdf-AbC1.pdf');
    expect(got).toContain('om-pdfs/report.pdf-AbC1.pdf');
    expect(got).toContain('om-pdfs/report.pdf');
  });
  it('keeps both of two space-separated paths', () => {
    const got = extractBlobPathnames('om-pdfs/a.pdf om-pdfs/b.pdf');
    expect(got).toContain('om-pdfs/a.pdf');
    expect(got).toContain('om-pdfs/b.pdf');
  });
  it('finds references anywhere in the draft JSON', () => {
    const refs = collectReferencedPathnames([draft('om-pdfs/a.pdf'), { customSections: { x: [{ note: 'om-pdfs/b.pdf' }] } }]);
    expect([...refs].sort()).toEqual(['om-pdfs/a.pdf', 'om-pdfs/b.pdf']);
  });
});

describe('runSweep', () => {
  it('deletes only old, unreferenced om-pdfs/ blobs', async () => {
    const { d, del } = deps(
      [...filler.map((p) => blob(p)), blob('om-pdfs/orphan.pdf'), blob('om-pdfs/fresh.pdf', NEW)],
      fillerDrafts
    );
    const r = await runSweep(d, { dryRun: false });
    expect(r.aborted).toBeUndefined();
    expect(r.referenced).toBe(8);
    expect(r.tooNew).toBe(1);
    expect(del).toHaveBeenCalledTimes(1);
    expect(del.mock.calls[0][0]).toEqual(['om-pdfs/orphan.pdf']);
  });

  it('keeps a blob when the draft stores only its full URL', async () => {
    const { d, del } = deps(
      [...filler.map((p) => blob(p)), blob('om-pdfs/u/by-url.pdf')],
      [...fillerDrafts, draft('https://abc.private.blob.vercel-storage.com/om-pdfs/u/by-url.pdf')]
    );
    const r = await runSweep(d, { dryRun: false });
    expect(r.orphans).toEqual([]);
    expect(del).not.toHaveBeenCalled();
  });

  it('never deletes library/ or other prefixes, even if they appear in the listing', async () => {
    const { d, del } = deps(
      [...filler.map((p) => blob(p)), blob('library/cutsheet.pdf'), blob('other/x.pdf'), blob('om-pdfs/orphan.pdf')],
      fillerDrafts
    );
    const r = await runSweep(d, { dryRun: false, force: true });
    expect(r.outsidePrefix).toBe(2);
    const deleted = del.mock.calls.flatMap((c) => c[0]);
    expect(deleted).toEqual(['om-pdfs/orphan.pdf']);
    expect(deleted.some((p) => !p.startsWith('om-pdfs/'))).toBe(false);
  });

  it('keeps a blob referenced only inside rich-text HTML', async () => {
    const { d, del } = deps(
      [...filler.map((p) => blob(p)), blob('om-pdfs/foo-abc.pdf')],
      [...fillerDrafts, { fields: { note: '<a href="https://x.public.blob.vercel-storage.com/om-pdfs/foo-abc.pdf">x</a>' } }]
    );
    const r = await runSweep(d, { dryRun: false });
    expect(r.orphans).toEqual([]);
    expect(del).not.toHaveBeenCalled();
  });

  it('keeps a blob whose name contains ".pdf" before the suffix', async () => {
    const { d, del } = deps(
      [...filler.map((p) => blob(p)), blob('om-pdfs/report.pdf-AbC1.pdf')],
      [...fillerDrafts, draft('om-pdfs/report.pdf-AbC1.pdf')]
    );
    const r = await runSweep(d, { dryRun: false });
    expect(r.orphans).toEqual([]);
    expect(del).not.toHaveBeenCalled();
  });

  it('ratio breaker is skipped for small listings (3 blobs, 1 orphan)', async () => {
    const { d, del } = deps(
      [blob('om-pdfs/k1.pdf'), blob('om-pdfs/k2.pdf'), blob('om-pdfs/o.pdf')],
      [draft('om-pdfs/k1.pdf'), draft('om-pdfs/k2.pdf')]
    );
    const r = await runSweep(d, { dryRun: false });
    expect(r.aborted).toBeUndefined();
    expect(del.mock.calls[0][0]).toEqual(['om-pdfs/o.pdf']);
  });

  it('dry run deletes nothing', async () => {
    const { d, del } = deps([...filler.map((p) => blob(p)), blob('om-pdfs/orphan.pdf')], fillerDrafts);
    const r = await runSweep(d, { dryRun: true });
    expect(r.orphans).toHaveLength(1);
    expect(del).not.toHaveBeenCalled();
  });

  it('follows list() pagination', async () => {
    const { d, listPage } = deps([...filler.map((p) => blob(p)), blob('om-pdfs/orphan.pdf')], fillerDrafts, 3);
    const r = await runSweep(d, { dryRun: true });
    expect(listPage).toHaveBeenCalledTimes(3);
    expect(r.scanned).toBe(9);
  });

  it('breaker: no draft rows while blobs exist aborts with no deletes', async () => {
    const { d, del } = deps([blob('om-pdfs/a.pdf')], []);
    const r = await runSweep(d, { dryRun: false });
    expect(r.aborted).toMatch(/no draft rows/);
    expect(del).not.toHaveBeenCalled();
  });

  it('breaker: more than 25% orphans aborts unless forced (20+ blobs)', async () => {
    const keepP = Array.from({ length: 14 }, (_, i) => `om-pdfs/k${i}.pdf`);
    const blobs = [...keepP.map((p) => blob(p)), ...Array.from({ length: 6 }, (_, i) => blob(`om-pdfs/o${i}.pdf`))];
    const a = deps(blobs, keepP.map(draft));
    expect((await runSweep(a.d, { dryRun: false })).aborted).toBeTruthy();
    expect(a.del).not.toHaveBeenCalled();
    const b = deps(blobs, keepP.map(draft));
    expect((await runSweep(b.d, { dryRun: false, force: true })).deleted).toHaveLength(6);
  });

  it('breaker: more than 50 orphans aborts', async () => {
    const keep = Array.from({ length: 400 }, (_, i) => `om-pdfs/k${i}.pdf`);
    const orphans = Array.from({ length: 51 }, (_, i) => blob(`om-pdfs/o${i}.pdf`));
    const { d, del } = deps([...keep.map((p) => blob(p)), ...orphans], keep.map(draft));
    expect((await runSweep(d, { dryRun: false })).aborted).toMatch(/51/);
    expect(del).not.toHaveBeenCalled();
  });

  it('a failing draft query deletes nothing', async () => {
    const { d, del } = deps([blob('om-pdfs/a.pdf')], []);
    d.loadDrafts = async () => {
      throw new Error('db down');
    };
    await expect(runSweep(d, { dryRun: false, force: true })).rejects.toThrow();
    expect(del).not.toHaveBeenCalled();
  });
});

describe('library/ is never a delete candidate', () => {
  const lib = ['library/cutsheet.pdf', 'library/om-pdfs/a.pdf', 'library/x/om-pdfs/b.pdf'];
  for (const dryRun of [true, false]) {
    it(`old, unreferenced library/ blobs (dryRun ${dryRun}, forced)`, async () => {
      const { d, del, rows } = deps([...filler.map((p) => blob(p)), ...lib.map((p) => blob(p)), blob('om-pdfs/o.pdf')], fillerDrafts);
      const r = await runSweep(d, { dryRun, force: true });
      expect(r.outsidePrefix).toBe(lib.length);
      expect(r.orphans.map((o) => o.pathname)).toEqual(['om-pdfs/o.pdf']);
      const candidates = [...r.orphans.map((o) => o.pathname), ...del.mock.calls.flat(2), ...rows.flatMap((x) => x.orphanSample)];
      expect(candidates.some((p) => p.includes('library/'))).toBe(false);
    });
  }
});

describe('sweep audit record', () => {
  it('dry run writes one finished row with totals, sample, mode and times', async () => {
    const { d, audit, rows } = deps([...filler.map((p) => blob(p)), blob('om-pdfs/orphan.pdf'), blob('library/a.pdf')], fillerDrafts);
    expect((await runSweep(d, { dryRun: true })).audit).toBe('saved');
    expect(audit.write).toHaveBeenCalledTimes(1);
    expect(audit.finish).not.toHaveBeenCalled();
    expect(rows[0]).toEqual({
      mode: 'dry',
      forced: false,
      startedAt: new Date(NOW),
      endedAt: new Date(NOW),
      scanned: 10,
      referenced: 8,
      tooNew: 0,
      outsidePrefix: 1,
      draftRows: 8,
      orphanCount: 1,
      orphanSample: ['om-pdfs/orphan.pdf'],
      deletedCount: 0,
      breaker: null,
      errors: [],
    });
  });

  it('caps the orphan sample but keeps the full count and the breaker', async () => {
    const keep = Array.from({ length: 400 }, (_, i) => `om-pdfs/k${i}.pdf`);
    const orphans = Array.from({ length: 70 }, (_, i) => blob(`om-pdfs/o${i}.pdf`));
    const { d, rows } = deps([...keep.map((p) => blob(p)), ...orphans], keep.map(draft));
    await runSweep(d, { dryRun: true });
    expect(rows[0].orphanCount).toBe(70);
    expect(rows[0].orphanSample).toHaveLength(SWEEP_AUDIT_SAMPLE);
    expect(rows[0].breaker).toMatch(/70/);
  });

  it('dry run still returns its summary when the audit write fails', async () => {
    const { d, audit } = deps([...filler.map((p) => blob(p)), blob('om-pdfs/orphan.pdf')], fillerDrafts);
    const log = vi.fn();
    d.log = log;
    audit.write.mockRejectedValueOnce(new Error('relation "SweepAudit" does not exist'));
    const r = await runSweep(d, { dryRun: true });
    expect(r.aborted).toBeUndefined();
    expect(r.audit).toBe('failed');
    expect(r.orphans).toHaveLength(1);
    expect(log.mock.calls.some((c) => /audit write failed/.test(c[0]))).toBe(true);
  });

  it('real mode deletes nothing when the audit write fails', async () => {
    const { d, del, audit } = deps([...filler.map((p) => blob(p)), blob('om-pdfs/orphan.pdf')], fillerDrafts);
    audit.write.mockRejectedValueOnce(new Error('db down'));
    const r = await runSweep(d, { dryRun: false, force: true });
    expect(r.aborted).toMatch(/audit record could not be written/);
    expect(r.audit).toBe('failed');
    expect(r.deleted).toEqual([]);
    expect(del).not.toHaveBeenCalled();
  });

  it('real mode writes before deleting, then finishes the row with the outcome', async () => {
    const order: string[] = [];
    const { d, audit, rows } = deps([...filler.map((p) => blob(p)), blob('om-pdfs/orphan.pdf')], fillerDrafts);
    audit.write.mockImplementationOnce(async (rec) => {
      order.push('write');
      rows.push(rec);
      return '0';
    });
    d.del = async () => void order.push('del');
    await runSweep(d, { dryRun: false });
    expect(order).toEqual(['write', 'del']);
    expect(audit.write.mock.calls[0][0]).toMatchObject({ mode: 'real', endedAt: null, deletedCount: 0 });
    expect(rows[0]).toMatchObject({ mode: 'real', endedAt: new Date(NOW), deletedCount: 1, errors: [] });
  });

  it('a finish() failure after the deletes keeps the report, logs a redacted line, and audit stays saved', async () => {
    const { d, audit } = deps([...filler.map((p) => blob(p)), blob('om-pdfs/orphan.pdf')], fillerDrafts);
    const log = vi.fn();
    d.log = log;
    audit.finish.mockRejectedValueOnce(new Error('update failed https://db.example.com/x?token=abc123'));
    const r = await runSweep(d, { dryRun: false });
    expect(r.deleted).toEqual(['om-pdfs/orphan.pdf']);
    expect(r.aborted).toBeUndefined();
    expect(r.audit).toBe('saved');
    const line = log.mock.calls.map((c) => c[0] as string).find((m) => /audit finish failed/.test(m));
    expect(line).toBeDefined();
    expect(line).not.toMatch(/https?:|abc123/);
  });

  it('stores errors without URLs or secrets', () => {
    const msg = 'del failed for https://abc.private.blob.vercel-storage.com/om-pdfs/a.pdf?token=vercel_blob_rw_XYZ Bearer abc123';
    const out = redactAuditText(msg);
    expect(out).not.toMatch(/https?:|vercel_blob_rw|XYZ|abc123/);
    expect(redactAuditText('x'.repeat(1000))).toHaveLength(300);
  });
});

describe('cronAuthorized', () => {
  it('requires the exact Bearer secret and fails closed without one', () => {
    expect(cronAuthorized('Bearer s3cret', 's3cret')).toBe(true);
    expect(cronAuthorized('Bearer wrong', 's3cret')).toBe(false);
    expect(cronAuthorized('Bearer s3cret-longer', 's3cret')).toBe(false);
    expect(cronAuthorized(null, 's3cret')).toBe(false);
    expect(cronAuthorized('Bearer ', '')).toBe(false);
    expect(cronAuthorized('Bearer undefined', undefined)).toBe(false);
  });
});

describe('save after attach', () => {
  afterEach(() => vi.restoreAllMocks());
  const file = { name: 'a.pdf', size: 10 } as File;

  it('requests a draft save only after a successful upload', async () => {
    const order: string[] = [];
    const requestSave = vi.fn(() => order.push('save'));
    const ref = await uploadPdfAndScheduleSave(file, {
      upload: async () => {
        order.push('upload');
        return { pathname: 'om-pdfs/a.pdf', size: 10 };
      },
      schedule: (fn) => fn(),
      requestSave,
    });
    expect(ref.pathname).toBe('om-pdfs/a.pdf');
    expect(order).toEqual(['upload', 'save']);
  });

  it('does not request a save when the upload fails', async () => {
    const requestSave = vi.fn();
    await expect(
      uploadPdfAndScheduleSave(file, {
        upload: async () => {
          throw new Error('upload failed');
        },
        schedule: (fn) => fn(),
        requestSave,
      })
    ).rejects.toThrow('upload failed');
    expect(requestSave).not.toHaveBeenCalled();
  });
});
