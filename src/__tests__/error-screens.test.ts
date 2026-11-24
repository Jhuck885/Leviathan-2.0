// @vitest-environment jsdom
// A crashed page shows a way out instead of a blank screen (audit P1-6), and reports the crash once.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';

let sessionEmail: string | null = null;
vi.mock('next-auth', () => ({
  getServerSession: async () => (sessionEmail ? { user: { email: sessionEmail } } : null),
}));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@/components/AppNav', () => ({ AppNav: () => createElement('header', null, 'nav') }));
let listed: unknown[] | null = null;
vi.mock('@/lib/client-error-store', () => ({
  listClientErrors: async () => listed,
  storeClientError: async () => false,
}));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

import OmBuilderError from '@/app/om-builder/error';
import AppError from '@/app/error';
import ErrorsPage from '@/app/errors/page';
import { ERROR_SCREEN_KEPT, ERROR_SCREEN_PLAIN, ERROR_SCREEN_TITLE } from '@/components/ErrorScreen';
import { ERRORS_NONE, ERRORS_NOT_SET_UP, resetClientErrorCount } from '@/lib/client-error';
import { OWNER_EMAIL } from '@/lib/owner';
import { onRequestError } from '@/instrumentation';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
let reports: Record<string, unknown>[] = [];
const DOC = 'MCI-PS-9999997-E2E-OMM-REV0';

beforeEach(() => {
  reports = [];
  resetClientErrorCount();
  localStorage.clear();
  vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
    reports.push(JSON.parse(init.body));
    return new Response('{}');
  });
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function show(el: ReturnType<typeof createElement>) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  await act(async () => {
    root = createRoot(host);
    root.render(el);
  });
  return host;
}
const buttons = (host: HTMLElement) => [...host.querySelectorAll('button, a')].map((b) => b.textContent);
const crash = () => Object.assign(new Error('render blew up'), { digest: 'ref123' });

describe('the builder crash screen', () => {
  it('with a local copy of the book: says the work is kept, offers Reload and Export working copy, reports once', async () => {
    localStorage.setItem('mci_om_context', JSON.stringify({ documentNumber: DOC, projectType: 'PS' }));
    localStorage.setItem('mci_om_draft_' + DOC, JSON.stringify({ fields: { s1: 'some text' } }));
    const host = await show(createElement(OmBuilderError, { error: crash(), reset: () => {} }));
    expect(host.querySelector('[role=alert]')!.textContent).toContain(ERROR_SCREEN_TITLE);
    expect(host.textContent).toContain(ERROR_SCREEN_KEPT);
    expect(buttons(host)).toEqual(['Reload', 'Export working copy (.json)', 'Dashboard']);
    expect(host.textContent).toContain('Error reference: ref123');
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({ where: 'om-builder', message: 'render blew up', digest: 'ref123' });
  });

  it('with no copy that has text: no Export, and it does not claim the work is kept', async () => {
    const host = await show(createElement(OmBuilderError, { error: crash(), reset: () => {} }));
    expect(buttons(host)).toEqual(['Reload', 'Dashboard']);
    expect(host.textContent).toContain(ERROR_SCREEN_PLAIN);
    expect(host.textContent).not.toContain(ERROR_SCREEN_KEPT);
  });
});

describe('any other page', () => {
  it('Reload and Dashboard, no Export; reported as a page crash', async () => {
    localStorage.setItem('mci_om_context', JSON.stringify({ documentNumber: DOC }));
    localStorage.setItem('mci_om_draft_' + DOC, JSON.stringify({ fields: { s1: 'some text' } }));
    const host = await show(createElement(AppError, { error: new Error('x'), reset: () => {} }));
    expect(buttons(host)).toEqual(['Reload', 'Dashboard']);
    expect(reports[0]).toMatchObject({ where: 'page' });
  });
});

describe('/errors (owner only, read-only)', () => {
  it('anyone else gets not found', async () => {
    sessionEmail = 'someone@motorcontrols.com';
    await expect(ErrorsPage()).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('the owner: says when history is not set up, when it is empty, and lists the newest rows', async () => {
    sessionEmail = OWNER_EMAIL;
    listed = null;
    expect(renderToStaticMarkup(await ErrorsPage())).toContain(ERRORS_NOT_SET_UP);
    listed = [];
    expect(renderToStaticMarkup(await ErrorsPage())).toContain(ERRORS_NONE);
    listed = [
      { id: '1', where: 'om-builder', message: 'render blew up', stack: 'at X', digest: '', path: '/om-builder?doc=A', userAgent: 'UA', email: 'a@motorcontrols.com', createdAt: new Date('2026-11-24T13:00:00Z') },
    ];
    const html = renderToStaticMarkup(await ErrorsPage());
    expect(html).toContain('render blew up');
    expect(html).toContain('Nov 24, 2026, 7:00 AM CT');
  });
});

describe('server errors (instrumentation onRequestError)', () => {
  it('one JSON line with the route, no query string', async () => {
    const lines: string[] = [];
    vi.spyOn(console, 'error').mockImplementation((s: unknown) => void lines.push(String(s)));
    await onRequestError(new Error('route failed'), { path: '/api/drafts?token=x', method: 'POST' }, { routePath: '/api/drafts', routeType: 'route' });
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0])).toMatchObject({ event: 'client_error', side: 'server', where: 'server-route', route: '/api/drafts', method: 'POST', path: '/api/drafts', message: 'route failed' });
  });
});
