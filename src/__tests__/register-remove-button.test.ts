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
const NUMBER2 = 'MCI-TRT-9999997-E2E CLIENT-E2E DESC2-OMM-REV0';
const NUMBER3 = 'MCI-TRT-9999997-E2E CLIENT-E2E DESC3-OMM-REV0';
const ROW = {
  id: 'row-9999997', documentNumber: NUMBER, baseKey: 'TRT|9999997|OMM', projectType: 'TRT',
  projectTypeName: 'Treatment', projectNumber: '9999997', client: 'E2E CLIENT', description: 'E2E DESC',
  category: 'om', docType: 'OMM', docTypeName: 'O&M Manual', revision: '0', revisionType: 'IFC',
  revisionLabel: 'Rev 0', status: 'Current', supersededBy: null, createdBy: null,
  createdAt: '2026-10-26T12:00:00.000Z', updatedAt: '2026-10-26T12:00:00.000Z',
};
const ROW2 = { ...ROW, id: 'row-2', documentNumber: NUMBER2, baseKey: 'TRT|9999997-2|OMM' };
const ROW3 = { ...ROW, id: 'row-3', documentNumber: NUMBER3, baseKey: 'TRT|9999997-3|OMM' };

let deleteStatus = 403;
// Per-id status for DELETE /api/register/<id>; the register list drops ids deleted with 200.
let statusById: Record<string, number> = {};
let rows = [ROW];
const deleted: string[] = [];
const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
  if (init?.method === 'DELETE') {
    const id = decodeURIComponent(String(url).split('/').pop() || '');
    const status = statusById[id] ?? deleteStatus;
    if (status === 200) {
      deleted.push(id);
      rows = rows.filter((r) => r.id !== id);
      return new Response(JSON.stringify({ ok: true }), { status });
    }
    return new Response(JSON.stringify({ error: status === 403 ? REGISTER_REMOVE_FORBIDDEN_MESSAGE : 'Drive delete failed' }), { status });
  }
  if (String(url).startsWith('/api/register')) return new Response(JSON.stringify({ entries: rows }), { status: 200 });
  return new Response('{}', { status: 404 });
});

let root: Root | null = null;
let host: HTMLDivElement | null = null;
beforeEach(() => {
  fetchMock.mockClear();
  deleteStatus = 403;
  statusById = {};
  rows = [ROW];
  deleted.length = 0;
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

async function render(email: string | null) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(createElement(SessionEmailContext.Provider, { value: email }, createElement(DocumentNumberGenerator)));
  });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  expect(host.textContent).toContain(NUMBER);
}
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const spacer = () => host!.querySelector('[data-remove-spacer]') as HTMLElement | null;
const deleteButton = () => host!.querySelector(`button[aria-label="Delete ${NUMBER}"]`) as HTMLButtonElement | null;
const deleteSelectedButton = () => [...host!.querySelectorAll('button')].find((b) => b.textContent?.startsWith('Delete selected')) ?? null;
const checkbox = (n: string) => host!.querySelector(`input[type="checkbox"][aria-label="Select ${n}"]`) as HTMLInputElement | null;
const deletes = () => fetchMock.mock.calls.filter(([, init]) => (init as RequestInit | undefined)?.method === 'DELETE').map(([u]) => String(u));

