import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

type Row = Record<string, unknown> & { id: string; documentNumber: string };
type Entry = Record<string, unknown> & {
  id: string;
  documentNumber: string;
  baseKey: string;
  projectType: string;
  revision: string;
  status: 'Current' | 'Superseded';
  supersededBy: string | null;
};

const db = vi.hoisted(() => ({ rows: new Map<string, Row>(), seq: 0 }));
const reg = vi.hoisted(() => ({ entries: [] as Entry[], seq: 0, down: false }));
const who = vi.hoisted(() => ({ email: 'writer@motorcontrols.com' }));

vi.mock('next-auth', () => ({ getServerSession: async () => ({ user: { email: who.email } }) }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@/lib/drive-drafts', () => ({
  driveDraftsConfigured: () => false,
  saveDraftToDrive: vi.fn(),
  deleteDraftFromDrive: vi.fn(),
  findDraftFileId: vi.fn(),
  loadDraftFromDrive: vi.fn(),
  listDraftsFromDrive: async () => [],
}));
vi.mock('@/lib/prisma', () => {
  const omManualDraft = {
    findUnique: async ({ where }: { where: { documentNumber: string } }) => db.rows.get(where.documentNumber) ?? null,
    upsert: async ({
      where,
      create,
      update,
    }: {
      where: { documentNumber: string };
      create: Record<string, unknown>;
      update: Record<string, unknown>;
    }) => {
      const prev = db.rows.get(where.documentNumber);
      const now = new Date();
      const row = (
        prev ? { ...prev, ...update, updatedAt: now } : { id: 'r' + ++db.seq, createdAt: now, updatedAt: now, ...create }
      ) as Row;
      db.rows.set(where.documentNumber, row);
      return row;
    },
    create: async ({ data }: { data: Record<string, unknown> }) => {
      const now = new Date();
      const n = String(data.documentNumber);
      const row = { id: 'r' + ++db.seq, createdAt: now, updatedAt: now, ...data, documentNumber: n } as Row;
      db.rows.set(n, row);
      return row;
    },
    update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
      const prev = [...db.rows.values()].find((r) => r.id === where.id);
      if (!prev) throw new Error('Record to update not found.');
      const row = { ...prev, ...data, updatedAt: new Date() } as Row;
      db.rows.set(prev.documentNumber, row);
      return row;
    },
    deleteMany: async ({ where }: { where: { documentNumber: string } }) => ({
      count: db.rows.delete(where.documentNumber) ? 1 : 0,
    }),
  };
  return {
    isDatabaseConfigured: () => true,
    prisma: {
      omManualDraft,
      $queryRaw: async () => [],
      $executeRaw: async () => undefined,
      $transaction: async (
        fn: (tx: {
          omManualDraft: typeof omManualDraft;
          $executeRaw: (...a: unknown[]) => Promise<unknown>;
          $queryRaw: (...a: unknown[]) => Promise<unknown>;
        }) => Promise<unknown>
      ) => {
        const snapshot = new Map(db.rows);
        try {
          return await fn({
            omManualDraft,
            $executeRaw: async () => undefined,
            $queryRaw: async (...args: unknown[]) => {
              const values = args.slice(1);
              const n = String(values[0] ?? '');
              const row = db.rows.get(n);
              return row ? [{ id: row.id, updatedAt: row.updatedAt as Date, ctx: (row as { ctx?: unknown }).ctx }] : [];
            },
          });
        } catch (err) {
          db.rows = snapshot;
          throw err;
        }
      },
    },
  };
});
vi.mock('@/repositories/implementations/prisma-document-register-repository', () => ({
  getPrismaDocumentRegisterRepository: () => ({
    getByDocumentNumber: async (n: string) => reg.entries.find((e) => e.documentNumber === n) ?? null,
    getCurrentByBaseKey: async (k: string) => reg.entries.find((e) => e.baseKey === k && e.status === 'Current') ?? null,
    add: async (row: Record<string, unknown>) => {
      const e = { ...row, id: 'e' + ++reg.seq, status: 'Current', supersededBy: null } as Entry;
      reg.entries.push(e);
      return e;
    },
    remove: async (id: string) => {
      reg.entries = reg.entries.filter((e) => e.id !== id);
    },
    issueNextRevision: async (o: Record<string, unknown>) => {
      const prev = reg.entries.find((e) => e.documentNumber === o.fromNumber);
      if (prev) {
        prev.status = 'Superseded';
        prev.supersededBy = String(o.documentNumber);
      }
      const e = { ...o, id: 'e' + ++reg.seq, status: 'Current', supersededBy: null } as unknown as Entry;
      reg.entries.push(e);
      return e;
    },
  }),
}));

