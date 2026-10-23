import { describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

const cabinet = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock('next-auth', () => ({ getServerSession: async () => ({ user: { email: 'writer@motorcontrols.com' } }) }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@/lib/draft-cabinet', () => ({ saveBookFromEditor: cabinet.save, listBooks: vi.fn() }));

import { POST } from '@/app/api/drafts/route';
import { NumberMovedError } from '@/lib/admin-number-edit';

const post = (body: unknown) => POST(new Request('http://x/api/drafts', { method: 'POST', body: JSON.stringify(body) }) as unknown as NextRequest);

describe('POST /api/drafts under a number the owner edited away', () => {
  it('is 409 NUMBER_MOVED and names the new number', async () => {
    cabinet.save.mockRejectedValueOnce(new NumberMovedError('MCI-PS-9999997-A-OMM-REV0', 'MCI-PS-9999974-A-OMM-REV0'));
    const res = await post({ documentNumber: 'MCI-PS-9999997-A-OMM-REV0' });
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body).toMatchObject({ code: 'NUMBER_MOVED', movedTo: 'MCI-PS-9999974-A-OMM-REV0' });
    expect(body.error).toMatch(/renumbered to MCI-PS-9999974-A-OMM-REV0.*Nothing was saved/);
  });

  it('other failures are unchanged (500)', async () => {
    cabinet.save.mockRejectedValueOnce(new Error('boom'));
    const res = await post({ documentNumber: 'X' });
    expect(res.status).toBe(500);
  });
});
