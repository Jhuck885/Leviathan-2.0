// @vitest-environment jsdom
// Generator Register & Open stores the book with its Current row in one request before the builder
// opens, on every template (official, user, Blank, RO Template). If that request fails the builder
// does not open and the browser keeps no copy of the book.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: { email: 'writer@motorcontrols.com' } } }) }));

import { DocumentNumberGenerator } from '@/components/DocumentNumberGenerator';
import { blankBookPayload } from '@/lib/om-start-blank';

let root: Root;
let host: HTMLDivElement;
let calls: { url: string; method: string; body: Record<string, unknown> | null }[];
let openNewAnswer: { status: number; body: unknown };

const USER_TEMPLATE = {
  id: 'user:gate2b',
  name: 'Gate 2b template',
  hint: '',
  division: 'PS',
  kind: 'OMM',
  ownerEmail: 'writer@motorcontrols.com',
  createdAt: '2026-10-26T00:00:00.000Z',
  baseTemplateId: 'ps-go-by',
  snapshot: { fields: { s1: 'From the user template' }, customSections: {}, sectionOverrides: {}, mediaMap: {} },
};

const json = (status: number, body: unknown) => ({ ok: status < 300, status, json: async () => body }) as Response;
const button = (label: RegExp) =>
  [...host.querySelectorAll('button')].find((b) => label.test((b.textContent || '').trim())) as HTMLButtonElement | undefined;

function type(placeholder: string, value: string) {
  const input = host.querySelector(`input[placeholder="${placeholder}"]`) as HTMLInputElement;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function pick(value: string) {
  const select = [...host.querySelectorAll('select')].find((s) => [...s.options].some((o) => o.value === value))!;
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(select, value);
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

async function fillOmm(division: RegExp, template?: string) {
  await act(async () => {
    button(division)!.click();
  });
  await act(async () => {
    type('e.g. 0000502', '9999997');
    type('e.g. Childress Hall GC', 'GATE CLIENT');
    type('e.g. Irrigation Pump Station', 'GATE SITE');
  });
  await act(async () => {
    button(/^O&M$/)!.click();
  });
  await act(async () => {
    const select = [...host.querySelectorAll('select')].find((s) => [...s.options].some((o) => o.value === 'OMM'))!;
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(select, 'OMM');
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  if (template) {
    await act(async () => {
      pick(template);
    });
  }
  await act(async () => {
    button(/^REV0\.1$/)!.click();
  });
}

async function registerAndOpen() {
  await act(async () => {
    button(/^Register & Open$/)!.click();
  });
}

const posted = (url: string) => calls.filter((c) => c.url === url && c.method === 'POST');
const posts = () => calls.filter((c) => c.method === 'POST').map((c) => c.url);
const launched = (n: string) => !!localStorage.getItem('mci_om_server_known_' + n);

beforeEach(async () => {
  localStorage.clear();
  localStorage.setItem('mci_carta_user_templates', JSON.stringify([USER_TEMPLATE]));
  calls = [];
  openNewAnswer = { status: 200, body: { ok: true } };
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const u = String(url);
      const method = init?.method || 'GET';
      calls.push({ url: u, method, body: init?.body ? JSON.parse(String(init.body)) : null });
      if (u === '/api/drafts/open-new') return Promise.resolve(json(openNewAnswer.status, openNewAnswer.body));
      if (u === '/api/register' && method === 'POST') {
        const sent = JSON.parse(String(init!.body));
        return Promise.resolve(json(200, { entry: { id: 'r1', ...sent, status: 'Current' } }));
      }
      if (u === '/api/register') return Promise.resolve(json(200, { entries: [] }));
      if (u.startsWith('/api/drafts/')) return Promise.resolve(json(404, {}));
      return Promise.resolve(json(200, { ok: true }));
    })
  );
  vi.stubGlobal('alert', vi.fn());
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root.render(createElement(DocumentNumberGenerator));
  });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Register & Open on PS Go-By', () => {
  it('stores the Go-By book with its Current row (one request), then opens the builder', async () => {
    await fillOmm(/^PS/);
    await registerAndOpen();
    await vi.waitFor(() => expect(posted('/api/drafts/open-new')).toHaveLength(1));
    const sent = posted('/api/drafts/open-new')[0].body!;
    const n = String(sent.documentNumber);
    expect(n).toMatch(/^MCI\u2013PS-9999997\u2013/);
    expect(sent).toMatchObject({
      ctx: { documentNumber: n, projectType: 'PS', projectNumber: '9999997', docType: 'OMM', revision: '0.1', psTemplateId: 'ps-go-by' },
      fields: {},
      customSections: {},
      mediaMap: {},
      cover: {},
      revisionRows: [],
      status: 'draft',
    });
    expect(posted('/api/register')).toHaveLength(0);
    expect(posted('/api/drafts')).toHaveLength(0);
    // It checked for a saved book first, and stored this one before opening.
    const lookup = calls.findIndex((c) => c.url === '/api/drafts/' + encodeURIComponent(n));
    expect(lookup).toBeGreaterThanOrEqual(0);
    expect(lookup).toBeLessThan(calls.findIndex((c) => c.url === '/api/drafts/open-new'));
    await vi.waitFor(() => expect(launched(n)).toBe(true));
  });

  it('does not open when the book and row are not stored, and says why', async () => {
    openNewAnswer = { status: 409, body: { error: 'X is already Current in the register.' } };
    await fillOmm(/^PS/);
    await registerAndOpen();
    await vi.waitFor(() => expect(host.querySelector('[role="alert"]')?.textContent).toMatch(/already Current/));
    const n = String(posted('/api/drafts/open-new')[0].body!.documentNumber);
    expect(launched(n)).toBe(false);
    expect(button(/^Register & Open$/)?.disabled).toBe(false);
  });
});

