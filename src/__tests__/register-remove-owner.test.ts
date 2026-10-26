import { beforeEach, describe, expect, it, vi } from 'vitest';

const remove = vi.fn();
let sessionEmail: string | null = null;

vi.mock('next-auth', () => ({
  getServerSession: async () => (sessionEmail ? { user: { email: sessionEmail } } : null),
}));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@/lib/prisma', () => ({ prisma: {}, isDatabaseConfigured: () => true }));
vi.mock('@/repositories/implementations/prisma-document-register-repository', () => ({
  getPrismaDocumentRegisterRepository: () => ({ remove }),
}));

import { DELETE } from '@/app/api/register/[id]/route';
import { OWNER_EMAIL, REGISTER_REMOVE_FORBIDDEN_MESSAGE } from '@/lib/owner';
import type { NextRequest } from 'next/server';

const ROW_ID = 'row-9999997';
const call = (id = ROW_ID) =>
  DELETE(new Request(`http://localhost/api/register/${id}`, { method: 'DELETE' }) as unknown as NextRequest, {
    params: Promise.resolve({ id }),
  });

beforeEach(() => {
  remove.mockReset();
  remove.mockResolvedValue(undefined);
  sessionEmail = null;
});

describe('DELETE /api/register/[id]', () => {
  it('removes the row for the owner (200)', async () => {
    sessionEmail = OWNER_EMAIL;
    const res = await call();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(remove).toHaveBeenCalledWith(ROW_ID);
  });

  it('matches the owner email case-insensitively, like Edit number', async () => {
    sessionEmail = `  ${OWNER_EMAIL.toUpperCase()} `;
    expect((await call()).status).toBe(200);
  });

  it('refuses any other signed-in user with 403 and a short message', async () => {
    sessionEmail = 'docnum.writer@motorcontrols.com';
    const res = await call();
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: REGISTER_REMOVE_FORBIDDEN_MESSAGE });
    expect(REGISTER_REMOVE_FORBIDDEN_MESSAGE).toBe('Only the owner can delete this entry. Ask them to delete it.');
  });

  it('never reaches the register for a non-owner', async () => {
    sessionEmail = 'docnum.writer@motorcontrols.com';
    await call();
    await call('another-row');
    expect(remove).not.toHaveBeenCalled();
  });

  it('stays 401 when signed out', async () => {
    const res = await call();
    expect(res.status).toBe(401);
    expect(remove).not.toHaveBeenCalled();
  });
});
