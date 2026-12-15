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
import { POST as OPEN_NEW } from '@/app/api/drafts/open-new/route';
import { POST as REVISE } from '@/app/api/drafts/revise/route';
import { parseDocumentNumber } from '@/domain/document-number';
import { copyBookToNewNumber, loadBook, renameBook } from '@/lib/draft-cabinet';
import { renderLoadedBook } from '@/lib/drafts-import/open-render';
import { printOutline } from '@/lib/print-outline';
import { getOmTemplate } from '@/lib/om-template';
import { builderEditState, hideSectionsEdit } from '@/lib/om-builder-edits';
import { restoreRemoved } from '@/lib/om-restore-removed';
import type { CustomSection } from '@/components/OmSectionInsert';

/**
 * Every O&M builder through every flow that sets or keeps a book's outline: new (Register & Open),
 * save, reopen, copy to a new number, Save As, issue next revision, restore a removed section.
 * Each must print the source book's TOC and body headings in the same order with the same numbers.
 * 2026-12-15: A revision of a book on another division's outline was issued on another outline and printed out of order.
 */
type Builder = { name: string; division: string; ctx: Record<string, unknown>; kind?: string };
const BUILDERS: Builder[] = [
  { name: 'PS go-by', division: 'PS', ctx: { projectType: 'PS', psTemplateId: 'ps-go-by' } },
  { name: 'PS housing unit', division: 'PS', ctx: { projectType: 'PS', psTemplateId: 'ps-housing-unit' } },
  { name: 'PS WTP', division: 'PS', ctx: { projectType: 'PS', psTemplateId: 'ps-wtp' } },
  { name: 'PS blank', division: 'PS', ctx: { projectType: 'PS', psTemplateId: 'blank' } },
  { name: 'FloBoy', division: 'FB', ctx: { projectType: 'FB' } },
  { name: 'CP VMS', division: 'CP', ctx: { projectType: 'CP', psTemplateId: 'cp-vms-omm' } },
  { name: 'WET RO', division: 'TRT', ctx: { projectType: 'TRT', wetTemplateId: 'ro-template' } },
  { name: 'WET plh-goby', division: 'TRT', ctx: { projectType: 'TRT', wetTemplateId: 'plh-goby' } },
  { name: 'WET MMF filter (MNT)', division: 'TRT', ctx: { projectType: 'TRT', wetTemplateId: 'mmf-filter-maint' }, kind: 'MNT' },
  { name: 'WET blank', division: 'TRT', ctx: { projectType: 'TRT', wetTemplateId: 'blank' } },
  { name: 'WSP Endurance (PS)', division: 'PS', ctx: { projectType: 'PS', wspTemplateId: 'wsp-endurance' }, kind: 'WSP' },
  { name: 'WSP WET blank', division: 'TRT', ctx: { projectType: 'TRT', wspTemplateId: 'wsp-trt-blank' }, kind: 'WSP' },
  { name: 'PCN', division: 'PS', ctx: { projectType: 'PS' }, kind: 'PCN' },
];

const num = (b: Builder, project: string, rev = '0.1') =>
  b.kind === 'PCN' ? (rev === '0.1' ? 'PCN-' + project : 'PCN-' + project + '-REV' + rev) :
  `MCI-${b.division}-${project}-GATE ${b.name.replace(/[^A-Z0-9 ]/gi, '').toUpperCase()}-${b.kind || 'OMM'}-REV${rev}`;

function register(n: string, projectType: string) {
  const id = parseDocumentNumber(n);
  reg.entries.push({ id: 'e' + ++reg.seq, documentNumber: n, baseKey: id?.baseKey || n, projectType, revision: '0.1', status: 'Current', supersededBy: null });
}

const req = (url: string, b: unknown) =>
  new Request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }) as unknown as NextRequest;
const stored = (n: string) => [...db.rows.values()].find((r) => r.documentNumber === n) as (Row & { ctx?: Record<string, unknown> }) | undefined;

