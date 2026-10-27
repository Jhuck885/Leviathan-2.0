import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

const repo = vi.hoisted(() => ({ add: vi.fn(), getCurrentByBaseKey: vi.fn() }));

vi.mock('next-auth', () => ({ getServerSession: async () => ({ user: { email: 'writer@motorcontrols.com' } }) }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@/lib/prisma', () => ({ isDatabaseConfigured: () => true, prisma: {} }));
vi.mock('@/lib/register-admin', () => ({ checkRegisterClear: async () => ({ ok: false }) }));
vi.mock('@/repositories/implementations/prisma-document-register-repository', () => ({
  getPrismaDocumentRegisterRepository: () => ({
    add: (...a: unknown[]) => repo.add(...a),
    getCurrentByBaseKey: (...a: unknown[]) => repo.getCurrentByBaseKey(...a),
  }),
  registerCurrentConflictMessage: (n: string) => `${n} is already Current in the register. Open it from its register row, or use Revise to issue a new revision.`,
}));

import { POST } from '@/app/api/register/route';

const post = (documentNumber: string) =>
  POST(
    new Request('http://localhost/api/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ documentNumber, baseKey: 'PS|9999997|OMM', projectType: 'PS', projectNumber: '9999997', category: 'om', docType: 'OMM', revision: '0' }),
    }) as unknown as NextRequest
  );

beforeEach(() => {
  repo.getCurrentByBaseKey.mockReset().mockResolvedValue(null);
  repo.add.mockReset().mockImplementation(async (e: Record<string, unknown>) => ({ id: 'r1', ...e }));
});

describe('POST /api/register', () => {
  it('rejects a placeholder (unnumbered) key with 400 and writes nothing', async () => {
    const res = await post('UNNUMBERED-abcdefghij0123456789');
    expect(res.status).toBe(400);
    expect(repo.add).not.toHaveBeenCalled();
  });

  it('still adds a real document number', async () => {
    const res = await post('MCI-PS-9999997-E2E-OMM-REV0');
    expect(res.status).toBeLessThan(300);
    expect(repo.add).toHaveBeenCalledTimes(1);
  });
});
