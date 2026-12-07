/**
 * Create-from-master and Copy to new number are one exact copy.
 *
 * Prod 2026-12-07: MCI–TRT-0000562 was created from UNNUMBERED-cnztfb3wvftg6ete7ccg
 * (PS go-by). The number's division was written onto the book and the outline was
 * then read against the TRT built-in list, so sections dropped and a later save
 * stored derived numbers. Copy to new number (a master goes through the same store
 * as create-from-master) keeps the source outline. Opening it and saving with no
 * edits does not write a new number map.
 */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applyDraftToState, normalizeContext, type LoadedDraft } from '@/lib/om-builder-model';
import { bookIdentity } from '@/lib/om-book-identity';
import { copyBookToNewNumber } from '@/lib/draft-cabinet';
import { displayDensifiedFromState } from '@/lib/om-major-headings';
import { getOmTemplate } from '@/lib/om-template';
import { reconcileSavePayload, storedPayloadFromDraft, type OpenedSaveSlice } from '@/lib/om-save-payload';
import { buildEffectiveToc, normalizeSectionOverrides, type SectionOverrides } from '@/lib/om-section-overrides';

type Row = Record<string, unknown> & { id: string; documentNumber: string };
type Entry = { id: string; documentNumber: string; baseKey: string; status: string } & Record<string, unknown>;
type Cust = { id?: string; title?: string; level?: number; sectionNum?: string; insertAfter?: string };

const db = vi.hoisted(() => ({ rows: new Map<string, Row>(), seq: 0 }));
const reg = vi.hoisted(() => ({ entries: [] as Entry[], seq: 0 }));

const { omManualDraft } = vi.hoisted(() => {
  const omManualDraft = {
    findUnique: async ({ where }: { where: { documentNumber: string } }) => db.rows.get(where.documentNumber) ?? null,
    findMany: async () => [...db.rows.values()],
    create: async ({ data }: { data: Record<string, unknown> }) => {
      const now = new Date();
      const row = { id: 'r' + ++db.seq, createdAt: now, updatedAt: now, ...data, documentNumber: String(data.documentNumber) } as Row;
      db.rows.set(String(data.documentNumber), row);
      return row;
    },
    upsert: async ({ where, create, update }: { where: { documentNumber: string }; create: Record<string, unknown>; update: Record<string, unknown> }) => {
      const prev = db.rows.get(where.documentNumber);
      if (!prev) return omManualDraft.create({ data: create });
      const row = { ...prev, ...update, updatedAt: new Date() } as Row;
      db.rows.set(where.documentNumber, row);
      return row;
    },
    deleteMany: async ({ where }: { where: { documentNumber: string } }) => ({ count: db.rows.delete(where.documentNumber) ? 1 : 0 }),
  };
  return { omManualDraft };
});

vi.mock('@/lib/prisma', () => ({
  isDatabaseConfigured: () => true,
  prisma: { omManualDraft, $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn({ omManualDraft }) },
}));
vi.mock('@/repositories/implementations/prisma-document-register-repository', () => ({
  registerCurrentConflictMessage: (n: string) => `${n} is already Current in the register.`,
  getPrismaDocumentRegisterRepository: () => ({
    getByDocumentNumber: async (n: string) => reg.entries.find((e) => e.documentNumber === n) ?? null,
    getCurrentByBaseKey: async (k: string) => reg.entries.find((e) => e.baseKey === k && e.status === 'Current') ?? null,
    add: async (e: Omit<Entry, 'id'>) => {
      const row = { ...e, id: 'reg' + ++reg.seq } as Entry;
      reg.entries.push(row);
      return row;
    },
    remove: async (id: string) => {
      reg.entries = reg.entries.filter((e) => e.id !== id);
    },
  }),
}));
vi.mock('@/lib/drive-drafts', () => ({
  driveDraftsConfigured: () => false,
  saveDraftToDrive: vi.fn(),
  deleteDraftFromDrive: vi.fn(),
  findDraftFileId: vi.fn(),
  loadDraftFromDrive: vi.fn(),
  listDraftsFromDrive: async () => [],
}));

