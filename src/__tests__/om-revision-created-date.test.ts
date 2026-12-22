// A saved manual with no revision rows dates its default row by the day it was created
// (the server row's createdAt, in America/Chicago), not by the day it is opened or printed.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const store = vi.hoisted(() => ({
  rows: new Map<string, Record<string, unknown>>(),
  drive: null as Record<string, unknown> | null,
}));

vi.mock('@/lib/prisma', () => ({ isDatabaseConfigured: () => true, prisma: {} }));
vi.mock('@/repositories/implementations/prisma-om-manual-repository', () => ({
  getPrismaOmManualRepository: () => ({
    getFull: async (n: string) => store.rows.get(n) ?? null,
  }),
}));
vi.mock('@/lib/drive-drafts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/drive-drafts')>()),
  driveDraftsConfigured: () => !!store.drive,
  loadDraftFromDrive: async () => store.drive,
}));

import { applyDraftToState, type LoadedDraft, type OmBuilderContext } from '@/lib/om-builder-model';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { defaultRevisionRows, emptyCover, type RevisionRow } from '@/lib/om-front-matter';
import { resolveDraftForLoad } from '@/lib/om-draft-merge';
import { loadBook } from '@/lib/draft-cabinet';
import { getOmTemplate } from '@/lib/om-template';
import { emptySectionOverrides } from '@/lib/om-section-overrides';

const N = 'MCI-PS-9999997-CREATED-OMM-REV0';
const ctx: OmBuilderContext = {
  documentNumber: N,
  projectType: 'PS',
  projectNumber: '9999997',
  client: 'E2E 9999997 created date',
  description: 'Created date',
  docType: 'OMM',
  docTypeName: 'O&M Manual',
  revision: '0.1',
  revisionLabel: 'Initial draft for review',
  psTemplateId: 'ps-go-by',
};
// Created 03.05.2026 at 9:30 PM CST (03:30Z on 03.06), viewed on 10.19.2026.
const CREATED_AT = '2026-03-06T03:30:00.000Z';
const VIEWED = new Date(2026, 9, 19, 12, 0, 0);

function open(draft: LoadedDraft | null): RevisionRow[] {
  let rows: RevisionRow[] = [];
  const noop = () => {};
  applyDraftToState(ctx, draft, {
    setFields: noop,
    setMediaMap: noop,
    setCustomSections: noop,
    setCover: noop,
    setRevisionRows: (r) => (rows = r),
    setCtx: noop,
    setSectionOverrides: noop,
  });
  return rows;
}

function exportHtml(revisionRows: RevisionRow[]): string {
  const tpl = getOmTemplate(ctx.projectType, { psTemplateId: ctx.psTemplateId, documentNumber: N });
  return buildOmDocumentHtml({
    ctx,
    cover: emptyCover(),
    revisionRows,
    fields: { s1_1_1: 'Saved text.' },
    fixed: tpl.fixed,
    customSections: {},
    mediaMap: {},
    sectionOverrides: emptySectionOverrides(),
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(VIEWED);
  store.rows.clear();
  store.drive = null;
});
afterEach(() => vi.useRealTimers());

describe('default revision row date', () => {
  it('is the day the manual was created in America/Chicago, not the day it is viewed', () => {
    expect(defaultRevisionRows(ctx, CREATED_AT)[0].date).toBe('03.05.2026');
    expect(defaultRevisionRows(ctx, '2026-03-06T06:30:00.000Z')[0].date).toBe('03.06.2026');
  });

  it('is today for a manual not saved yet (no creation time)', () => {
    expect(defaultRevisionRows(ctx)[0].date).toBe('10.19.2026');
    expect(defaultRevisionRows(ctx, '')[0].date).toBe('10.19.2026');
    expect(defaultRevisionRows(ctx, 'not a date')[0].date).toBe('10.19.2026');
  });

  it('builder: opening a saved manual with no revision rows shows its creation date', () => {
    const rows = open({ fields: { s1_1_1: 'Saved text.' }, revisionRows: [], createdAt: CREATED_AT });
    expect(rows.map((r) => r.date)).toEqual(['03.05.2026']);
  });

  it('builder: an existing number restarted as a Blank Doc (first open blank) shows today, not the old creation date', () => {
    let rows: RevisionRow[] = [];
    const noop = () => {};
    applyDraftToState({ ...ctx, psTemplateId: 'blank', blankDocument: true }, { fields: {}, customSections: {}, mediaMap: {}, revisionRows: [], createdAt: CREATED_AT }, {
      setFields: noop, setMediaMap: noop, setCustomSections: noop, setCover: noop,
      setRevisionRows: (r) => (rows = r), setCtx: noop, setSectionOverrides: noop,
    });
    expect(rows.map((r) => r.date)).toEqual(['10.19.2026']);
    // The same number reopened normally (it has saved work) still shows its creation date.
    expect(open({ fields: { s1_1_1: 'Saved text.' }, revisionRows: [], createdAt: CREATED_AT }).map((r) => r.date)).toEqual(['03.05.2026']);
  });

  it('builder: saved revision rows are kept as saved', () => {
    const saved: RevisionRow[] = [
      { issue: 'IFA', revision: '1', date: '07.04.2026', revisedSections: 'ALL', description: 'Approval' },
    ];
    expect(open({ fields: { s1_1_1: 'Saved text.' }, revisionRows: saved, createdAt: CREATED_AT })).toEqual(saved);
  });

  it('export: the printed revision table carries the creation date, not the viewing date', () => {
    const html = exportHtml(open({ fields: { s1_1_1: 'Saved text.' }, revisionRows: [], createdAt: CREATED_AT }));
    expect(html).toContain('03.05.2026');
    expect(html).not.toContain('10.19.2026');
    // The builder's own fallback (no rows in state) prints the same.
    expect(exportHtml(defaultRevisionRows(ctx, CREATED_AT))).toBe(html);
  });

  it('load: the server creation time reaches the builder even when the local copy is newer', () => {
    const server = { fields: {}, revisionRows: [], updatedAt: '2026-10-01T00:00:00.000Z', createdAt: CREATED_AT };
    const local = { fields: { s1_1_1: 'Local.' }, revisionRows: [], savedAt: '2026-10-19T00:00:00.000Z' };
    expect(resolveDraftForLoad(server, local)?.createdAt).toBe(CREATED_AT);
    expect(resolveDraftForLoad(server, { ...local, createdAt: undefined })?.createdAt).toBe(CREATED_AT);
  });

  it('load: loadBook returns the authoritative Postgres row and createdAt even when Drive has a newer stamp', async () => {
    store.rows.set(N, {
      id: 'r1',
      documentNumber: N,
      ctx,
      fields: { s1_1_1: 'Postgres.' },
      customSections: {},
      mediaMap: {},
      cover: {},
      revisionRows: [],
      status: 'draft',
      createdAt: CREATED_AT,
      updatedAt: '2026-10-01T00:00:00.000Z',
    });
    expect((await loadBook(N))?.createdAt).toBe(CREATED_AT);
    store.drive = { documentNumber: N, ctx, fields: { s1_1_1: 'Drive.' }, revisionRows: [], savedAt: '2026-10-18T00:00:00.000Z' };
    const book = await loadBook(N);
    expect(book?.fields).toEqual({ s1_1_1: 'Postgres.' });
    expect(book?.createdAt).toBe(CREATED_AT);
  });
});
