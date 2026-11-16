import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

const store = vi.hoisted(() => ({ rows: new Map<string, Record<string, unknown>>() }));
const who = vi.hoisted(() => ({ email: 'author@motorcontrols.com' }));

vi.mock('next-auth', () => ({ getServerSession: async () => ({ user: { email: who.email } }) }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@/lib/prisma', () => ({ isDatabaseConfigured: () => true, prisma: {} }));
vi.mock('@/repositories/implementations/prisma-om-manual-repository', () => ({
  getPrismaOmManualRepository: () => ({
    saveFull: async (p: Record<string, unknown>) => {
      const now = new Date().toISOString();
      const row = { id: 'r1', createdAt: now, updatedAt: now, ...p };
      store.rows.set(String(p.documentNumber), row);
      return row;
    },
    getFull: async (n: string) => store.rows.get(n) ?? null,
    listSummaries: async () =>
      [...store.rows.values()].map((r) => ({ documentNumber: r.documentNumber, status: r.status })),
  }),
}));

import { POST } from '@/app/api/templates/route';
import { POST as SAVE_DRAFT } from '@/app/api/drafts/route';
import { saveBook, TEMPLATE_SAVE_MESSAGE } from '@/lib/draft-cabinet';
import { OWNER_EMAIL } from '@/lib/owner';

const ID = 'user:9999997-template-a';
const KEY = 'TEMPLATE::' + ID;
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

const post = (body: Record<string, unknown>) =>
  POST(
    new Request('http://localhost/api/templates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }) as unknown as NextRequest
  );

const template = (extra: Record<string, unknown> = {}) => ({
  id: ID,
  name: '9999997 template',
  division: 'PS',
  kind: 'OMM',
  snapshot: { fields: { marker: 'one' }, customSections: {}, sectionOverrides: {}, mediaMap: {} },
  ...extra,
});

const storedCtx = () => store.rows.get(KEY)?.ctx as Record<string, unknown>;

beforeEach(() => {
  store.rows.clear();
  who.email = 'author@motorcontrols.com';
});

describe('template writes', () => {
  it('stores the signed-in account as the owner, whatever the request says', async () => {
    const res = await post(template({ ownerEmail: 'someone-else@motorcontrols.com' }));
    expect(res.status).toBe(200);
    expect(storedCtx().ownerEmail).toBe('author@motorcontrols.com');
  });

  it('the account that made a template can update it', async () => {
    expect((await post(template())).status).toBe(200);
    const res = await post(template({ snapshot: { fields: { marker: 'two' } } }));
    expect(res.status).toBe(200);
    expect((store.rows.get(KEY)?.fields as { marker: string }).marker).toBe('two');
  });

  it('another account cannot replace it (403) and the stored template is unchanged', async () => {
    expect((await post(template())).status).toBe(200);
    const before = JSON.stringify(store.rows.get(KEY));
    who.email = 'other@motorcontrols.com';
    const res = await post(template({ ownerEmail: 'author@motorcontrols.com', snapshot: { fields: { marker: 'x' } } }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'This template belongs to another account.' });
    expect(JSON.stringify(store.rows.get(KEY))).toBe(before);
  });

  it('the owner check ignores email case', async () => {
    expect((await post(template())).status).toBe(200);
    who.email = 'Author@MotorControls.com';
    expect((await post(template())).status).toBe(200);
  });

  it('pictures in the snapshot go through the same check as Save Draft', async () => {
    const mediaMap = {
      '1.1': {
        images: [
          { id: 'ok', dataUrl: PNG },
          { id: 'bad', dataUrl: 'data:text/html;base64,PGI+aGk8L2I+' },
        ],
      },
    };
    expect((await post(template({ snapshot: { fields: {}, mediaMap } }))).status).toBe(200);
    const images = ((store.rows.get(KEY)?.mediaMap as Record<string, { images: { id: string; dataUrl: string }[] }>)['1.1']).images;
    expect(images.find((i) => i.id === 'ok')?.dataUrl).toBe(PNG);
    expect(images.find((i) => i.id === 'bad')?.dataUrl).toBe('');
  });
});

describe('who may replace a stored template', () => {
  const seed = (row: Record<string, unknown>) =>
    store.rows.set(KEY, { documentNumber: KEY, status: 'template', ctx: { id: ID }, fields: { marker: 'stored' }, ...row });
  const marker = () => (store.rows.get(KEY)?.fields as { marker: string }).marker;

  it('the account that stored it first decides, before the saved owner field', async () => {
    seed({ createdBy: 'author@motorcontrols.com', ctx: { id: ID, ownerEmail: 'other@motorcontrols.com' } });
    who.email = 'other@motorcontrols.com';
    expect((await post(template())).status).toBe(403);
    expect(marker()).toBe('stored');
    who.email = 'author@motorcontrols.com';
    expect((await post(template())).status).toBe(200);
    expect(marker()).toBe('one');
  });

  it('the saved owner field decides when the first account is not recorded', async () => {
    seed({ ctx: { id: ID, ownerEmail: 'author@motorcontrols.com' } });
    who.email = 'other@motorcontrols.com';
    expect((await post(template())).status).toBe(403);
    who.email = 'author@motorcontrols.com';
    expect((await post(template())).status).toBe(200);
  });

  it('a template with no recorded owner: anyone else is refused (403)', async () => {
    seed({});
    const res = await post(template());
    expect(res.status).toBe(403);
    expect(marker()).toBe('stored');
  });

  it('a template with no recorded owner: the app owner can replace it', async () => {
    seed({});
    who.email = OWNER_EMAIL;
    expect((await post(template())).status).toBe(200);
    expect(marker()).toBe('one');
  });
});

describe('Save Draft never writes a template', () => {
  it.each([KEY, 'template::' + ID, '  ' + KEY])('refuses %j with a 400 and leaves the template as it was', async (key) => {
    expect((await post(template())).status).toBe(200);
    const before = JSON.stringify(store.rows.get(KEY));
    who.email = 'other@motorcontrols.com';
    const res = await SAVE_DRAFT(
      new Request('http://localhost/api/drafts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ documentNumber: key, ctx: { ownerEmail: 'other@motorcontrols.com' }, fields: { marker: 'x' } }),
      }) as unknown as NextRequest
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: TEMPLATE_SAVE_MESSAGE });
    expect(JSON.stringify(store.rows.get(KEY))).toBe(before);
  });

  it('saveBook itself refuses a template key', async () => {
    await expect(saveBook(OWNER_EMAIL, { documentNumber: KEY })).rejects.toMatchObject({ status: 400 });
  });
});