import { POST as SAVE } from '@/app/api/drafts/route';
import { POST as REVISE } from '@/app/api/drafts/revise/route';
import { parseDocumentNumber } from '@/domain/document-number';
import { copyBookToNewNumber, loadBook, renameBook } from '@/lib/draft-cabinet';
import { renderLoadedBook } from '@/lib/drafts-import/open-render';
import { getOmTemplate } from '@/lib/om-template';
import { builderEditState, hideSectionsEdit } from '@/lib/om-builder-edits';

/**
 * Books stored on another division's outline than their number says (FLOBOY-CORTEX: a FloBoy number
 * on the WET plh-goby outline; a PS master copied to a TRT number). Save, reopen, copy, Save As and
 * issue next revision must keep that outline and print the same TOC and headings. 2026-12-15:
 * issuing REV0.4 moved Cortex onto the FloBoy outline and it printed 1.4 skipped, sections twice and 8.0 lost.
 */
type Case = { name: string; division: string; number: (project: string, rev?: string) => string; ctx: Record<string, unknown> };
const CASES: Case[] = [
  { name: 'WET plh-goby on a FloBoy number', division: 'FB', number: (p, r = '0.1') => (p === '9999997' ? `FLOBOY-CORTEX-OMM-REV${r}` : `MCI-FB-${p}-XDIV PLH-OMM-REV${r}`), ctx: { projectType: 'TRT', wetTemplateId: 'plh-goby' } },
  { name: 'WET RO on a FloBoy number', division: 'FB', number: (p, r = '0.1') => `MCI-FB-${p}-XDIV RO-OMM-REV${r}`, ctx: { projectType: 'TRT', wetTemplateId: 'ro-template' } },
  { name: 'PS go-by copy on a TRT number', division: 'TRT', number: (p, r = '0.1') => `MCI-TRT-${p}-XDIV PS-OMM-REV${r}`, ctx: { projectType: 'PS', psTemplateId: 'ps-go-by', sourceOutline: true } },
  { name: 'FloBoy on a PS number', division: 'PS', number: (p, r = '0.1') => `MCI-PS-${p}-XDIV FB-OMM-REV${r}`, ctx: { projectType: 'FB' } },
  { name: 'PS go-by on a FloBoy number', division: 'FB', number: (p, r = '0.1') => `MCI-FB-${p}-XDIV PS-OMM-REV${r}`, ctx: { projectType: 'PS', psTemplateId: 'ps-go-by' } },
];

const req = (url: string, b: unknown) =>
  new Request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }) as unknown as NextRequest;
const stored = (n: string) => [...db.rows.values()].find((r) => r.documentNumber === n) as (Row & { ctx?: Record<string, unknown> }) | undefined;
const text = (s: string) => s.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

