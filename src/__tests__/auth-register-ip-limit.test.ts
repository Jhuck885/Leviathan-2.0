import { describe, expect, it, vi } from 'vitest';

const t = vi.hoisted(() => ({ reserve: vi.fn() }));
vi.mock('@/lib/prisma', () => ({ prisma: { user: { findUnique: vi.fn(), create: vi.fn() } }, isDatabaseConfigured: () => true }));
vi.mock('next/server', async (orig) => ({ ...(await orig<object>()), after: vi.fn() }));
vi.mock('@/lib/auth-throttle', async (orig) => ({ ...(await orig<object>()), reserveAttemptDetailed: t.reserve }));

import { POST } from '@/app/api/auth/register/route';
import { REGISTER_IP_POLICY } from '@/lib/auth-throttle';
import type { NextRequest } from 'next/server';

const post = async (headers: Record<string, string>) => {
  const req = new Request('http://x/api/auth/register', {
    method: 'POST',
    headers,
    body: JSON.stringify({ email: 'nobody@motorcontrols.com', password: 'Leviathan#2026' }),
  });
  const res = await POST(req as unknown as NextRequest);
  return { status: res.status, body: await res.json() };
};

describe('register IP limit', () => {
  it('counts each attempt against the client IP', async () => {
    t.reserve.mockReset().mockResolvedValue({ ok: true });
    expect((await post({ 'x-forwarded-for': '203.0.113.9' })).status).toBe(200);
    expect(t.reserve).toHaveBeenCalledTimes(1);
    const [[key, policy]] = t.reserve.mock.calls[0][0];
    expect(key).toMatch(/^registerip:/);
    expect(key).not.toContain('203.0.113.9');
    expect(policy).toBe(REGISTER_IP_POLICY);
  });

  it('a locked IP gets 429 with the neutral wait message, before any account check', async () => {
    t.reserve.mockReset().mockResolvedValue({ ok: false, retryAfterMs: 15 * 60_000 + 5 });
    const r = await post({ 'x-forwarded-for': '203.0.113.9' });
    expect(r).toEqual({ status: 429, body: { error: 'Too many attempts. Try again in 15 minutes.' } });
  });
});
