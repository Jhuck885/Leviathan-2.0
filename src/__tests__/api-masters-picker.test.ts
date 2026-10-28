import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown> & {
  id: string;
  documentNumber: string;
  updatedAt: Date;
  createdAt: Date;
  ctx: Record<string, unknown>;
};

const db = vi.hoisted(() => ({
  rows: new Map<string, Row>(),
  seq: 0,
}));

function matchesKind(r: Record<string, unknown>, where: unknown) {
  if (!where) return true;
  const template = r.status === 'template' || String(r.documentNumber).startsWith('TEMPLATE::');
  return 'OR' in (where as object) ? template : !template;
}

const { omManualDraft } = vi.hoisted(() => {
  const omManualDraft = {
    findMany: async (args: { where?: unknown; take?: number } = {}) => {
      const all = [...db.rows.values()].filter((r) => matchesKind(r, args.where));
      all.sort((a, b) => +b.updatedAt - +a.updatedAt);
      return args.take == null ? all : all.slice(0, args.take);
    },
    count: async ({ where }: { where?: unknown } = {}) =>
      [...db.rows.values()].filter((r) => matchesKind(r, where)).length,
    findUnique: async ({ where }: { where: { documentNumber: string } }) =>
      db.rows.get(where.documentNumber) ?? null,
  };
  return { omManualDraft };
});

vi.mock('@/lib/prisma', () => ({
  isDatabaseConfigured: () => true,
  prisma: {
    omManualDraft,
    $queryRaw: async () => [],
    $executeRaw: async () => undefined,
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({ omManualDraft, $executeRaw: async () => undefined, $queryRaw: async () => [] }),
  },
}));

vi.mock('@/lib/drive-drafts', () => ({
  driveDraftsConfigured: () => false,
  listDraftsFromDrive: async () => [],
  loadDraftFromDrive: async () => null,
  saveDraftToDrive: async () => null,
  deleteDraftFromDrive: async () => null,
  findDraftFileId: async () => null,
}));

vi.mock('@/lib/drive-cabinet', () => ({ DRIVE_DRAFTS_FOLDER_URL: '' }));

const who = vi.hoisted(() => ({ email: 'jhuckabee@motorcontrols.com' }));
vi.mock('next-auth', () => ({ getServerSession: async () => (who.email ? { user: { email: who.email } } : null) }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));

function seed(doc: string, ctx: Record<string, unknown>) {
  const now = new Date('2026-10-27T18:30:00.000Z');
  const row: Row = {
    id: 'r' + ++db.seq,
    documentNumber: doc,
    templateId: 'ps-go-by',
    status: 'draft',
    createdAt: now,
    updatedAt: now,
    createdBy: 'jhuckabee@motorcontrols.com',
    updatedBy: 'jhuckabee@motorcontrols.com',
    fields: {},
    customSections: {},
    mediaMap: {},
    cover: {},
    revisionRows: [],
    ctx,
  };
  db.rows.set(doc, row);
  return row;
}

beforeEach(() => {
  db.rows.clear();
  db.seq = 0;
  who.email = 'jhuckabee@motorcontrols.com';
});