/** TOC lines and body headings, numbers included, as print shows them. */
function outline(row: Record<string, unknown> | undefined | null) {
  if (!row) return 'no book';
  const ctx = (row.ctx || {}) as Record<string, unknown>;
  const html = renderLoadedBook({ ...row, sectionOverrides: ctx.sectionOverrides } as never);
  const toc = [...html.matchAll(/class="toc-num"[^>]*>([^<]*)<\/span><span class="toc-title"[^>]*>([\s\S]*?)<\/span>/g)].map((m) => text(m[1]) + ' ' + text(m[2]));
  const heads = [...html.matchAll(/<h[1-6][^>]*data-sec="[^"]*"[^>]*>([\s\S]*?)<\/h[1-6]>/g)].map((m) => text(m[1]));
  return [...toc, '--', ...heads].join('\n');
}
const identity = (row: Record<string, unknown> | undefined | null) => {
  const c = ((row || {}).ctx || {}) as Record<string, unknown>;
  return { projectType: c.projectType, wetTemplateId: c.wetTemplateId, psTemplateId: c.psTemplateId, wspTemplateId: c.wspTemplateId };
};

function register(n: string, projectType: string) {
  const id = parseDocumentNumber(n);
  reg.entries.push({ id: 'e' + ++reg.seq, documentNumber: n, baseKey: id?.baseKey || n, projectType, revision: '0.1', status: 'Current', supersededBy: null });
}

/** Stored as it is in production: the outline it was built on, one section removed, one added. */
function storeSource(c: Case, n: string) {
  const ctx: Record<string, unknown> = { docType: 'OMM', ...c.ctx, documentNumber: n };
  const tpl = getOmTemplate(String(ctx.projectType), ctx as never);
  const hide = tpl.fixed.filter(([, level]) => level >= 2)[1]?.[0];
  const e = hide ? hideSectionsEdit(tpl, builderEditState({}, {}), [hide]) : { numbers: {}, hidden: [] as string[] };
  const row = {
    id: 'r-src-' + n,
    documentNumber: n,
    templateId: String(ctx.psTemplateId || ctx.wetTemplateId || 'issued'),
    ctx: { ...ctx, sectionOverrides: { hidden: e.hidden, titles: {}, numbers: e.numbers, removedAfter: {}, pages: {} } },
    fields: Object.fromEntries(tpl.fixed.map(([id]) => [id, 'Text of ' + id])),
    customSections: { 1: [{ id: 'c-xdiv', level: '2', title: 'Added Section', content: 'Added text.', sectionNum: '1.9', insertAfter: '1.8' }] },
    mediaMap: {},
    cover: {},
    revisionRows: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  db.rows.set(n, row as Row);
  register(n, c.division);
  return row;
}

beforeEach(() => {
  db.rows = new Map();
  db.seq = 0;
  reg.entries = [];
  reg.seq = 0;
  who.email = 'writer@motorcontrols.com';
});

describe.each(CASES)('$name keeps its outline', (c) => {
  it('through save, reopen, copy, Save As and issue next revision', async () => {
    const n = c.number('9999997');
    const src = storeSource(c, n);
    const want = outline(src);
    const wantId = identity(src);

    const body = { documentNumber: src.documentNumber, ctx: src.ctx, fields: src.fields, customSections: src.customSections, mediaMap: {}, cover: {}, revisionRows: [] };
    expect((await SAVE(req('http://localhost/api/drafts', { ...body, fields: { ...body.fields, s1: 'Saved again.' } }))).status, 'save').toBe(200);
    expect(identity(stored(n)), 'save: identity').toEqual(wantId);
    expect(outline(stored(n)), 'save: print').toBe(want);

    expect(outline(await loadBook(n)), 'reopen: print').toBe(want);

    const copy = c.number('9999996');
    await copyBookToNewNumber({ from: n, to: copy, email: who.email });
    expect(identity(stored(copy)), 'copy: identity').toMatchObject(wantId);
    expect(outline(stored(copy)), 'copy: print').toBe(want);

    const renamed = c.number('9999995');
    await renameBook({ from: copy, to: renamed, email: who.email });
    expect(identity(stored(renamed)), 'Save As: identity').toMatchObject(wantId);
    expect(outline(stored(renamed)), 'Save As: print').toBe(want);

    const res = await REVISE(req('http://localhost/api/drafts/revise', { from: n, revision: '0.2', ctx: {} }));
    expect(res.status, 'revise: ' + (res.status === 200 ? '' : JSON.stringify(await res.clone().json()))).toBe(200);
    const next = c.number('9999997', '0.2');
    expect(identity(stored(next)), 'revise: identity').toEqual(wantId);
    expect(outline(stored(next)), 'revise: print').toBe(want);
  });
});
