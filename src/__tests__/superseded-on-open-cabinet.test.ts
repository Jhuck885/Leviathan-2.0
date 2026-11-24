// supersededOnOpen: the register's answer for opening a book (read-only when Superseded).
import { describe, expect, it, vi, beforeEach } from 'vitest';

const reg = vi.hoisted(() => ({ rows: new Map<string, Record<string, unknown>>(), fail: false }));
vi.mock('@/lib/prisma', () => ({ isDatabaseConfigured: () => true, prisma: {} }));
vi.mock('@/repositories/implementations/prisma-document-register-repository', () => ({
  getPrismaDocumentRegisterRepository: () => ({
    getByDocumentNumber: async (n: string) => {
      if (reg.fail) throw new Error('register down');
      return reg.rows.get(n) ?? null;
    },
    getCurrentByBaseKey: async (k: string) => [...reg.rows.values()].find((r) => r.baseKey === k && r.status === 'Current') ?? null,
  }),
}));

import { supersededOnOpen } from '@/lib/draft-cabinet';

const R1 = 'MCI\u2013PS-9999997\u2013RO\u2013WSP\u2013REV0.1';
const R2 = 'MCI\u2013PS-9999997\u2013RO\u2013WSP\u2013REV0.2';

beforeEach(() => {
  reg.rows.clear();
  reg.fail = false;
});

describe('supersededOnOpen', () => {
  it('Superseded: follows superseded-by to the Current revision and gives its number', async () => {
    reg.rows.set(R1, { documentNumber: R1, status: 'Superseded', supersededBy: R2, baseKey: 'K', revision: 'REV0.1' });
    reg.rows.set(R2, { documentNumber: R2, status: 'Current', baseKey: 'K', revision: 'REV0.2' });
    expect(await supersededOnOpen(R1)).toEqual({ currentRevision: '0.2', currentNumber: R2 });
  });

  it('Current, unknown, unnumbered or a failed register read: null (opening never fails on it)', async () => {
    reg.rows.set(R2, { documentNumber: R2, status: 'Current', baseKey: 'K', revision: 'REV0.2' });
    expect(await supersededOnOpen(R2)).toBeNull();
    expect(await supersededOnOpen('MCI\u2013PS-9999997\u2013NOPE\u2013WSP\u2013REV0')).toBeNull();
    expect(await supersededOnOpen('UNNUMBERED-abc')).toBeNull();
    reg.fail = true;
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await supersededOnOpen(R1)).toBeNull();
    quiet.mockRestore();
  });
});