const EMAIL = 'writer@motorcontrols.com';
const MASTER_NUM = 'UNNUMBERED-cnztfb3wvftg6ete7ccg';
const TRT_NUM = 'MCI\u2013TRT-0000562\u2013SNDL\u2013STL\u2013OMM\u2013REV0.1';
const PS_NUM = 'MCI\u2013PS-0000999\u2013NEW\u2013JOB\u2013OMM\u2013REV0.1';
const FORMER_NUM = 'MCI\u2013PS-0000001\u2013OLD\u2013JOB\u2013OMM\u2013REV0';
const WET_MASTER = 'UNNUMBERED-wetmasteroutline00001';

type FixtureBook = { templateId?: string; ctx: Record<string, unknown>; customSections: Record<string, Cust[]> };
const fixture = JSON.parse(readFileSync(new URL('./fixtures/exact-copy-trt562.json', import.meta.url), 'utf8')) as {
  master: FixtureBook;
  trt562: FixtureBook;
};

function seed(row: Row) {
  db.rows.set(row.documentNumber, row);
}

function snap(n: string): string {
  return JSON.stringify(db.rows.get(n));
}

function outlineOf(overrides: unknown) {
  const o = normalizeSectionOverrides(overrides);
  return {
    numbers: o.numbers,
    hidden: [...o.hidden],
    removedAfter: { ...(o.removedAfter || {}) },
    landscape: [...(o.landscape || [])],
    titles: { ...o.titles },
  };
}

function customsOf(raw: unknown): { id: string; title: string; level: number; sectionNum: string; insertAfter: string }[] {
  const buckets = raw && typeof raw === 'object' ? (raw as Record<string, Cust[]>) : {};
  const out: { id: string; title: string; level: number; sectionNum: string; insertAfter: string }[] = [];
  for (const key of Object.keys(buckets).sort((a, b) => Number(a) - Number(b))) {
    for (const s of buckets[key] || []) {
      out.push({
        id: String(s.id || ''),
        title: String(s.title || ''),
        level: Number(s.level || 0),
        sectionNum: String(s.sectionNum || ''),
        insertAfter: String(s.insertAfter || ''),
      });
    }
  }
  return out;
}

function openSlice(book: { documentNumber: string; ctx: Record<string, unknown>; fields?: unknown; customSections?: unknown; mediaMap?: unknown; cover?: unknown; revisionRows?: unknown }): OpenedSaveSlice {
  const ctx = { ...book.ctx, documentNumber: book.documentNumber, num: book.documentNumber };
  const parsed = normalizeContext(ctx);
  if (!parsed) throw new Error('unreadable book');
  const draft = {
    fields: (book.fields || {}) as Record<string, string>,
    customSections: book.customSections,
    sectionOverrides: book.ctx.sectionOverrides,
    mediaMap: book.mediaMap,
    cover: book.cover,
    revisionRows: book.revisionRows,
    ctx,
  } as LoadedDraft;
  const opened = applyDraftToState(parsed, draft, {
    setFields: () => undefined,
    setMediaMap: () => undefined,
    setCustomSections: () => undefined,
    setCover: () => undefined,
    setRevisionRows: () => undefined,
    setCtx: () => undefined,
    setSectionOverrides: () => undefined,
  });
  return { ...opened, ctx: parsed as unknown as Record<string, unknown> };
}

/** The outline the builder paints: TOC numbers and titles after open, on the book's own skeleton. */
function renderedOutline(book: Parameters<typeof openSlice>[0]): string[] {
  const slice = openSlice(book);
  const ctx = slice.ctx || {};
  const tpl = getOmTemplate(String(ctx.projectType || ''), {
    wetTemplateId: ctx.wetTemplateId as string | undefined,
    psTemplateId: ctx.psTemplateId as string | undefined,
    blankDocument: ctx.blankDocument as boolean | undefined,
    docType: ctx.docType as string | undefined,
    documentNumber: ctx.documentNumber as string | undefined,
    wspTemplateId: ctx.wspTemplateId as string | undefined,
    sourceOutline: ctx.sourceOutline,
  });
  const overrides = (slice.sectionOverrides || {}) as SectionOverrides;
  const customs = (slice.customSections || {}) as Record<number, Cust[]>;
  const dens = displayDensifiedFromState({
    tpl,
    customSections: customs as never,
    sectionOverrides: overrides,
    fields: (slice.fields || {}) as Record<string, string>,
    mediaMap: (slice.mediaMap || {}) as never,
  });
  return buildEffectiveToc(
    tpl.officialToc,
    tpl.fixed,
    { ...overrides, numbers: dens.numbers },
    dens.customSections as never,
    tpl.parentHeadings,
    dens.unnumbered
  ).map((e) => `${e.level}|${e.num}|${e.title}`);
}

