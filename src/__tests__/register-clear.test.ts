import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const clearAll = vi.fn();
let sessionEmail: string | null = null;

vi.mock('next-auth', () => ({
  getServerSession: async () => (sessionEmail ? { user: { email: sessionEmail } } : null),
}));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@/lib/prisma', () => ({ prisma: {}, isDatabaseConfigured: () => true }));
vi.mock('@/repositories/implementations/prisma-document-register-repository', () => ({
  getPrismaDocumentRegisterRepository: () => ({ clearAll }),
}));

import { DELETE } from '@/app/api/register/route';
import { REGISTER_CLEAR_CONFIRM, checkRegisterClear } from '@/lib/register-admin';
import { OWNER_EMAIL } from '@/lib/owner';
import type { NextRequest } from 'next/server';

// Clearing needs both: the owner, listed as a register admin.
const ADMIN = OWNER_EMAIL;
const OTHER_ADMIN = 'admin@motorcontrols.com';
const req = (body?: unknown) =>
  new Request('http://localhost/api/register', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }) as unknown as NextRequest;

beforeEach(() => {
  process.env.LEVIATHAN_ADMIN_EMAILS = `${ADMIN},${OTHER_ADMIN}`;
  clearAll.mockReset();
});
afterEach(() => {
  delete process.env.LEVIATHAN_ADMIN_EMAILS;
  sessionEmail = null;
});

describe('register clear-all', () => {
  it('rejects signed-out callers with 401', async () => {
    const res = await DELETE(req({ confirm: REGISTER_CLEAR_CONFIRM }));
    expect(res.status).toBe(401);
    expect(clearAll).not.toHaveBeenCalled();
  });

  it('rejects a signed-in non-admin with 403, even with the confirm token', async () => {
    sessionEmail = 'writer@motorcontrols.com';
    const res = await DELETE(req({ confirm: REGISTER_CLEAR_CONFIRM }));
    expect(res.status).toBe(403);
    expect(clearAll).not.toHaveBeenCalled();
  });

  it('rejects an admin without the confirm token with 400', async () => {
    sessionEmail = ADMIN;
    for (const body of [undefined, {}, { confirm: 'yes' }]) {
      const res = await DELETE(req(body));
      expect(res.status).toBe(400);
    }
    expect(clearAll).not.toHaveBeenCalled();
  });

  it('clears for an admin with the confirm token', async () => {
    sessionEmail = ` ${ADMIN.toUpperCase()} `;
    const res = await DELETE(req({ confirm: REGISTER_CLEAR_CONFIRM }));
    expect(res.status).toBe(200);
    expect(clearAll).toHaveBeenCalledOnce();
  });

  it('rejects a listed admin who is not the owner with 403', async () => {
    sessionEmail = OTHER_ADMIN;
    const res = await DELETE(req({ confirm: REGISTER_CLEAR_CONFIRM }));
    expect(res.status).toBe(403);
    expect(clearAll).not.toHaveBeenCalled();
  });

  it('allows nobody when no admins are configured', () => {
    delete process.env.LEVIATHAN_ADMIN_EMAILS;
    expect(checkRegisterClear(ADMIN, REGISTER_CLEAR_CONFIRM)).toMatchObject({ ok: false, status: 403 });
  });
});
