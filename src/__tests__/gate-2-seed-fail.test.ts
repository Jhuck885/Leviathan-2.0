// @vitest-environment jsdom
// A new book that cannot be stored on the RO Template does not open: the builder is not opened,
// the reason is shown, the button is released and the browser keeps no half-seeded copy.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: { email: 'writer@motorcontrols.com' } } }) }));

import { DocumentNumberGenerator } from '@/components/DocumentNumberGenerator';
import { seedRegisterLaunch, storeRoTemplateBook } from '@/lib/om-register-launch';
import { RO_TEMPLATE_ID } from '@/lib/om-wet-templates';
import { omBuilderHref as builderHref } from '@/lib/om-draft-boot';

const NUMBER = 'MCI\u2013TRT-9999997\u2013GATE CLIENT\u2013GATE SITE\u2013OMM\u2013REV0.1';
const ROW = {
  id: 'row1', documentNumber: NUMBER, baseKey: 'k', projectType: 'TRT', projectTypeName: 'Treatment',
  projectNumber: '9999997', client: 'GATE CLIENT', description: 'GATE SITE', category: 'om', docType: 'OMM',
  docTypeName: 'O&M Manual', revision: '0.1', revisionType: 'review', revisionLabel: 'Review', status: 'Current',
  createdAt: '2026-10-26T00:00:00.000Z',
};
// A reserved PS number (Add to Register) with no book yet.
const PS_NUMBER = 'MCI\u2013PS-9999997\u2013PS CLIENT\u2013PS SITE\u2013OMM\u2013REV0.1';
const PS_ROW = { ...ROW, id: 'row2', documentNumber: PS_NUMBER, projectType: 'PS', projectTypeName: 'Pump Station', client: 'PS CLIENT', description: 'PS SITE' };

let root: Root;
let host: HTMLDivElement;
let seedReply: () => Promise<Response>;
let seedPosts: string[];
let seedBodies: Record<string, unknown>[];
let navigations: string[];
const realLocation = window.location;

const json = (status: number, body: unknown) => ({ ok: status < 300, status, json: async () => body }) as Response;

function button(label: RegExp): HTMLButtonElement | undefined {
  return [...host.querySelectorAll('button')].find((b) => label.test((b.textContent || '').trim())) as HTMLButtonElement | undefined;
}

