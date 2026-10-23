// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { DocumentRegisterEntry } from '@/domain/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
Element.prototype.scrollIntoView = function scrollIntoView() {};

const nav = vi.hoisted(() => ({ redirect: vi.fn(), pathname: '/document-register' }));
vi.mock('next/navigation', () => ({ redirect: nav.redirect, usePathname: () => nav.pathname }));
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: null }), signOut: vi.fn() }));
vi.mock('next-auth/middleware', () => ({ withAuth: () => () => null }));
vi.mock('next/link', async () => {
  const React = await import('react');
  return { default: ({ href, children, ...rest }: { href: string; children: unknown }) => React.createElement('a', { href, ...rest }, children as never) };
});

const api = vi.hoisted(() => ({
  rows: [] as DocumentRegisterEntry[],
  removeFails: false,
  remove: vi.fn(),
}));
vi.mock('@/lib/register-api', () => ({
  listRegister: vi.fn(async () => api.rows.slice()),
  addToRegister: vi.fn(),
  clearRegister: vi.fn(),
  removeFromRegister: async (id: string) => {
    api.remove(id);
    if (api.removeFails) throw new Error('Failed to remove');
    api.rows = api.rows.filter((r) => r.id !== id);
  },
}));

import HomePage from '@/app/page';
import GeneratorRedirect from '@/app/generator/page';
import { config as middlewareConfig } from '@/middleware';
import { AppNav } from '@/components/AppNav';
import { DocumentNumberGenerator } from '@/components/DocumentNumberGenerator';
import { GeneratorOmLaunch } from '@/components/GeneratorOmLaunch';
import { REGISTER_COLUMNS } from '@/components/RegisterTable';

const N36 = 'MCI-PS-9999997-RGTEST-ABCD-OMM-REV0.1';

function entry(id: string, documentNumber: string, extra: Partial<DocumentRegisterEntry> = {}): DocumentRegisterEntry {
  return {
    id,
    documentNumber,
    baseKey: documentNumber,
    projectType: 'PS',
    projectTypeName: 'Pump Station',
    projectNumber: '9999997',
    client: 'Client ' + id,
    description: 'Desc ' + id,
    category: 'om',
    docType: 'OMM',
    docTypeName: 'O&M Manual',
    revision: '0.1',
    revisionType: 'review',
    revisionLabel: 'REV0.1',
    status: 'Current',
    supersededBy: null,
    createdBy: null,
    createdAt: '2026-10-23T17:00:00.000Z',
    updatedAt: '2026-10-23T17:00:00.000Z',
    ...extra,
  };
}

let root: Root | null = null;
let host: HTMLDivElement;

async function flush() {
  for (let i = 0; i < 5; i++) await act(async () => { await Promise.resolve(); });
}

async function renderPage() {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(createElement('div', null, createElement(GeneratorOmLaunch), createElement(DocumentNumberGenerator)));
  });
  await flush();
}

const removeBtn = (id: string) => host.querySelector<HTMLButtonElement>(`[data-register-remove="${id}"]`)!;
const dialog = () => document.querySelector<HTMLElement>('[role="alertdialog"]');
const button = (scope: ParentNode, name: string) =>
  Array.from(scope.querySelectorAll('button')).find((b) => (b.textContent || '').trim() === name)!;
const click = async (el: Element) => {
  await act(async () => { (el as HTMLElement).click(); });
  await flush();
};

beforeEach(() => {
  api.rows = [];
  api.removeFails = false;
  api.remove.mockReset();
  nav.redirect.mockReset();
  window.location.hash = '';
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
});