describe('GET /api/masters redaction + picker contents', () => {
  it('returns only the exact allowed keys per Master (publishedOn date, never time or person)', async () => {
    seed('UNNUMBERED-namedpsaaaaaaaaaaaaa', {
      manualStatus: 'Master',
      masterName: 'PS Walk Master',
      masterDivision: 'PS',
      projectType: 'PS',
      publishedAt: '2026-10-27T18:30:00.000Z',
      masterOf: 'UNNUMBERED-secretwaaaaaaaaaaaaa',
      ownerEmail: 'jhuckabee@motorcontrols.com',
    });
    const { GET } = await import('@/app/api/masters/route');
    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(Array.isArray(body.masters)).toBe(true);
    expect(body.masters).toHaveLength(1);
    const row = body.masters[0];
    expect(Object.keys(row).sort()).toEqual(
      ['division', 'kind', 'masterNumber', 'name', 'publishedOn'].sort()
    );
    expect(row.name).toBe('PS Walk Master');
    expect(row.division).toBe('PS');
    expect(row.kind).toBe('OMM');
    expect(row.publishedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(row.publishedOn).not.toMatch(/T/);
    expect(JSON.stringify(row)).not.toMatch(/jhuckabee|ownerEmail|masterOf|workingOf|createdBy|updatedBy|18:30/i);
  });

  it('excludes unnamed Masters from the picker (Cheaky)', async () => {
    seed('UNNUMBERED-unnamedaaaaaaaaaaaaa', {
      manualStatus: 'Master',
      masterName: '',
      masterDivision: 'PS',
      projectType: 'PS',
    });
    seed('UNNUMBERED-namedfbaaaaaaaaaaaaa', {
      manualStatus: 'Master',
      masterName: 'FloBoy Demo',
      masterDivision: 'FB',
      projectType: 'FB',
      publishedAt: '2026-10-28T12:00:00.000Z',
    });
    seed('UNNUMBERED-workingaaaaaaaaaaaaa', {
      manualStatus: 'Working',
      projectType: 'PS',
      workingOf: 'UNNUMBERED-namedfbaaaaaaaaaaaaa',
    });
    const { listMasters, MASTER_PICKER_KEYS } = await import('@/lib/draft-cabinet');
    const { masters } = await listMasters('writer@motorcontrols.com');
    expect(masters.map((m) => m.masterNumber)).toEqual(['UNNUMBERED-namedfbaaaaaaaaaaaaa']);
    expect(masters[0].name).toBe('FloBoy Demo');
    expect(masters[0].division).toBe('FB');
    for (const m of masters) {
      expect(Object.keys(m).sort()).toEqual([...MASTER_PICKER_KEYS].sort());
    }
  });

  it('owner and non-owner see the same redacted picker shape', async () => {
    seed('UNNUMBERED-namedtrtaaaaaaaaaaaa', {
      manualStatus: 'Master',
      masterName: 'TRT Shared',
      masterDivision: 'TRT',
      projectType: 'TRT',
      publishedAt: '2026-10-26T15:00:00.000Z',
      createdBy: 'jhuckabee@motorcontrols.com',
    });
    const { listMasters } = await import('@/lib/draft-cabinet');
    const owner = await listMasters('jhuckabee@motorcontrols.com');
    const writer = await listMasters('writer@motorcontrols.com');
    expect(owner.masters).toEqual(writer.masters);
    expect(owner.masters[0].publishedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('includes FB and ENG Masters by division', async () => {
    seed('UNNUMBERED-namedengaaaaaaaaaaaa', {
      manualStatus: 'Master',
      masterName: 'ENG Blank Master',
      masterDivision: 'ENG',
      projectType: 'ENG',
      docType: 'OMM',
      publishedAt: '2026-10-28T10:00:00.000Z',
    });
    seed('UNNUMBERED-namedfb2aaaaaaaaaaaa', {
      manualStatus: 'Master',
      masterName: 'FB Go-By',
      masterDivision: 'FB',
      projectType: 'FB',
      publishedAt: '2026-10-28T11:00:00.000Z',
    });
    const { listMasters } = await import('@/lib/draft-cabinet');
    const { masters } = await listMasters('anyone@motorcontrols.com');
    expect(masters.map((m) => m.division).sort()).toEqual(['ENG', 'FB']);
  });

  it('401 when unsigned', async () => {
    who.email = '';
    const { GET } = await import('@/app/api/masters/route');
    const res = await GET();
    expect(res.status).toBe(401);
  });
});

describe('FB/ENG divisions + user-template fix', () => {
  it('UNNUMBERED_DIVISIONS lists FB and ENG', async () => {
    const { UNNUMBERED_DIVISIONS } = await import('@/lib/om-unnumbered');
    expect(UNNUMBERED_DIVISIONS.map(([c]) => c)).toEqual(['PS', 'TRT', 'CP', 'FB', 'ENG']);
  });

  it('unnumberedStartChoice supports FB (ps-go-by) and ENG (blank)', async () => {
    const { unnumberedStartChoice } = await import('@/lib/om-unnumbered-start');
    expect(unnumberedStartChoice('FB', '', '')).toEqual({ projectType: 'FB', psTemplateId: 'ps-go-by' });
    expect(unnumberedStartChoice('FB', '', 'ps-go-by')).toEqual({ projectType: 'FB', psTemplateId: 'ps-go-by' });
    expect(unnumberedStartChoice('ENG', '', '')).toEqual({ projectType: 'ENG', psTemplateId: 'blank' });
    expect(unnumberedStartChoice('ENG', '', 'blank')).toEqual({ projectType: 'ENG', psTemplateId: 'blank' });
  });

  it('coerceUserTemplateDivision keeps FB and ENG (no PS coerce)', async () => {
    const { coerceUserTemplateDivision } = await import('@/lib/om-user-templates');
    expect(coerceUserTemplateDivision('FB')).toBe('FB');
    expect(coerceUserTemplateDivision('ENG')).toBe('ENG');
    expect(coerceUserTemplateDivision('PS')).toBe('PS');
    expect(coerceUserTemplateDivision('xx')).toBe('PS');
  });
});

describe('writer cannot set masterName (403)', () => {
  it('POST /api/drafts as a non-owner with masterName returns 403 and leaves the stored name', async () => {
    const doc = 'UNNUMBERED-namedpsbbbbbbbbbbbbb';
    seed(doc, {
      manualStatus: 'Master',
      masterName: 'Keep This Name',
      masterDivision: 'PS',
      projectType: 'PS',
      publishedAt: '2026-10-27T18:30:00.000Z',
    });
    who.email = 'writer@motorcontrols.com';
    const { POST } = await import('@/app/api/drafts/route');
    const { NextRequest } = await import('next/server');
    const before = structuredClone(db.rows.get(doc));
    const res = await POST(
      new NextRequest('http://localhost/api/drafts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          documentNumber: doc,
          ctx: {
            manualStatus: 'Master',
            masterName: 'Hacked By Writer',
            masterDivision: 'PS',
            projectType: 'PS',
          },
          fields: {},
          customSections: {},
          mediaMap: {},
          cover: {},
          revisionRows: [],
          templateId: 'ps-go-by',
          status: 'draft',
          baseUpdatedAt: new Date(String(before!.updatedAt)).toISOString(),
        }),
      })
    );
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body).toEqual({
      error: 'Masters are read-only. Use Create document from Master.',
      code: 'MASTER_READ_ONLY',
    });
    const after = db.rows.get(doc)!;
    expect((after.ctx as { masterName?: string }).masterName).toBe('Keep This Name');
    expect(after.updatedAt).toEqual(before!.updatedAt);
  });
});
