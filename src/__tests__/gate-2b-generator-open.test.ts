// @vitest-environment jsdom
// Generator Register & Open on PS Go-By stores the book with its Current row in one request before
// the builder opens; the RO Template (TRT default) still registers first, as before.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: { email: 'writer@motorcontrols.com' } } }) }));

import { DocumentNumberGenerator } from '@/components/DocumentNumberGenerator';

let root: Root;
let host: HTMLDivElement;
let calls: { url: string; method: string; body: Record<string, unknown> | null }[];
let openNewAnswer: { status: number; body: unknown };

const json = (status: number, body: unknown) => ({ ok: status < 300, status, json: async () => body }) as Response;
const button = (label: RegExp) =>
  [...host.querySelectorAll('button')].find((b) => label.test((b.textContent || '').trim())) as HTMLButtonElement | undefined;

function type(placeholder: string, value: string) {
  const input = host.querySelector(`input[placeholder="${placeholder}"]`) as HTMLInputElement;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

async function fillOmm(division: RegExp) {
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
const launched = (n: string) => !!localStorage.getItem('mci_om_server_known_' + n);

beforeEach(async () => {
  localStorage.clear();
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

describe('Register & Open on the RO Template (TRT default) is unchanged', () => {
  it('registers first, then stores its RO Template book through Save Draft', async () => {
    await fillOmm(/^TRT/);
    await registerAndOpen();
    await vi.waitFor(() => expect(posted('/api/drafts')).toHaveLength(1));
    expect(posted('/api/register')).toHaveLength(1);
    expect(posted('/api/drafts/open-new')).toHaveLength(0);
    const order = calls.filter((c) => c.method === 'POST').map((c) => c.url);
    expect(order).toEqual(['/api/register', '/api/drafts']);
  });
});
