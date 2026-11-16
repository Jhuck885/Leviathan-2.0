import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ findUnique: vi.fn(), create: vi.fn() }));
const bg = vi.hoisted(() => ({ jobs: [] as Array<() => Promise<unknown>> }));
vi.mock('@/lib/prisma', () => ({ prisma: { user: db }, isDatabaseConfigured: () => true }));
// The account work runs after the answer; tests run it by hand.
vi.mock('next/server', async (orig) => ({ ...(await orig<object>()), after: (fn: () => Promise<unknown>) => bg.jobs.push(fn) }));
// No email or token step here; the sign-up email flow has its own tests.
vi.mock('@/lib/auth-throttle', async (orig) => ({ ...(await orig<object>()), reserveAttempt: async () => false, reserveAttemptDetailed: async () => ({ ok: true }) }));

import { POST } from '@/app/api/auth/register/route';
import { DEFAULT_ALLOWED_EMAILS } from '@/lib/auth-users';
import { REGISTER_GENERIC_MESSAGE } from '@/lib/email-verification-shared';
import type { NextRequest } from 'next/server';

const post = async (body: Record<string, string>) => {
  const res = await POST(new Request('http://x/api/auth/register', { method: 'POST', body: JSON.stringify(body) }) as unknown as NextRequest);
  return { status: res.status, body: await res.json() };
};
const runJobs = async () => {
  for (const job of bg.jobs.splice(0)) await job();
};
const listed = DEFAULT_ALLOWED_EMAILS[0];
const STRONG = 'Leviathan#2026';

beforeEach(() => {
  db.findUnique.mockReset();
  db.create.mockReset();
  bg.jobs.length = 0;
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
    db.findUnique.mockResolvedValue({ id: 'u1', email: listed, emailVerifyPending: false });
    const exists = await post({ email: listed, password: STRONG });
    expect(notListed.status).toBe(200);
    expect(notListed.body.message).toBe(REGISTER_GENERIC_MESSAGE);
    expect(exists).toEqual(notListed);
    await runJobs();
    expect(db.create).not.toHaveBeenCalled();
  });

  it('creates a pending account with passwordChangedAt set', async () => {
    db.findUnique.mockResolvedValue(null);
    db.create.mockImplementation(async ({ data }) => ({ ...data, id: 'u2' }));
    const r = await post({ email: listed, password: STRONG });
    expect(r.status).toBe(200);
    await runJobs();
    const data = db.create.mock.calls[0][0].data;
    expect(data.passwordChangedAt).toBeInstanceOf(Date);
    expect(data.passwordHash).not.toBe(STRONG);
    expect(data.emailVerifyPending).toBe(true);
  });

  it('a unique-email race gets the same answer and is not logged as a failure', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    db.findUnique.mockResolvedValue(null);
    db.create.mockRejectedValue(Object.assign(new Error('dup'), { code: 'P2002' }));
    const r = await post({ email: listed, password: STRONG });
    expect(r.body.message).toBe(REGISTER_GENERIC_MESSAGE);
    await runJobs();
    expect(err).not.toHaveBeenCalled();
    err.mockRestore();
  });
});
