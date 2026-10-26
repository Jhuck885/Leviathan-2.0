// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

vi.mock('next-auth/react', () => ({ useSession: () => ({ data: null }) }));

import { DocumentNumberGenerator } from '@/components/DocumentNumberGenerator';
import { SessionEmailContext } from '@/lib/session-email-context';
import { OWNER_EMAIL, REGISTER_REMOVE_FORBIDDEN_MESSAGE } from '@/lib/owner';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const NUMBER = 'MCI-TRT-9999997-E2E CLIENT-E2E DESC-OMM-REV0';
const ROW = {
  id: 'row-9999997', documentNumber: NUMBER, baseKey: 'TRT|9999997|OMM', projectType: 'TRT',
  projectTypeName: 'Treatment', projectNumber: '9999997', client: 'E2E CLIENT', description: 'E2E DESC',
  category: 'om', docType: 'OMM', docTypeName: 'O&M Manual', revision: '0', revisionType: 'IFC',
  revisionLabel: 'Rev 0', status: 'Current', supersededBy: null, createdBy: null,
  createdAt: '2026-10-26T12:00:00.000Z', updatedAt: '2026-10-26T12:00:00.000Z',
};

let deleteStatus = 403;
const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
  if (init?.method === 'DELETE') {
    return new Response(JSON.stringify(deleteStatus === 200 ? { ok: true } : { error: REGISTER_REMOVE_FORBIDDEN_MESSAGE }), { status: deleteStatus });
  }
  if (String(url).startsWith('/api/register')) return new Response(JSON.stringify({ entries: [ROW] }), { status: 200 });
  return new Response('{}', { status: 404 });
});

let root: Root | null = null;
let host: HTMLDivElement | null = null;
beforeEach(() => {
  fetchMock.mockClear();
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('alert', vi.fn());
  localStorage.setItem('mci_doc_register_migrated_to_neon', '1');
});
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  vi.unstubAllGlobals();
});

async function render(email: string | null, canClearRegister = false) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(createElement(SessionEmailContext.Provider, { value: email }, createElement(DocumentNumberGenerator, { canClearRegister })));
  });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  expect(host.textContent).toContain(NUMBER);
}
const spacer = () => host!.querySelector('[data-remove-spacer]') as HTMLElement | null;
const clearAllButton = () => [...host!.querySelectorAll('button')].find((b) => b.textContent === 'Clear all') ?? null;
const removeButton = () => host!.querySelector(`button[aria-label="Remove ${NUMBER}"]`) as HTMLButtonElement | null;

describe('register row remove (×) button', () => {
  it('is hidden for a signed-in user who is not the owner', async () => {
    await render('docnum.writer@motorcontrols.com');
    expect(removeButton()).toBeNull();
    expect([...host!.querySelectorAll('button')].some((b) => b.textContent === '×')).toBe(false);
  });

  it('leaves an aria-hidden spacer with the same classes where the × would be', async () => {
    await render(OWNER_EMAIL);
    const buttonClass = removeButton()!.className;
    act(() => root?.unmount());
    host?.remove();
    await render('docnum.writer@motorcontrols.com');
    const s = spacer();
    expect(s).not.toBeNull();
    expect(s!.tagName).toBe('SPAN');
    expect(s!.getAttribute('aria-hidden')).toBe('true');
    expect(s!.className.startsWith(buttonClass)).toBe(true);
    expect(s!.className).toContain('invisible');
  });

  it('owner rows have no spacer', async () => {
    await render(OWNER_EMAIL);
    expect(spacer()).toBeNull();
  });

  it('is hidden with no session email', async () => {
    await render(null);
    expect(removeButton()).toBeNull();
  });

  it('is shown for the owner', async () => {
    await render(OWNER_EMAIL);
    expect(removeButton()).not.toBeNull();
  });

  it('on a 403, shows the short message and keeps the row', async () => {
    deleteStatus = 403;
    await render(OWNER_EMAIL);
    await act(async () => { removeButton()!.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(host!.textContent).toContain('Only the owner can delete this entry. Ask them to delete it.');
    expect(host!.textContent).toContain(NUMBER);
    expect(removeButton()).not.toBeNull();
    expect(alert).not.toHaveBeenCalled();
  });
});

describe('register Clear all button', () => {
  it('is hidden unless the page says the user can clear the register', async () => {
    await render('docnum.writer@motorcontrols.com');
    expect(clearAllButton()).toBeNull();
  });

  it('is hidden for the owner too when the owner is not a register admin', async () => {
    await render(OWNER_EMAIL, false);
    expect(clearAllButton()).toBeNull();
  });

  it('is shown when the page says the user can clear the register', async () => {
    await render('docnum.writer@motorcontrols.com', true);
    expect(clearAllButton()).not.toBeNull();
  });
});
