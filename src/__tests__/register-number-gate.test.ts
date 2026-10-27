import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

// POST /api/register adds a row only for a number that spells the body's document and revision,
// and only when that document has no Current row yet (a new revision goes through Revise).
const db = vi.hoisted(() => ({ rows: [] as { documentNumber: string; baseKey: string; status: string }[] }));

vi.mock('next-auth', () => ({ getServerSession: async () => ({ user: { email: 'writer@motorcontrols.com' } }) }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@/lib/prisma', () => ({ isDatabaseConfigured: () => true, prisma: {} }));
vi.mock('@/lib/register-admin', () => ({ checkRegisterClear: async () => ({ ok: false }) }));
vi.mock('@/repositories/implementations/prisma-document-register-repository', async (orig) => ({
  registerCurrentConflictMessage: (await orig<typeof import('@/repositories/implementations/prisma-document-register-repository')>())
    .registerCurrentConflictMessage,
  getPrismaDocumentRegisterRepository: () => ({
    getCurrentByBaseKey: async (baseKey: string) => db.rows.find((r) => r.baseKey === baseKey && r.status === 'Current') ?? null,
    add: async (e: { documentNumber: string; baseKey: string; status: string }) => {
      db.rows.push({ documentNumber: e.documentNumber, baseKey: e.baseKey, status: e.status });
      return { id: 'r' + db.rows.length, ...e };
    },
  }),
}));

import { POST } from '@/app/api/register/route';

const N = 'MCI\u2013TRT-9999997\u2013GATE CLIENT\u2013GATE SITE\u2013OMM\u2013REV0.1';
const KEY = 'TRT|9999997|OMM';

const post = async (body: Record<string, unknown>) => {
  const res = await POST(
    new Request('http://localhost/api/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectType: 'TRT', projectNumber: '9999997', category: 'om', docType: 'OMM', ...body }),
    }) as unknown as NextRequest
  );
  return { status: res.status, data: await res.json() };
};

beforeEach(() => {
  db.rows = [];
});

describe('POST /api/register number gate', () => {
  it('adds a parseable number whose baseKey and revision match, as Current', async () => {
    const r = await post({ documentNumber: N, baseKey: KEY, revision: '0.1' });
    expect(r.status).toBe(200);
    expect(r.data.entry).toMatchObject({ documentNumber: N, baseKey: KEY, status: 'Current' });
    expect(db.rows).toHaveLength(1);
  });

  it('400 for a number that does not parse', async () => {
    const r = await post({ documentNumber: 'NOT A NUMBER', baseKey: KEY, revision: '0.1' });
    expect(r.status).toBe(400);
    expect(db.rows).toHaveLength(0);
  });

  it('400 when the body baseKey is not the one the number spells', async () => {
    const r = await post({ documentNumber: N, baseKey: 'TRT|0000001|OMM', revision: '0.1' });
    expect(r.status).toBe(400);
    expect(db.rows).toHaveLength(0);
  });

  it('400 when the body revision is not the one the number spells', async () => {
    const r = await post({ documentNumber: N, baseKey: KEY, revision: '1' });
    expect(r.status).toBe(400);
    expect(db.rows).toHaveLength(0);
  });

  it('409 with a Revise message when the document already has a Current row; nothing is added or superseded', async () => {
    db.rows.push({ documentNumber: N, baseKey: KEY, status: 'Current' });
    const other = N.replace('GATE SITE', 'OTHER SITE').replace('REV0.1', 'REV0.2');
    const r = await post({ documentNumber: other, baseKey: KEY, revision: '0.2' });
    expect(r.status).toBe(409);
    expect(r.data.error).toMatch(/Revise/);
    expect(db.rows).toEqual([{ documentNumber: N, baseKey: KEY, status: 'Current' }]);
  });

  it('a second register of the same number is also refused with 409', async () => {
    expect((await post({ documentNumber: N, baseKey: KEY, revision: '0.1' })).status).toBe(200);
    expect((await post({ documentNumber: N, baseKey: KEY, revision: '0.1' })).status).toBe(409);
    expect(db.rows).toHaveLength(1);
  });
  it.each([
    ['project type', { projectType: 'PS' }],
    ['project number', { projectNumber: '0000001' }],
    ['document type', { docType: 'WSP' }],
  ])('400 when the body %s is not the one the number spells', async (_name, other) => {
    const r = await post({ documentNumber: N, baseKey: KEY, revision: '0.1', ...other });
    expect(r.status).toBe(400);
    expect(db.rows).toHaveLength(0);
  });

  it('a PCN type is only accepted in the PCN- form, so the PCN- number can still be registered', async () => {
    const longForm = 'MCI\u2013ENG-161\u2013GATE CLIENT\u2013GATE SITE\u2013PCN\u2013REV0.1';
    const asPcn = await post({ documentNumber: longForm, baseKey: 'ENG|161|PCN', projectType: 'ENG', projectNumber: '161', category: 'eng', docType: 'PCN', revision: '0.1' });
    const asOther = await post({ documentNumber: longForm, baseKey: 'ENG|161|PCN', projectType: 'ENG', projectNumber: '161', category: 'eng', docType: 'OMM', revision: '0.1' });
    expect([asPcn.status, asOther.status]).toEqual([400, 400]);
    expect(db.rows).toHaveLength(0);
    const pcn = await post({ documentNumber: 'PCN-161', baseKey: 'ENG|161|PCN', projectType: 'ENG', projectNumber: '161', category: 'eng', docType: 'PCN', revision: '0.1' });
    expect(pcn.status).toBe(200);
  });

  describe('PCN numbers (PCN- and the number, no revision in the number)', () => {
    const pcn = { documentNumber: 'PCN-161', baseKey: 'ENG|161|PCN', projectType: 'ENG', projectNumber: '161', category: 'eng', docType: 'PCN', revision: '0.1' };

    it('adds a PCN number the generator builds, keyed like the register keys PCN rows', async () => {
      const r = await post(pcn);
      expect(r.status).toBe(200);
      expect(r.data.entry).toMatchObject({ documentNumber: 'PCN-161', baseKey: 'ENG|161|PCN', status: 'Current' });
    });

    it.each([
      ['a baseKey for another notice', { baseKey: 'ENG|162|PCN' }],
      ['a number that is not its project number', { documentNumber: 'PCN-999' }],
      ['a number that is not PCN- and its number', { documentNumber: 'PCN 161' }],
      ['an unknown project type', { projectType: 'XX', baseKey: 'XX|161|PCN' }],
      ['a project number other than the one the number spells', { projectNumber: 'PCN-161' }],
    ])('400 for a forged PCN body: %s', async (_name, forged) => {
      const r = await post({ ...pcn, ...forged });
      expect(r.status).toBe(400);
      expect(db.rows).toHaveLength(0);
    });

    it('409 when that PCN is already Current', async () => {
      expect((await post(pcn)).status).toBe(200);
      expect((await post(pcn)).status).toBe(409);
      expect(db.rows).toHaveLength(1);
    });
  });
});
