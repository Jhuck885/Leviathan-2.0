// @vitest-environment jsdom
// The real O&M Builder, mounted (PS 9999997): a template major's Delete takes the sections added under it off the page
// with it, the save sends them (kept whole, with the major), and after the book is opened again from that
// save, the major's Restore brings every one of them back on the page with its text.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { requestSave } from '@/lib/om-open-book-save';
import type { CustomSection } from '@/components/OmSectionInsert';
import { deletedMajorsBook } from './fixtures/print-drop-cases';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/om-builder',
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

import { OmBuilder } from '@/components/OmBuilder';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// PS 9999997 (Go-By template) with two sections added under 4.0.
const MAJOR = 4;
const BAR = 's4';
let DOC = '';
let draft: Record<string, unknown> = {};
let added: CustomSection[] = [];

let posts: Record<string, unknown>[] = [];
let getDraft: unknown = null;
const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  const method = (init?.method || 'GET').toUpperCase();
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  if (method === 'POST' && url === '/api/drafts') {
    posts.push(JSON.parse(String(init?.body || '{}')));
    return json(200, { ok: true, source: 'db' });
  }
  if (method === 'GET' && url.startsWith('/api/drafts/')) return json(200, { draft: getDraft });
  return json(404, {});
});

let root: Root | null = null;
const flush = async (ms = 0) => act(async () => new Promise((r) => setTimeout(r, ms)));
const until = async (cond: () => boolean, what: string, ms = 8000) => {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error('timed out waiting for ' + what);
    await flush(20);
  }
};
const open = async () => {
  window.history.replaceState({}, '', '/om-builder?doc=' + DOC);
  const host = document.createElement('div');
  document.body.appendChild(host);
  await act(async () => {
    root = createRoot(host);
    root.render(createElement(OmBuilder));
  });
  await until(() => !!host.querySelector('[data-om-major-bar]'), 'the canvas');
  await flush(50);
  return host;
};
const shownAdded = (host: HTMLElement) => added.filter((c) => host.querySelector(`[data-om-section="${c.id}"]`)).map((c) => c.id);
const click = async (el: Element) => act(async () => void el.dispatchEvent(new MouseEvent('click', { bubbles: true })));

beforeEach(async () => {
  const book = (await deletedMajorsBook('ps-go-by', { majors: [MAJOR], deleted: [] })) as unknown as Record<string, unknown> & { ctx: { documentNumber: string }; customSections: Record<number, CustomSection[]> };
  DOC = book.ctx.documentNumber;
  draft = { ctx: book.ctx, fields: book.fields, customSections: book.customSections, sectionOverrides: book.sectionOverrides, mediaMap: book.mediaMap, cover: book.cover, revisionRows: book.revisionRows };
  added = (book.customSections[MAJOR] || []).filter((c) => !c.box);
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem('mci_carta_autosave', '0');
  posts = [];
  getDraft = { ...draft, updatedAt: '2026-11-24T12:00:00.000Z' };
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  window.history.replaceState({}, '', '/');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('real OmBuilder: a major Delete, save, reopen, Restore', () => {
  it('the 2 sections added under 4.0 leave with it, are saved with it, and come back with its Restore after a reopen', async () => {
    let host = await open();
    expect(added.map((c) => c.title)).toEqual(['Two M4 A', 'Two M4 B']);
    expect(shownAdded(host)).toEqual(added.map((c) => c.id));
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const bar = host.querySelector<HTMLElement>(`[data-om-major-bar][data-om-bar-for="${BAR}"]`)!;
    await click([...bar.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') || '').startsWith('More actions'))!);
    await click([...document.querySelectorAll('[role="menuitem"]')].find((b) => b.textContent === 'Delete section\u2026')!);
    expect(shownAdded(host)).toEqual([]);

    await act(async () => void (await requestSave()));
    const saved = posts.at(-1)!;
    const so = saved.sectionOverrides as { hiddenCustoms?: { with: string; section: CustomSection }[] };
    expect(so.hiddenCustoms?.map((h) => [h.with, h.section.id, h.section.content])).toEqual(added.map((c) => [BAR, c.id, c.content]));
    expect(((saved.customSections as Record<number, CustomSection[]>)[MAJOR] || []).filter((c) => !c.box)).toEqual([]);

    // Opened again from what was saved: still off the page, and listed with its added sections.
    act(() => root?.unmount());
    document.body.innerHTML = '';
    getDraft = { ...saved, updatedAt: '2026-11-24T12:05:00.000Z' };
    host = await open();
    expect(shownAdded(host)).toEqual([]);
    const list = host.querySelector('[data-testid="om-restore-removed"]')!;
    await click(list.querySelector('button')!);
    const row = list.querySelector(`[data-om-removed="${BAR}"]`)!;
    expect(row.textContent).toBe('Section 4.0 — Maintenance(with 2 added sections)Restore');
    expect(row.querySelector('button')!.getAttribute('aria-label')).toBe('Restore Section 4.0 — Maintenance');
    await click(row.querySelector('button')!);
    await flush(50);
    expect(shownAdded(host)).toEqual(added.map((c) => c.id));
    for (const c of added) expect(host.querySelector(`[data-om-section="${c.id}"]`)!.textContent).toContain(String(c.title));
  }, 60_000);
});
