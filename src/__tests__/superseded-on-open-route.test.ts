// GET /api/drafts/[number] says when the revision is superseded, so the builder opens it read-only
// before any save (Designer D-P0-2, audit P1-5).
import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { NextRequest } from 'next/server';

const state = vi.hoisted(() => ({ superseded: null as null | { currentRevision: string; currentNumber: string }, failRegister: false }));
vi.mock('next-auth', () => ({ getServerSession: async () => ({ user: { email: 'writer@motorcontrols.com' } }) }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@/lib/draft-cabinet', () => ({
  loadBook: async (n: string) => ({ documentNumber: n, fields: {}, ctx: { documentNumber: n, projectType: 'PS' } }),
  deleteBook: async () => false,
  supersededOnOpen: async () => {
    if (state.failRegister) return null;
    return state.superseded;
  },
}));

import { GET } from '@/app/api/drafts/[documentNumber]/route';

const N = 'MCI\u2013PS-9999997\u2013RO\u2013WSP\u2013REV0.1';
const get = (n: string) =>
  GET(new Request('http://localhost/api/drafts/' + encodeURIComponent(n)) as unknown as NextRequest, {
    params: Promise.resolve({ documentNumber: encodeURIComponent(n) }),
  });

beforeEach(() => {
  state.superseded = null;
  state.failRegister = false;
});

describe('GET a book: superseded on open', () => {
  it('a superseded revision: the reply names the Current revision and its number', async () => {
    state.superseded = { currentRevision: '0.2', currentNumber: 'MCI\u2013PS-9999997\u2013RO\u2013WSP\u2013REV0.2' };
    const res = await get(N);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.draft.documentNumber).toBe(N);
    expect(body.superseded).toEqual(state.superseded);
  });

  it('a Current revision (or no register answer): no superseded field, the book opens as before', async () => {
    const res = await get(N);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body).not.toHaveProperty('superseded');
    state.failRegister = true;
    expect(await (await get(N)).json()).not.toHaveProperty('superseded');
  });
});