describe('routes', () => {
  it('/ and /generator redirect to /document-register', () => {
    HomePage();
    GeneratorRedirect();
    expect(nav.redirect.mock.calls).toEqual([['/document-register'], ['/document-register']]);
  });

  it('/document-register stays behind sign-in and /register (sign-up) stays public', () => {
    const re = new RegExp('^' + middlewareConfig.matcher[0] + '$');
    expect(re.test('/document-register')).toBe(true);
    expect(re.test('/register')).toBe(false);
    expect(re.test('/dashboard')).toBe(true);
  });

  it('nav reads Dashboard · Register · O&M Builder and marks Register active', async () => {
    nav.pathname = '/document-register';
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(AppNav)));
    const links = Array.from(host.querySelectorAll('nav a'));
    expect(links.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Dashboard', '/dashboard'],
      ['Register', '/document-register'],
      ['O&M Builder', '/om-builder'],
    ]);
    expect(links[1].className).toContain('bg-white/15');
    expect(links[0].className).not.toContain('bg-white/15');
  });

  it('the Dashboard card and the builder back link land on #generator', () => {
    const dash = readFileSync('src/app/dashboard/page.tsx', 'utf8');
    const om = readFileSync('src/components/OmBuilder.tsx', 'utf8');
    expect(dash).toContain('href="/document-register#generator"');
    expect(om).toContain('href="/document-register#generator"');
    expect(dash).not.toMatch(/href="\/"/);
    expect(om).not.toMatch(/href="\/"/);
  });
});

describe('page layout', () => {
  it('generator panel is mounted but hidden until New number, and the number bar is still scrapeable', async () => {
    await renderPage();
    const panel = host.querySelector<HTMLElement>('#generator')!;
    expect(panel.hidden).toBe(true);
    expect(host.querySelector('.bg-mci-charcoal .font-mono')?.textContent).toBe('Complete all selections above');
    expect(host.querySelector('h1')?.textContent).toBe('Document register');
    await click(button(host, 'New number'));
    expect(panel.hidden).toBe(false);
    await click(button(host, '× Close'));
    expect(panel.hidden).toBe(true);
    expect(host.querySelector('#register')).not.toBeNull();
  });

  it('#generator opens the panel', async () => {
    window.location.hash = '#generator';
    await renderPage();
    expect(host.querySelector<HTMLElement>('#generator')!.hidden).toBe(false);
  });

  it('column order and td indexes are unchanged; phone hides Client/Description/Type with CSS only', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    api.rows = [entry('a', N36), entry('b', 'MCI-PS-9999997-RGOLD-OMM-REV0', { status: 'Superseded' })];
    await renderPage();
    expect(REGISTER_COLUMNS).toEqual(['#', 'Document Number', 'Status', 'Client', 'Description', 'Type', '']);
    const ths = Array.from(host.querySelectorAll('thead th'));
    expect(ths.map((t) => t.textContent)).toEqual([...REGISTER_COLUMNS]);
    const rows = Array.from(host.querySelectorAll('tbody tr'));
    const cells = rows[0].querySelectorAll('td');
    expect(cells.length).toBe(7);
    expect(cells[1].textContent).toBe(N36);
    expect(cells[2].textContent).toBe('Current');
    expect(cells[3].textContent).toBe('Client a');
    expect(cells[4].textContent).toBe('Desc a');
    expect(cells[5].textContent).toBe('PS');
    for (const i of [3, 4, 5]) {
      expect(ths[i].className).toContain('hidden sm:table-cell');
      expect(cells[i].className).toContain('hidden sm:table-cell');
    }
    for (const i of [0, 1, 2, 6]) expect(cells[i].className).not.toContain('hidden');
    // Superseded: muted text, no opacity, only ×.
    expect(rows[1].className).not.toContain('opacity');
    expect(rows[1].querySelectorAll('td')[1].className).toContain('text-[#6B6B6B]');
    // GeneratorOmLaunch still finds the rows by position and adds Blank to the Current row only.
    await act(async () => { vi.advanceTimersByTime(800); });
    const actions0 = cells[6];
    expect(actions0.firstElementChild?.textContent).toBe('Blank');
    expect(rows[1].querySelector('[data-mci-blank]')).toBeNull();
  });
});