beforeEach(async () => {
  localStorage.clear();
  seedPosts = [];
  seedBodies = [];
  navigations = [];
  seedReply = async () => json(500, { error: 'Server error' });
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const u = String(url);
      if (u === '/api/register') return Promise.resolve(json(200, { entries: [ROW, PS_ROW] }));
      // The row is already Current: its book is stored on it (POST /api/drafts/open-new?row=existing).
      if (u === '/api/drafts/open-new?row=existing' && init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        seedPosts.push(body.documentNumber);
        seedBodies.push(body);
        return seedReply();
      }
      if (u.startsWith('/api/drafts/')) return Promise.resolve(json(404, {}));
      return Promise.resolve(json(200, { ok: true }));
    })
  );
  vi.stubGlobal('alert', vi.fn());
  // Record navigation instead of performing it.
  const loc = realLocation;
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: new Proxy(loc, {
      set(_t, k, v) {
        if (k === 'href') navigations.push(String(v));
        return true;
      },
      get(t, k) {
        const v = Reflect.get(t, k);
        return typeof v === 'function' ? v.bind(t) : v;
      },
    }),
  });
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root.render(createElement(DocumentNumberGenerator));
  });
  await vi.waitFor(() => expect(host.textContent).toContain('GATE CLIENT'));
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  Object.defineProperty(window, 'location', { configurable: true, value: realLocation });
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** The O&M button on the register row (the generator's own O&M category button comes first). */
function rowOm(client = 'GATE CLIENT'): HTMLButtonElement {
  const row = [...host.querySelectorAll('tr')].find((tr) => (tr.textContent || '').includes(client))!;
  return [...row.querySelectorAll('button')].find((b) => /^(O&M|Opening\u2026)$/.test((b.textContent || '').trim())) as HTMLButtonElement;
}

describe('register row O&M: the RO Template seed fails', () => {
  it('does not open the builder, shows why, releases the button and keeps no browser copy', async () => {
    await act(async () => {
      rowOm().click();
    });
    await vi.waitFor(() => expect(seedPosts).toEqual([NUMBER]));
    await vi.waitFor(() => expect(host.querySelector('[role="alert"]')?.textContent || '').toMatch(/did not open/));
    const alertText = host.querySelector('[role="alert"]')!.textContent!;
    expect(alertText).toContain(NUMBER);
    expect(alertText).toMatch(/Nothing was saved/);
    expect(navigations).toEqual([]);
    expect(rowOm().disabled).toBe(false);
    expect(rowOm().textContent).toBe('O&M');
    expect(localStorage.getItem('mci_om_draft_' + NUMBER)).toBeNull();
    expect(globalThis.alert).not.toHaveBeenCalled();
  });

  it('opens on the next try once the seed is stored, and the message clears', async () => {
    await act(async () => {
      rowOm().click();
    });
    await vi.waitFor(() => expect(host.querySelector('[role="alert"]')).not.toBeNull());
    seedReply = async () => json(200, { ok: true });
    await act(async () => {
      rowOm().click();
    });
    await vi.waitFor(() => expect(navigations).toEqual([builderHref(NUMBER)]));
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(localStorage.getItem('mci_om_draft_' + NUMBER)).not.toBeNull();
  });
});

describe('register row O&M on a reserved number with no book (PS)', () => {
  it('stores the template book on the row, then opens the builder at ?doc=<number>', async () => {
    seedReply = async () => json(200, { ok: true });
    await act(async () => {
      rowOm('PS CLIENT').click();
    });
    await vi.waitFor(() => expect(navigations).toEqual([builderHref(PS_NUMBER)]));
    expect(seedPosts).toEqual([PS_NUMBER]);
    expect(seedBodies[0]).toMatchObject({
      documentNumber: PS_NUMBER,
      ctx: { documentNumber: PS_NUMBER, projectType: 'PS', psTemplateId: 'ps-go-by' },
      fields: {},
      customSections: {},
      status: 'draft',
    });
  });

  it('does not open when the book is not stored, and says why', async () => {
    await act(async () => {
      rowOm('PS CLIENT').click();
    });
    await vi.waitFor(() => expect(seedPosts).toEqual([PS_NUMBER]));
    await vi.waitFor(() => expect(host.querySelector('[role="alert"]')?.textContent || '').toMatch(/could not be stored/));
    expect(host.querySelector('[role="alert"]')!.textContent).toContain(PS_NUMBER);
    expect(navigations).toEqual([]);
    expect(rowOm('PS CLIENT').disabled).toBe(false);
  });
});

describe('the RO Template seed itself', () => {
  const ctx = { documentNumber: NUMBER, projectType: 'TRT', wetTemplateId: RO_TEMPLATE_ID, client: 'GATE CLIENT' };

  it('a rejected post (or template load) is caught and reported, not thrown', async () => {
    const res = await seedRegisterLaunch(NUMBER, ctx, { status: 'new' }, async () => {
      throw new Error('chunk failed');
    });
    expect(res).toMatchObject({ seeded: true, ok: false });
    expect(res.error).toBeTruthy();
    expect(localStorage.getItem('mci_om_draft_' + NUMBER)).toBeNull();
  });

  it('a refused post removes the browser copy the seed wrote; a stored one keeps it', async () => {
    expect(await storeRoTemplateBook(NUMBER, ctx, async () => ({ ok: false, error: 'nope' }))).toEqual({ ok: false, error: 'nope' });
    expect(localStorage.getItem('mci_om_draft_' + NUMBER)).toBeNull();
    expect(await storeRoTemplateBook(NUMBER, ctx, async () => ({ ok: true }))).toEqual({ ok: true });
    expect(localStorage.getItem('mci_om_draft_' + NUMBER)).not.toBeNull();
  });
});
