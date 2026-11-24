// @vitest-environment jsdom
// A crashed page shows a way out instead of a blank screen (audit P1-6), and reports the crash once.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';


import OmBuilderError from '@/app/om-builder/error';
import AppError from '@/app/error';
import GlobalError from '@/app/global-error';
import { ERROR_SCREEN_KEPT, ERROR_SCREEN_PLAIN, ERROR_SCREEN_TITLE, exportedMessage, onBuilderPath } from '@/components/ErrorScreen';
import { resetClientErrorCount } from '@/lib/client-error';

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
const crash = () => Object.assign(new Error('render blew up'), { digest: '2453618793' });

describe('the builder crash screen', () => {
  it('with a local copy of the book: says the work is kept, offers Reload and Export working copy, reports once', async () => {
    localStorage.setItem('mci_om_context', JSON.stringify({ documentNumber: DOC, projectType: 'PS' }));
    localStorage.setItem('mci_om_draft_' + DOC, JSON.stringify({ fields: { s1: 'some text' } }));
    const host = await show(createElement(OmBuilderError, { error: crash(), reset: () => {} }));
    expect(host.querySelector('[role=alert]')!.textContent).toContain(ERROR_SCREEN_TITLE);
    expect(host.textContent).toContain(ERROR_SCREEN_KEPT);
    expect(buttons(host)).toEqual(['Reload', 'Export working copy (.json)', 'Dashboard']);
    expect(host.textContent).toContain('Error reference: 2453618793');
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({ where: 'om-builder', name: 'Error', digest: '2453618793' });
    expect(JSON.stringify(reports[0])).not.toContain('render blew up');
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

describe('the crash screen shell (design review)', () => {
  it('a static logo strip only: no nav links, AutoSave or account menu', async () => {
    const host = await show(createElement(AppError, { error: new Error('x'), reset: () => {} }));
    const brand = host.querySelector('[data-testid="error-screen-brand"]')!;
    expect(brand.querySelector('img[alt="MCI"]')).not.toBeNull();
    expect(brand.querySelectorAll('a, button, input, nav')).toHaveLength(0);
  });

  it('focus lands on the heading; every control has the 2 px #1565A3 focus ring at 2 px offset', async () => {
    const host = await show(createElement(AppError, { error: new Error('x'), reset: () => {} }));
    const h1 = host.querySelector('h1')!;
    expect(document.activeElement).toBe(h1);
    expect(h1.getAttribute('tabindex')).toBe('-1');
    for (const c of host.querySelectorAll('main button, main a')) {
      expect(c.className).toMatch(/focus-visible:outline-2\b/);
      expect(c.className).toMatch(/focus-visible:outline-\[#1565A3\]/);
      expect(c.className).toMatch(/focus-visible:outline-offset-2\b/);
    }
  });

  it('the export line says the file went to Downloads', () => {
    expect(exportedMessage('Working copy exported. It matches the open book (27 sections).')).toBe(
      'Working copy exported to your Downloads folder. It matches the open book (27 sections).'
    );
    expect(exportedMessage('Export refused. The open book has no section text.')).toBe('Export refused. The open book has no section text.');
  });
});

describe('global-error: Export and "kept" only on the builder', () => {
  const withCopy = () => {
    localStorage.setItem('mci_om_context', JSON.stringify({ documentNumber: DOC, projectType: 'PS' }));
    localStorage.setItem('mci_om_draft_' + DOC, JSON.stringify({ fields: { s1: 'some text' } }));
  };
  // global-error renders its own <html>/<body>; its screen is what matters here.
  const screenOf = (el: ReturnType<typeof GlobalError>) =>
    ((el.props as { children: { props: { children: ReturnType<typeof createElement> } } }).children.props.children);

  it('the rule', () => {
    expect(onBuilderPath('/om-builder')).toBe(true);
    expect(onBuilderPath('/om-builder/x')).toBe(true);
    expect(onBuilderPath('/dashboard')).toBe(false);
    expect(onBuilderPath('/om-builder-old')).toBe(false);
  });

  it('on /dashboard with a builder copy in this browser: no Export, no "kept" line', async () => {
    withCopy();
    window.history.replaceState(null, '', '/dashboard');
    const host = await show(screenOf(GlobalError({ error: new Error('x'), reset: () => {} })));
    expect(buttons(host)).toEqual(['Reload', 'Dashboard']);
    expect(host.textContent).not.toContain(ERROR_SCREEN_KEPT);
  });

  it('on /om-builder with a copy: Export and the "kept" line', async () => {
    withCopy();
    window.history.replaceState(null, '', '/om-builder?doc=' + DOC);
    const host = await show(screenOf(GlobalError({ error: new Error('x'), reset: () => {} })));
    expect(buttons(host)).toEqual(['Reload', 'Export working copy (.json)', 'Dashboard']);
    expect(host.textContent).toContain(ERROR_SCREEN_KEPT);
    window.history.replaceState(null, '', '/');
  });
});
