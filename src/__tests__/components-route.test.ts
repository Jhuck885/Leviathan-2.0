import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

let sessionEmail: string | null = null;
const { deleteMany, createMany, transaction } = vi.hoisted(() => ({
  deleteMany: vi.fn(),
  createMany: vi.fn(),
  transaction: vi.fn(async (ops: unknown[]) => ops),
}));

vi.mock('next-auth', () => ({
  getServerSession: async () => (sessionEmail ? { user: { email: sessionEmail } } : null),
}));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@/lib/prisma', () => ({
  isDatabaseConfigured: () => true,
  prisma: { projectComponent: { deleteMany, createMany, findMany: vi.fn(async () => []) }, $transaction: transaction },
}));

import { POST } from '@/app/api/projects/[projectNumber]/components/route';

const params = (p = '12345') => ({ params: Promise.resolve({ projectNumber: p }) });
function upload(csv: string, name = 'bom.csv') {
  const form = new FormData();
  form.append('file', new File([csv], name, { type: 'text/csv' }));
  return new Request('http://localhost/api/projects/12345/components', { method: 'POST', body: form }) as unknown as NextRequest;
}
const GOOD = 'Manufacturer,Part Number,Description,Qty\nABB,ACS880,VFD,2\n';

beforeEach(() => {
  sessionEmail = 'writer@motorcontrols.com';
  [deleteMany, createMany, transaction].forEach((f) => f.mockClear());
});

describe('POST component import', () => {
  it('requires a signed-in user', async () => {
    sessionEmail = null;
    expect((await POST(upload(GOOD), params())).status).toBe(401);
    expect(transaction).not.toHaveBeenCalled();
  });

  it('rejects an invalid project number and unsupported file types', async () => {
    expect((await POST(upload(GOOD), params('../x'))).status).toBe(400);
    expect((await POST(upload(GOOD, 'bom.txt'), params())).status).toBe(400);
  });

  it('imports nothing when any row is invalid', async () => {
    const res = await POST(upload(GOOD + 'Grundfos,,Pump,1\n'), params());
    expect(res.status).toBe(422);
    expect((await res.json()).errors[0].rowNumber).toBe(3);
    expect(transaction).not.toHaveBeenCalled();
  });

  it('replaces the project list in one transaction on a valid file', async () => {
    const res = await POST(upload(GOOD), params());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ projectNumber: '12345', imported: 1 });
    expect(deleteMany).toHaveBeenCalledWith({ where: { projectNumber: '12345' } });
    expect(createMany.mock.calls[0][0].data[0]).toMatchObject({ projectNumber: '12345', partNumber: 'ACS880', quantity: 2, createdBy: 'writer@motorcontrols.com', sourceFile: 'bom.csv' });
    expect(transaction).toHaveBeenCalledOnce();
  });
});