describe('× confirm', () => {
  it('names the number, focuses Cancel, and Cancel does not delete; focus returns to the row ×', async () => {
    api.rows = [entry('a', N36), entry('b', 'MCI-PS-9999997-RGB-OMM-REV0')];
    await renderPage();
    expect(removeBtn('a').getAttribute('aria-label')).toBe('Delete ' + N36);
    await click(removeBtn('a'));
    const d = dialog()!;
    expect(d).not.toBeNull();
    expect(d.getAttribute('aria-modal')).toBe('true');
    expect(document.getElementById(d.getAttribute('aria-labelledby')!)?.textContent).toBe('Delete register entry?');
    expect(d.querySelector('[data-testid="register-delete-number"]')?.textContent).toBe(N36);
    expect(d.textContent).toContain("This can't be undone.");
    expect(document.activeElement).toBe(button(d, 'Cancel'));
    await click(button(d, 'Cancel'));
    expect(dialog()).toBeNull();
    expect(api.remove).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(removeBtn('a'));
  });

  it('Esc and a scrim click cancel; Tab is trapped', async () => {
    api.rows = [entry('a', N36)];
    await renderPage();
    await click(removeBtn('a'));
    const d = dialog()!;
    const cancel = button(d, 'Cancel');
    const del = button(d, 'Delete');
    await act(async () => { d.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true })); });
    expect(document.activeElement).toBe(del);
    await act(async () => { d.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true })); });
    expect(document.activeElement).toBe(cancel);
    await act(async () => { d.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    await flush();
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(removeBtn('a'));
    await click(removeBtn('a'));
    const scrim = document.querySelector('[data-testid="register-delete-scrim"]')!;
    await act(async () => { scrim.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); });
    await flush();
    expect(dialog()).toBeNull();
    expect(api.remove).not.toHaveBeenCalled();
  });

  it('Delete removes once with the right id; focus moves to the next row ×', async () => {
    api.rows = [entry('a', 'MCI-PS-9999997-RGA-OMM-REV0'), entry('b', N36), entry('c', 'MCI-PS-9999997-RGC-OMM-REV0')];
    await renderPage();
    await click(removeBtn('b'));
    await click(button(dialog()!, 'Delete'));
    expect(api.remove).toHaveBeenCalledTimes(1);
    expect(api.remove).toHaveBeenCalledWith('b');
    expect(removeBtn('b')).toBeNull();
    expect(document.activeElement).toBe(removeBtn('c'));
    expect(host.querySelector('h1')!.nextElementSibling?.textContent).toBe('2');
  });

  it('deleting the last row moves focus to the previous row ×', async () => {
    api.rows = [entry('a', 'MCI-PS-9999997-RGA-OMM-REV0'), entry('b', N36)];
    await renderPage();
    await click(removeBtn('b'));
    await click(button(dialog()!, 'Delete'));
    expect(api.remove).toHaveBeenCalledWith('b');
    expect(document.activeElement).toBe(removeBtn('a'));
  });

  it('deleting the only row moves focus to the h1', async () => {
    api.rows = [entry('a', N36)];
    await renderPage();
    await click(removeBtn('a'));
    await click(button(dialog()!, 'Delete'));
    expect(api.remove).toHaveBeenCalledTimes(1);
    expect(host.querySelector('tbody')).toBeNull();
    expect(document.activeElement).toBe(host.querySelector('h1'));
  });

  it('a failed delete keeps the row and returns focus to its ×', async () => {
    api.rows = [entry('a', N36), entry('b', 'MCI-PS-9999997-RGB-OMM-REV0')];
    api.removeFails = true;
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {});
    await renderPage();
    await click(removeBtn('a'));
    await click(button(dialog()!, 'Delete'));
    expect(alert).toHaveBeenCalledWith('Failed to remove');
    expect(removeBtn('a')).not.toBeNull();
    expect(document.activeElement).toBe(removeBtn('a'));
    alert.mockRestore();
  });
});