/** TOC lines and body headings, numbers included, as print shows them. */
function outline(row: Record<string, unknown> | undefined | null) {
  if (!row) return 'no book';
  const ctx = (row.ctx || {}) as Record<string, unknown>;
  const o = printOutline(renderLoadedBook({ ...row, sectionOverrides: ctx.sectionOverrides } as never));
  return [...o.toc, '--', ...o.body.map((b) => b.replace(/ #\w+$/, ''))].join('\n');
}
const identity = (row: Record<string, unknown> | undefined | null) => {
  const c = ((row || {}).ctx || {}) as Record<string, unknown>;
  return { projectType: c.projectType, wetTemplateId: c.wetTemplateId, psTemplateId: c.psTemplateId, wspTemplateId: c.wspTemplateId };
};

/** A source book: the builder's outline with its second removable section removed and one added section. */
function sourceBook(b: Builder, n: string) {
  const ctx: Record<string, unknown> = { docType: b.kind || 'OMM', ...b.ctx, documentNumber: n };
  const tpl = getOmTemplate(String(ctx.projectType), { ...ctx, documentNumber: n } as never);
  const hide = tpl.fixed.filter(([, level]) => level >= 2)[1]?.[0];
  const e = hide ? hideSectionsEdit(tpl, builderEditState({}, {}), [hide]) : { numbers: {}, hidden: [] as string[] };
  const sectionOverrides = { hidden: e.hidden, titles: {}, numbers: e.numbers, removedAfter: {}, pages: {} };
  return {
    tpl,
    hide,
    body: {
      documentNumber: n,
      ctx: { ...ctx, sectionOverrides },
      fields: Object.fromEntries(tpl.fixed.map(([id]) => [id, `Text of ${id}`])),
      customSections: { 1: [{ id: 'c-gate', level: '2', title: 'Gate Added Section', content: 'Added text.', sectionNum: '1.9', insertAfter: '1.8' }] },
      mediaMap: {},
      cover: {},
      revisionRows: [],
    },
  };
}

beforeEach(() => {
  db.rows = new Map();
  db.seq = 0;
  reg.entries = [];
  reg.seq = 0;
  who.email = 'writer@motorcontrols.com';
});

describe.each(BUILDERS)('$name builder keeps its outline through every flow', (b) => {
  it('new, save, reopen, copy, Save As and issue next revision print the source outline', async () => {
    const n = num(b, '9999997');
    const { body } = sourceBook(b, n);
    const want = outline({ ...body, createdAt: new Date(), updatedAt: new Date() });
    const wantId = identity(body);

    // A PCN number is registered in the Document Number Generator before its book opens.
    if (b.kind === 'PCN') register(n, b.division);
    const opened = await OPEN_NEW(req('http://localhost/api/drafts/open-new' + (b.kind === 'PCN' ? '?row=existing' : ''), body));
    expect(opened.status, 'new: ' + (opened.status === 200 ? '' : JSON.stringify(await opened.json()))).toBe(200);
    expect(identity(stored(n)), 'new: identity').toEqual(wantId);
    expect(outline(stored(n)), 'new: print').toBe(want);

    expect((await SAVE(req('http://localhost/api/drafts', { ...body, fields: { ...body.fields, s1: 'Saved again.' } }))).status, 'save').toBe(200);
    expect(identity(stored(n)), 'save: identity').toEqual(wantId);
    expect(outline(stored(n)), 'save: print').toBe(want);

    expect(outline(await loadBook(n)), 'reopen: print').toBe(want);
    // A PCN number comes only from the register; it is not copied, renamed or revised.
    if (b.kind === 'PCN') return;

    const copy = num(b, '9999996');
    await copyBookToNewNumber({ from: n, to: copy, email: who.email });
    expect(identity(stored(copy)), 'copy: identity').toEqual(wantId);
    expect(outline(stored(copy)), 'copy: print').toBe(want);

    const renamed = num(b, '9999995');
    await renameBook({ from: copy, to: renamed, email: who.email });
    expect(identity(stored(renamed)), 'Save As: identity').toEqual(wantId);
    expect(outline(stored(renamed)), 'Save As: print').toBe(want);

    const res = await REVISE(req('http://localhost/api/drafts/revise', { from: n, revision: '0.2', ctx: {} }));
    expect(res.status, 'revise: ' + (res.status === 200 ? '' : JSON.stringify(await res.clone().json()))).toBe(200);
    const next = num(b, '9999997', '0.2');
    expect(identity(stored(next)), 'revise: identity').toEqual(wantId);
    expect(outline(stored(next)), 'revise: print').toBe(want);
  });

  it('restoring the removed section prints the outline it had before the removal', () => {
    const n = num(b, '9999997');
    const { body, tpl, hide } = sourceBook(b, n);
    if (!hide) return;
    const custom = body.customSections[1] as unknown as CustomSection[];
    const before = outline({ ...body, ctx: { ...body.ctx, sectionOverrides: { hidden: [], titles: {}, numbers: {}, removedAfter: {}, pages: {} } } });
    const so = body.ctx.sectionOverrides;
    const res = restoreRemoved({ fixed: tpl.fixed, customs: custom, numberOverrides: so.numbers, parentTitles: tpl.parentHeadings }, so.hidden, [hide]);
    const after = outline({
      ...body,
      customSections: { 1: res.customs },
      ctx: { ...body.ctx, sectionOverrides: { ...so, hidden: res.hidden, numbers: res.numberOverrides } },
    });
    expect(after).toBe(before);
  });
});