describe('register row Delete button', () => {
  it('is hidden for a signed-in user who is not the owner', async () => {
    await render('docnum.writer@motorcontrols.com');
    expect(deleteButton()).toBeNull();
    expect([...host!.querySelectorAll('button')].some((b) => b.textContent === 'Delete')).toBe(false);
  });

  it('leaves an aria-hidden spacer with the same classes where the button would be', async () => {
    await render(OWNER_EMAIL);
    const buttonClass = deleteButton()!.className;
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
    expect(deleteButton()).toBeNull();
  });

  it('is shown for the owner, labelled Delete', async () => {
    await render(OWNER_EMAIL);
    expect(deleteButton()!.textContent).toBe('Delete');
    expect(deleteButton()!.title).toMatch(/^Delete/);
  });

  it('on a 403, shows the short message and keeps the row', async () => {
    deleteStatus = 403;
    vi.stubGlobal('confirm', vi.fn(() => true));
    await render(OWNER_EMAIL);
    await act(async () => { deleteButton()!.click(); });
    await settle();
    expect(host!.textContent).toContain('Only the owner can delete this entry. Ask them to delete it.');
    expect(host!.textContent).toContain(NUMBER);
    expect(deleteButton()).not.toBeNull();
    expect(alert).not.toHaveBeenCalled();
  });

  it('no register control says Clear', async () => {
    rows = [ROW, ROW2];
    await render(OWNER_EMAIL);
    const labels = [...host!.querySelectorAll('button, input, [title], [aria-label]')].map(
      (el) => `${el.textContent} ${el.getAttribute('title') ?? ''} ${el.getAttribute('aria-label') ?? ''}`
    );
    expect(labels.join(' | ')).not.toMatch(/clear/i);
  });

  it('asks first, naming the entry; cancelling deletes nothing', async () => {
    const ask = vi.fn(() => false);
    vi.stubGlobal('confirm', ask);
    await render(OWNER_EMAIL);
    await act(async () => { deleteButton()!.click(); });
    await settle();
    expect(String((ask.mock.calls[0] as unknown[])[0])).toMatch(new RegExp(`^Delete ${NUMBER.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\?`));
    expect(deletes()).toEqual([]);
  });

  it('deletes the entry once confirmed', async () => {
    deleteStatus = 200;
    vi.stubGlobal('confirm', vi.fn(() => true));
    await render(OWNER_EMAIL);
    await act(async () => { deleteButton()!.click(); });
    await settle();
    expect(deletes()).toEqual(['/api/register/row-9999997']);
    expect(host!.textContent).not.toContain(NUMBER);
  });
});

describe('register Delete selected', () => {
  it('checkboxes and Delete selected are hidden from anyone but the owner', async () => {
    rows = [ROW, ROW2];
    await render('docnum.writer@motorcontrols.com');
    expect(checkbox(NUMBER)).toBeNull();
    expect(deleteSelectedButton()).toBeNull();
  });

  it('is disabled until something is ticked', async () => {
    rows = [ROW, ROW2];
    await render(OWNER_EMAIL);
    expect(deleteSelectedButton()!.disabled).toBe(true);
    expect(deleteSelectedButton()!.textContent).toBe('Delete selected (0)');
  });

  it('asks with the count, then deletes only the ticked entries, one request each', async () => {
    rows = [ROW, ROW2, ROW3];
    deleteStatus = 200;
    const ask = vi.fn(() => true);
    vi.stubGlobal('confirm', ask);
    await render(OWNER_EMAIL);
    await act(async () => { checkbox(NUMBER)!.click(); });
    await act(async () => { checkbox(NUMBER3)!.click(); });
    expect(deleteSelectedButton()!.textContent).toBe('Delete selected (2)');
    await act(async () => { deleteSelectedButton()!.click(); });
    await settle();
    expect(ask).toHaveBeenCalledOnce();
    expect(String((ask.mock.calls[0] as unknown[])[0])).toMatch(/^Delete 2 selected register entries\?/);
    expect(String((ask.mock.calls[0] as unknown[])[0])).not.toMatch(/clear/i);
    expect(deletes()).toEqual(['/api/register/row-9999997', '/api/register/row-3']);
    expect(host!.textContent).not.toContain(NUMBER3);
    expect(host!.textContent).toContain(NUMBER2);
  });

  it('does nothing when the confirm is cancelled', async () => {
    rows = [ROW, ROW2];
    vi.stubGlobal('confirm', vi.fn(() => false));
    await render(OWNER_EMAIL);
    await act(async () => { checkbox(NUMBER2)!.click(); });
    await act(async () => { deleteSelectedButton()!.click(); });
    await settle();
    expect(deletes()).toEqual([]);
  });

  it('a failure on one entry does not stop the others and is listed; it stays ticked', async () => {
    rows = [ROW, ROW2, ROW3];
    deleteStatus = 200;
    statusById = { 'row-2': 500 };
    vi.stubGlobal('confirm', vi.fn(() => true));
    await render(OWNER_EMAIL);
    for (const n of [NUMBER, NUMBER2, NUMBER3]) await act(async () => { checkbox(n)!.click(); });
    await act(async () => { deleteSelectedButton()!.click(); });
    await settle();
    expect(deletes()).toEqual(['/api/register/row-9999997', '/api/register/row-2', '/api/register/row-3']);
    expect(host!.textContent).toContain(`2 of 3 deleted. Not deleted: ${NUMBER2} (Drive delete failed)`);
    expect(checkbox(NUMBER2)!.checked).toBe(true);
    expect(deleteSelectedButton()!.textContent).toBe('Delete selected (1)');
  });
});