async function refusedLeavesNothing(division: RegExp, template?: string) {
  openNewAnswer = { status: 409, body: { error: 'X is already Current in the register.' } };
  await fillOmm(division, template);
  await registerAndOpen();
  await vi.waitFor(() => expect(host.querySelector('[role="alert"]')?.textContent).toMatch(/already Current|could not be stored/));
  const n = String(posted('/api/drafts/open-new')[0].body!.documentNumber);
  expect(posts()).toEqual(['/api/drafts/open-new']);
  expect(launched(n)).toBe(false);
  expect(localStorage.getItem('mci_om_draft_' + n)).toBeNull();
  expect(globalThis.alert).not.toHaveBeenCalled();
  expect(button(/^Register & Open$/)?.disabled).toBe(false);
}

describe('Register & Open on a user template', () => {
  it('stores the seeded book with its Current row (one request), then opens the builder', async () => {
    await fillOmm(/^PS/, USER_TEMPLATE.id);
    await registerAndOpen();
    await vi.waitFor(() => expect(posted('/api/drafts/open-new')).toHaveLength(1));
    expect(posts()).toEqual(['/api/drafts/open-new']);
    const sent = posted('/api/drafts/open-new')[0].body!;
    const n = String(sent.documentNumber);
    expect(sent).toMatchObject({ ctx: { documentNumber: n, projectType: 'PS', psTemplateId: 'ps-go-by' }, fields: { s1: 'From the user template' } });
    expect((sent.ctx as Record<string, unknown>).manualStatus).toBeUndefined();
    await vi.waitFor(() => expect(launched(n)).toBe(true));
  });

  it('does not open, and keeps no copy, when the book and row are not stored', async () => {
    await refusedLeavesNothing(/^PS/, USER_TEMPLATE.id);
  });
});

describe('Register & Open on Blank', () => {
  it('stores the blank book with its Current row (one request), then opens the builder', async () => {
    await fillOmm(/^PS/, 'blank');
    await registerAndOpen();
    await vi.waitFor(() => expect(posted('/api/drafts/open-new')).toHaveLength(1));
    expect(posts()).toEqual(['/api/drafts/open-new']);
    const sent = posted('/api/drafts/open-new')[0].body!;
    const n = String(sent.documentNumber);
    expect({ ...sent, savedAt: '' }).toEqual({ ...blankBookPayload(n, sent.ctx as Record<string, unknown>), savedAt: '' });
    expect((sent.ctx as Record<string, unknown>).psTemplateId).toBe('blank');
    await vi.waitFor(() => expect(launched(n)).toBe(true));
  });

  it('does not open, and keeps no copy, when the book and row are not stored', async () => {
    await refusedLeavesNothing(/^PS/, 'blank');
  });
});

describe('Register & Open on the RO Template (TRT default)', () => {
  it('stores its RO Template book with its Current row (one request), then opens the builder', async () => {
    await fillOmm(/^TRT/);
    await registerAndOpen();
    await vi.waitFor(() => expect(posted('/api/drafts/open-new')).toHaveLength(1));
    expect(posts()).toEqual(['/api/drafts/open-new']);
    const sent = posted('/api/drafts/open-new')[0].body!;
    const n = String(sent.documentNumber);
    expect((sent.ctx as Record<string, unknown>).wetTemplateId).toBe('ro-template');
    expect(Object.keys(sent.customSections as object).length).toBeGreaterThan(0);
    await vi.waitFor(() => expect(launched(n)).toBe(true));
  });

  it('does not open, keeps no copy and leaves no row when the book is not stored', async () => {
    await refusedLeavesNothing(/^TRT/);
    expect(host.querySelector('[role="alert"]')!.textContent).toMatch(/RO Template/);
  });
});
