import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ findUnique: vi.fn(), create: vi.fn() }));
vi.mock('@/lib/prisma', () => ({ prisma: { user: db }, isDatabaseConfigured: () => true }));

import { POST } from '@/app/api/auth/register/route';
import { DEFAULT_ALLOWED_EMAILS, REGISTER_REFUSED_MESSAGE } from '@/lib/auth-users';
import type { NextRequest } from 'next/server';

const post = async (body: Record<string, string>) => {
  const res = await POST(new Request('http://x/api/auth/register', { method: 'POST', body: JSON.stringify(body) }) as unknown as NextRequest);
  return { status: res.status, body: await res.json() };
};
const listed = DEFAULT_ALLOWED_EMAILS[0];
const STRONG = 'Leviathan#2026';

beforeEach(() => {
  db.findUnique.mockReset();
  db.create.mockReset();
});

describe('register route', () => {
  it('rejects a weak password before looking at the email', async () => {
    for (const email of [listed, 'nobody@motorcontrols.com', 'x@example.com']) {
      const r = await post({ email, password: 'password1' });
      expect(r.status).toBe(400);
      expect(r.body.unmet).toEqual(['special']);
    }
    expect(db.findUnique).not.toHaveBeenCalled();
  });

  it('a password-rule failure is a 400 with a "Password must" message, never a 500', async () => {
    for (const password of ['short1!', 'a1!' + 'x'.repeat(70)]) {
      const r = await post({ email: listed, password });
      expect(r.status).toBe(400);
      expect(r.body.error).toMatch(/^Password must/);
    }
  });

  it('not-approved and already-registered emails get the same answer', async () => {
    const notListed = await post({ email: 'nobody@motorcontrols.com', password: STRONG });
    db.findUnique.mockResolvedValue({ id: 'u1', email: listed });
    const exists = await post({ email: listed, password: STRONG });
    expect(notListed).toEqual({ status: 400, body: { error: REGISTER_REFUSED_MESSAGE } });
    expect(exists).toEqual(notListed);
  });

  it('creates the account with passwordChangedAt set', async () => {
    db.findUnique.mockResolvedValue(null);
    db.create.mockImplementation(async ({ data }) => ({ ...data, id: 'u2' }));
    const r = await post({ email: listed, password: STRONG });
    expect(r.status).toBe(200);
    const data = db.create.mock.calls[0][0].data;
    expect(data.passwordChangedAt).toBeInstanceOf(Date);
    expect(data.passwordHash).not.toBe(STRONG);
  });

  it('a unique-email race maps to the same refusal', async () => {
    db.findUnique.mockResolvedValue(null);
    db.create.mockRejectedValue(Object.assign(new Error('dup'), { code: 'P2002' }));
    const r = await post({ email: listed, password: STRONG });
    expect(r).toEqual({ status: 400, body: { error: REGISTER_REFUSED_MESSAGE } });
  });
});
