import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

const cabinet = vi.hoisted(() => ({
  listBooks: vi.fn(),
  saveBook: vi.fn(),
  listTemplateRecords: vi.fn(),
  saveTemplateRecord: vi.fn(),
  copyBookToNewNumber: vi.fn(),
}));

vi.mock('next-auth', () => ({ getServerSession: async () => ({ user: { email: 'writer@motorcontrols.com' } }) }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@/lib/draft-cabinet', () => ({
  ...cabinet,
  TemplateOwnerError: class TemplateOwnerError extends Error {
    readonly status = 403;
  },
}));

import { errorResponse, INVALID_JSON_MESSAGE, InvalidJsonError, PublicError, readJsonBody } from '@/lib/api-errors';
import { GET as LIST_DRAFTS, POST as SAVE_DRAFT } from '@/app/api/drafts/route';
import { GET as LIST_TEMPLATES, POST as SAVE_TEMPLATE } from '@/app/api/templates/route';
import { POST as COPY } from '@/app/api/drafts/copy/route';

const INTERNAL = 'Invalid `prisma.omManual.findUnique()` invocation: column "secret_col" does not exist';

const raw = (url: string, body: string) =>
  new Request('http://localhost' + url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }) as unknown as NextRequest;

let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  Object.values(cabinet).forEach((f) => f.mockReset());
  logged = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => logged.mockRestore());

describe('error helper', () => {
  it('an unexpected error answers 500 with the fixed message and logs the detail', async () => {
    const err = new Error(INTERNAL);
    const res = errorResponse('label', err, 'Failed to save draft');
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Failed to save draft' });
    expect(logged).toHaveBeenCalledWith('label', err);
  });

  it('a message written for the user keeps its text and status', async () => {
    const res = errorResponse('label', new PublicError('No saved book for X.', 404), 'fallback');
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'No saved book for X.' });
  });

  it('a body that is not JSON is a 400', async () => {
    await expect(readJsonBody(raw('/x', '{not json'))).rejects.toBeInstanceOf(InvalidJsonError);
    const res = errorResponse('label', new InvalidJsonError(), 'fallback');
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: INVALID_JSON_MESSAGE });
  });

  it('a JSON body that is not an object reads as empty', async () => {
    expect(await readJsonBody(raw('/x', '[1,2]'))).toEqual({});
    expect(await readJsonBody(raw('/x', 'null'))).toEqual({});
    expect(await readJsonBody(raw('/x', '{"a":1}'))).toEqual({ a: 1 });
  });
});

describe('routes', () => {
  it('list failures answer with a fixed message', async () => {
    cabinet.listBooks.mockRejectedValue(new Error(INTERNAL));
    const res = await LIST_DRAFTS();
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain('prisma');
    cabinet.listTemplateRecords.mockRejectedValue(new Error(INTERNAL));
    const t = await LIST_TEMPLATES();
    expect(t.status).toBe(500);
    expect(await t.json()).toEqual({ error: 'Failed to load templates' });
  });

  it('save failures answer with a fixed message', async () => {
    cabinet.saveBook.mockRejectedValue(new Error(INTERNAL));
    const res = await SAVE_DRAFT(raw('/api/drafts', '{"documentNumber":"MCI-PS-9999997-OMM-REV0"}'));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Failed to save draft' });
    cabinet.saveTemplateRecord.mockRejectedValue(new Error(INTERNAL));
    const t = await SAVE_TEMPLATE(raw('/api/templates', '{"id":"user:9999997"}'));
    expect(t.status).toBe(500);
    expect(await t.json()).toEqual({ error: 'Failed to save template' });
  });

  it('a body that is not JSON is a 400 and nothing is saved', async () => {
    const res = await SAVE_DRAFT(raw('/api/drafts', '{"documentNumber":'));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: INVALID_JSON_MESSAGE });
    expect(cabinet.saveBook).not.toHaveBeenCalled();
    const t = await SAVE_TEMPLATE(raw('/api/templates', 'nope'));
    expect(t.status).toBe(400);
    expect(cabinet.saveTemplateRecord).not.toHaveBeenCalled();
  });

  it('a user-facing conflict keeps its message and 409; other errors do not', async () => {
    const body = '{"from":"MCI-PS-9999997-A-OMM-REV0","to":"MCI-PS-9999997-B-OMM-REV0"}';
    cabinet.copyBookToNewNumber.mockRejectedValue(new PublicError('MCI-PS-9999997-B-OMM-REV0 already has a book. Open that number or pick a different one.'));
    const a = await COPY(raw('/api/drafts/copy', body));
    expect(a.status).toBe(409);
    expect((await a.json()).error).toMatch(/already has a book/);
    cabinet.copyBookToNewNumber.mockRejectedValue(new Error('Unique constraint already exists on (secret_col)'));
    const b = await COPY(raw('/api/drafts/copy', body));
    expect(b.status).toBe(500);
    expect(await b.json()).toEqual({ error: 'Could not copy the book.' });
  });
});