function savedAfterOpen(book: Parameters<typeof openSlice>[0]) {
  const slice = openSlice(book);
  const stored = storedPayloadFromDraft({
    ctx: book.ctx,
    fields: (book.fields || {}) as Record<string, string>,
    customSections: book.customSections,
    sectionOverrides: book.ctx.sectionOverrides,
    mediaMap: book.mediaMap,
    cover: book.cover,
    revisionRows: book.revisionRows,
  });
  return reconcileSavePayload({ stored, opened: slice, current: slice });
}

beforeEach(() => {
  db.rows = new Map();
  db.seq = 0;
  reg.entries = [];
  reg.seq = 0;
});

describe('exact copy keeps the source outline', () => {
  const masterCtx = () => ({ ...fixture.master.ctx, manualStatus: 'Master' as const });

  function seedMaster() {
    seed({
      id: 'master',
      documentNumber: MASTER_NUM,
      templateId: 'ps-go-by',
      ctx: masterCtx(),
      fields: { s1: 'Body stays.' },
      customSections: fixture.master.customSections,
      mediaMap: { s1: { images: [{ id: 'img-master', dataUrl: 'data:image/png;base64,AAAA' }], tables: [], alerts: [], pdfs: [] } },
      cover: { projectTitle: 'Old title', bannerTitle: 'KEEP', systemImageDataUrl: 'data:image/png;base64,BBBB' },
      revisionRows: [{ issue: 'IFR', revision: '0', date: '01/01/2026', description: 'Old' }],
      status: 'draft',
      createdBy: 'seed@example.com',
      updatedBy: 'seed@example.com',
      createdAt: new Date('2026-11-12T06:00:00Z'),
      updatedAt: new Date('2026-11-12T06:00:00Z'),
    });
  }

  it('Copy to new number from the PS master onto a TRT number, then open and save, matches the master outline', async () => {
    seedMaster();
    const before = snap(MASTER_NUM);
    await copyBookToNewNumber({ from: MASTER_NUM, to: TRT_NUM, email: EMAIL });
    expect(snap(MASTER_NUM)).toBe(before);
    const copy = db.rows.get(TRT_NUM)!;
    const ctx = copy.ctx as Record<string, unknown>;
    expect(ctx.projectType).toBe('PS');
    expect(ctx.psTemplateId).toBe('ps-go-by');
    expect(ctx.wetTemplateId).toBeUndefined();
    expect(ctx.client).toBe('');
    expect(ctx.description).toBe('');
    expect(ctx.projectNumber).toBe('0000562');
    expect(ctx.revision).toBe('0.1');
    expect(ctx.manualStatus).toBeUndefined();
    expect(String(ctx.fromMaster || '')).toContain(MASTER_NUM);
    expect(outlineOf(ctx.sectionOverrides)).toEqual(outlineOf(fixture.master.ctx.sectionOverrides));
    expect(customsOf(copy.customSections)).toEqual(customsOf(fixture.master.customSections));
    expect(copy.fields).toEqual({ s1: 'Body stays.' });
    expect(JSON.stringify(copy.mediaMap)).toContain('img-master');
    expect(copy.revisionRows).toEqual([]);
    expect((copy.cover as { projectTitle?: string; bannerTitle?: string }).projectTitle).toBe('');
    expect((copy.cover as { bannerTitle?: string }).bannerTitle).toBe('KEEP');

    const masterBook = db.rows.get(MASTER_NUM)!;
    expect(renderedOutline(copy as never)).toEqual(renderedOutline(masterBook as never));
    const saved = savedAfterOpen(copy as never);
    expect(outlineOf(saved.sectionOverrides)).toEqual(outlineOf(fixture.master.ctx.sectionOverrides));
    expect(customsOf(saved.customSections)).toEqual(customsOf(fixture.master.customSections));
    expect(outlineOf(ctx.sectionOverrides).numbers).not.toEqual(outlineOf(fixture.trt562.ctx.sectionOverrides).numbers);
    expect(outlineOf(ctx.sectionOverrides).hidden).not.toContain('s3_1');
    expect(renderedOutline(copy as never).join('\n')).toContain('Nanofiltration System Description');
    expect(renderedOutline(copy as never).join('\n')).toContain('UF System Components');
    expect(renderedOutline(copy as never).join('\n')).toContain('Ultraviolet Purifier System');
  });

  it('a book stored as TRT with only the PS template still opens and saves the master outline', () => {
    const stamped = {
      documentNumber: TRT_NUM,
      ctx: { ...fixture.master.ctx, documentNumber: TRT_NUM, num: TRT_NUM, projectType: 'TRT', manualStatus: undefined },
      fields: { s1: 'Body stays.' },
      customSections: fixture.master.customSections,
      mediaMap: {},
      cover: {},
      revisionRows: [],
    };
    const master = {
      documentNumber: MASTER_NUM,
      ctx: masterCtx(),
      fields: { s1: 'Body stays.' },
      customSections: fixture.master.customSections,
      mediaMap: {},
      cover: {},
      revisionRows: [],
    };
    expect(renderedOutline(stamped)).toEqual(renderedOutline(master));
    const saved = savedAfterOpen(stamped);
    expect(Object.keys((saved.sectionOverrides as { numbers?: Record<string, string> }).numbers || {})).toEqual(
      Object.keys((fixture.master.ctx.sectionOverrides as { numbers: Record<string, string> }).numbers)
    );
    expect(customsOf(saved.customSections)).toEqual(customsOf(fixture.master.customSections));
    expect(bookIdentity(stamped.ctx, TRT_NUM).projectType).toBe('PS');
    expect(bookIdentity(stamped.ctx, TRT_NUM).psTemplateId).toBe('ps-go-by');
    expect(bookIdentity(stamped.ctx, TRT_NUM).wetTemplateId).toBeUndefined();
  });

  it('Copy to new number from a WET master onto a PS number keeps the WET outline', async () => {
    const overrides = {
      hidden: ['s1_1'],
      titles: { s2: 'System Description' },
      numbers: { s1: '1', s2: '2', s3: '3' },
      landscape: ['s5_11'],
      removedAfter: { s1_1: 's1' },
      pages: {},
      omitToc: false,
    };
    const customs = {
      2: [{ id: 'c-wet-1', level: 3, title: 'Nanofiltration System Description', sectionNum: '2.2.2', insertAfter: '2.2.1' }],
    };
    seed({
      id: 'wet',
      documentNumber: WET_MASTER,
      templateId: 'plh-goby',
      ctx: {
        documentNumber: WET_MASTER,
        projectType: 'TRT',
        manualStatus: 'Master',
        docType: 'OMM',
        wetTemplateId: 'plh-goby',
        sectionOverrides: overrides,
      },
      fields: { s2: 'WET body' },
      customSections: customs,
      mediaMap: { s2: { images: [{ id: 'img-wet', dataUrl: 'data:image/png;base64,CCCC' }] } },
      cover: {},
      revisionRows: [],
      status: 'draft',
      createdAt: new Date('2026-11-01T00:00:00Z'),
      updatedAt: new Date('2026-11-01T00:00:00Z'),
    });
    const before = snap(WET_MASTER);
    await copyBookToNewNumber({ from: WET_MASTER, to: PS_NUM, email: EMAIL });
    expect(snap(WET_MASTER)).toBe(before);
    const copy = db.rows.get(PS_NUM)!;
    const ctx = copy.ctx as Record<string, unknown>;
    expect(ctx.projectType).toBe('TRT');
    expect(ctx.wetTemplateId).toBe('plh-goby');
    expect(ctx.client).toBe('');
    expect(outlineOf(ctx.sectionOverrides)).toEqual(outlineOf(overrides));
    expect(customsOf(copy.customSections)).toEqual(customsOf(customs));
    expect(copy.fields).toEqual({ s2: 'WET body' });
    expect(renderedOutline(copy as never)).toEqual(renderedOutline(db.rows.get(WET_MASTER)! as never));
    const saved = savedAfterOpen(copy as never);
    expect(outlineOf(saved.sectionOverrides)).toEqual(outlineOf(overrides));
    expect(customsOf(saved.customSections)).toEqual(customsOf(customs));
  });

  it('duplicating a non-master book onto a new project keeps the outline and does not change the source', async () => {
    const overrides = {
      hidden: ['s9'],
      titles: { s1: 'Introduction' },
      numbers: { s1: '1', s2: '2', s11: '16' },
      landscape: ['s5_12'],
      removedAfter: { s9: 's8' },
      pages: {},
      omitToc: false,
    };
    const customs = { 2: [{ id: 'c-dup', level: 2, title: 'Former extra', sectionNum: '2.9', insertAfter: '2.6' }] };
    seed({
      id: 'former',
      documentNumber: FORMER_NUM,
      templateId: 'ps-go-by',
      ctx: {
        documentNumber: FORMER_NUM,
        projectType: 'PS',
        psTemplateId: 'ps-go-by',
        docType: 'OMM',
        client: 'OLD',
        description: 'OLD JOB',
        revision: '0',
        sectionOverrides: overrides,
      },
      fields: { s1: 'Former body' },
      customSections: customs,
      mediaMap: { s1: { images: [{ id: 'img-dup', dataUrl: 'data:image/png;base64,DDDD' }] } },
      cover: { projectTitle: 'Old site', bannerTitle: 'KEEP' },
      revisionRows: [{ issue: 'IFR', revision: '0', description: 'Old issue' }],
      status: 'draft',
      createdAt: new Date('2026-10-01T00:00:00Z'),
      updatedAt: new Date('2026-10-01T00:00:00Z'),
    });
    const before = snap(FORMER_NUM);
    const to = 'MCI\u2013TRT-0000777\u2013NEW\u2013SITE\u2013OMM\u2013REV0.1';
    await copyBookToNewNumber({ from: FORMER_NUM, to, email: EMAIL });
    expect(snap(FORMER_NUM)).toBe(before);
    const copy = db.rows.get(to)!;
    const ctx = copy.ctx as Record<string, unknown>;
    expect(ctx.projectType).toBe('PS');
    expect(ctx.psTemplateId).toBe('ps-go-by');
    expect(ctx.client).toBe('');
    expect(ctx.description).toBe('');
    expect(ctx.projectNumber).toBe('0000777');
    expect(ctx.revision).toBe('0.1');
    expect(copy.revisionRows).toEqual([]);
    expect((copy.cover as { projectTitle?: string; bannerTitle?: string }).projectTitle).toBe('');
    expect((copy.cover as { bannerTitle?: string }).bannerTitle).toBe('KEEP');
    expect(outlineOf(ctx.sectionOverrides)).toEqual(outlineOf(overrides));
    expect(customsOf(copy.customSections)).toEqual(customsOf(customs));
    expect(copy.fields).toEqual({ s1: 'Former body' });
    expect(JSON.stringify(copy.mediaMap)).toContain('img-dup');
    expect(renderedOutline(copy as never)).toEqual(renderedOutline(db.rows.get(FORMER_NUM)! as never));
    const saved = savedAfterOpen(copy as never);
    expect(outlineOf(saved.sectionOverrides)).toEqual(outlineOf(overrides));
    expect(customsOf(saved.customSections)).toEqual(customsOf(customs));
  });

  it('Copy to new number keeps FB, CP, MNT and ENG outlines', async () => {
    const cases: {
      name: string;
      from: string;
      to: string;
      projectType: string;
      docType?: string;
      psTemplateId?: string;
      wetTemplateId?: string;
      blankDocument?: boolean;
    }[] = [
      { name: 'FB->TRT', from: 'MCI\u2013FB-0000101\u2013OLD\u2013JOB\u2013OMM\u2013REV0', to: 'MCI\u2013TRT-0000101\u2013NEW\u2013JOB\u2013OMM\u2013REV0.1', projectType: 'FB', psTemplateId: 'ps-go-by' },
      { name: 'CP->PS', from: 'MCI\u2013CP-0000102\u2013OLD\u2013JOB\u2013OMM\u2013REV0', to: 'MCI\u2013PS-0000102\u2013NEW\u2013JOB\u2013OMM\u2013REV0.1', projectType: 'CP', psTemplateId: 'cp-vms-omm' },
      { name: 'MNT->PS', from: 'MCI\u2013TRT-0000103\u2013OLD\u2013JOB\u2013MNT\u2013REV0', to: 'MCI\u2013PS-0000103\u2013NEW\u2013JOB\u2013MNT\u2013REV0.1', projectType: 'TRT', docType: 'MNT', wetTemplateId: 'mmf-filter-maint' },
      { name: 'ENG->FB', from: 'MCI\u2013ENG-0000104\u2013OLD\u2013JOB\u2013OMM\u2013REV0', to: 'MCI\u2013FB-0000104\u2013NEW\u2013JOB\u2013OMM\u2013REV0.1', projectType: 'ENG', psTemplateId: 'blank', blankDocument: true },
      { name: 'FB->FB', from: 'MCI\u2013FB-0000105\u2013OLD\u2013JOB\u2013OMM\u2013REV0', to: 'MCI\u2013FB-0000105\u2013NEW\u2013JOB\u2013OMM\u2013REV0.1', projectType: 'FB', psTemplateId: 'ps-go-by' },
    ];
    for (const c of cases) {
      const overrides = {
        hidden: ['s1_1'],
        titles: { s1: `${c.name} title` },
        numbers: { s1: '1', s2: '2' },
        landscape: ['s5_12'],
        removedAfter: { s1_1: 's1' },
        pages: {},
        omitToc: false,
      };
      const customs = { 1: [{ id: `c-${c.name}`, level: 2, title: `${c.name} section`, sectionNum: '1.9', insertAfter: '1.2' }] };
      seed({
        id: c.name,
        documentNumber: c.from,
        templateId: c.psTemplateId || c.wetTemplateId || 'blank',
        ctx: {
          documentNumber: c.from,
          projectType: c.projectType,
          docType: c.docType || 'OMM',
          ...(c.psTemplateId ? { psTemplateId: c.psTemplateId } : {}),
          ...(c.wetTemplateId ? { wetTemplateId: c.wetTemplateId } : {}),
          ...(c.blankDocument ? { blankDocument: true } : {}),
          client: 'OLD',
          description: 'OLD JOB',
          sectionOverrides: overrides,
        },
        fields: { s1: `${c.name} body` },
        customSections: customs,
        mediaMap: { s1: { images: [{ id: `img-${c.name}`, dataUrl: 'data:image/png;base64,EEEE' }] } },
        cover: { projectTitle: 'Old site', bannerTitle: 'KEEP' },
        revisionRows: [{ issue: 'IFR', revision: '0', description: 'Old issue' }],
        status: 'draft',
        createdAt: new Date('2026-10-01T00:00:00Z'),
        updatedAt: new Date('2026-10-01T00:00:00Z'),
      });
      const before = snap(c.from);
      await copyBookToNewNumber({ from: c.from, to: c.to, email: EMAIL });
      expect(snap(c.from), c.name).toBe(before);
      const copy = db.rows.get(c.to)!;
      const ctx = copy.ctx as Record<string, unknown>;
      expect(ctx.projectType, c.name).toBe(c.projectType);
      expect(ctx.client, c.name).toBe('');
      expect(ctx.revision, c.name).toBe('0.1');
      expect(copy.revisionRows, c.name).toEqual([]);
      expect(outlineOf(ctx.sectionOverrides), c.name).toEqual(outlineOf(overrides));
      expect(customsOf(copy.customSections), c.name).toEqual(customsOf(customs));
      expect(copy.fields, c.name).toEqual({ s1: `${c.name} body` });
      expect(JSON.stringify(copy.mediaMap), c.name).toContain(`img-${c.name}`);
      expect(renderedOutline(copy as never), c.name).toEqual(renderedOutline(db.rows.get(c.from)! as never));
    }
  });

  it('a book whose number and saved division already agree is not retargeted', () => {
    const trt = 'MCI\u2013TRT-0000100\u2013KEEP\u2013WET\u2013OMM\u2013REV0.1';
    const ps = 'MCI\u2013PS-0000100\u2013KEEP\u2013PS\u2013OMM\u2013REV0.1';
    expect(bookIdentity({ projectType: 'TRT', wetTemplateId: 'plh-goby', docType: 'OMM', documentNumber: trt }, trt)).toMatchObject({
      projectType: 'TRT',
      wetTemplateId: 'plh-goby',
    });
    expect(bookIdentity({ projectType: 'PS', psTemplateId: 'ps-go-by', wetTemplateId: 'plh-goby', docType: 'OMM', documentNumber: ps }, ps)).toMatchObject({
      projectType: 'PS',
      psTemplateId: 'ps-go-by',
    });
    expect(bookIdentity({ projectType: 'PS', psTemplateId: 'ps-go-by', wetTemplateId: 'plh-goby', docType: 'OMM', documentNumber: ps }, ps).wetTemplateId).toBeUndefined();
  });
});
