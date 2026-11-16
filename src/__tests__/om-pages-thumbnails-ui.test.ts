// @vitest-environment jsdom
// The Pages tab's thumbnail list: the current page, and when the (mocked) layout runs.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { PageLayout } from '@/lib/om-page-layout';

const layoutPrintPages = vi.hoisted(() => vi.fn());
vi.mock('@/lib/om-page-layout', () => ({ layoutPrintPages }));

import OmPagesThumbnails, { PAGES_RELAYOUT_MS } from '@/components/OmPagesThumbnails';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function fakeLayout(): PageLayout & { dispose: ReturnType<typeof vi.fn> } {
  return {
    model: {
      pageCount: 3,
      settled: true,
      pages: [
        { page: 1, landscape: false, kind: 'cover', sec: null, heading: '' },
        { page: 2, landscape: false, kind: 'body', sec: '1', heading: '1 General' },
        { page: 3, landscape: true, kind: 'body', sec: '2', heading: '2 Operation' },
      ],
      secPages: { '1': 2, '2': 3 },
    },
    css: '',
    footRule: '',
    pageContent: (_k: number, into: Document) => into.createDocumentFragment(),
    dispose: vi.fn<() => void>(),
  };
}

let root: Root | null = null;
let host: HTMLDivElement;
type P = Partial<Parameters<typeof OmPagesThumbnails>[0]>;
const base = { getHtml: () => '<p>book</p>', filename: 'MCI-TRT-9999997-OMM-REV0', onJump: () => {} };

function render(props: P) {
  if (!root) {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  }
  act(() => root!.render(createElement(OmPagesThumbnails, { active: true, revision: 1, ...base, ...props })));
}
const tick = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

beforeEach(() => {
  vi.useFakeTimers();
  layoutPrintPages.mockReset();
  layoutPrintPages.mockImplementation(async () => fakeLayout());
  Element.prototype.scrollIntoView = function () {} as Element['scrollIntoView'];
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
});

describe('current page', () => {
  it('marks the page of the section in view: blue semibold number, aria-current="page"', async () => {
    render({ currentSec: '2' });
    await tick(0);
    const btn = host.querySelector('button[data-page="3"]')!;
    expect(btn.getAttribute('aria-current')).toBe('page');
    const num = btn.parentElement!.querySelector('span[aria-hidden="true"]:last-child') as HTMLElement;
    expect(num.textContent).toBe('3');
    expect(num.getAttribute('aria-current')).toBe('page');
    expect(num.className).toContain('font-semibold');
    expect(num.style.color).toBe('rgb(21, 101, 163)'); // #1565A3
    const other = host.querySelector('button[data-page="2"]')!.parentElement!.querySelector('span:last-child') as HTMLElement;
    expect(other.getAttribute('aria-current')).toBeNull();
    expect(other.className).not.toContain('font-semibold');
    expect(other.style.color).toBe('');
  });
});

describe('when the layout runs', () => {
  it('does not lay out while the tab is hidden; does at once when it shows', async () => {
    render({ active: false });
    await tick(PAGES_RELAYOUT_MS * 3);
    expect(layoutPrintPages).not.toHaveBeenCalled();
    render({ active: true });
    await tick(0);
    expect(layoutPrintPages).toHaveBeenCalledTimes(1);
    expect(host.querySelectorAll('button[data-page]').length).toBe(3);
  });

  it('lays out again after edits, debounced: a burst of edits is one layout', async () => {
    render({ revision: 1 });
    await tick(0);
    expect(layoutPrintPages).toHaveBeenCalledTimes(1);
    const first = (await layoutPrintPages.mock.results[0].value) as ReturnType<typeof fakeLayout>;
    render({ revision: 2 });
    await tick(PAGES_RELAYOUT_MS - 100);
    render({ revision: 3 });
    await tick(PAGES_RELAYOUT_MS - 100);
    render({ revision: 4 });
    await tick(PAGES_RELAYOUT_MS - 1);
    expect(layoutPrintPages).toHaveBeenCalledTimes(1);
    await tick(1);
    expect(layoutPrintPages).toHaveBeenCalledTimes(2);
    expect(first.dispose).toHaveBeenCalledTimes(1); // the old layout's frame goes when the new one lands
    render({ revision: 4 });
    await tick(PAGES_RELAYOUT_MS * 2);
    expect(layoutPrintPages).toHaveBeenCalledTimes(2); // same revision: nothing to do
  });

  it('switching tabs cancels a pending layout, and drops one already running', async () => {
    render({ revision: 1 });
    await tick(0);
    render({ revision: 2 });
    await tick(PAGES_RELAYOUT_MS / 2);
    render({ revision: 2, active: false });
    await tick(PAGES_RELAYOUT_MS * 2);
    expect(layoutPrintPages).toHaveBeenCalledTimes(1);

    // Running when the tab is left: it is told to stop, and a late result is disposed, not shown.
    let resolve!: (l: PageLayout) => void;
    let cancelled: (() => boolean) | undefined;
    layoutPrintPages.mockImplementationOnce((_html: string, opts: { isCancelled: () => boolean }) => {
      cancelled = opts.isCancelled;
      return new Promise<PageLayout>((r) => (resolve = r));
    });
    render({ revision: 2, active: true });
    await tick(PAGES_RELAYOUT_MS);
    expect(layoutPrintPages).toHaveBeenCalledTimes(2);
    expect(cancelled!()).toBe(false);
    render({ revision: 2, active: false });
    expect(cancelled!()).toBe(true);
    const late = fakeLayout();
    await act(async () => resolve(late));
    expect(late.dispose).toHaveBeenCalledTimes(1);
  });

  it('unmounting disposes the layout and clears a pending one', async () => {
    render({ revision: 1 });
    await tick(0);
    const shown = (await layoutPrintPages.mock.results[0].value) as ReturnType<typeof fakeLayout>;
    render({ revision: 2 });
    act(() => root!.unmount());
    root = null;
    expect(shown.dispose).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    await tick(PAGES_RELAYOUT_MS * 2);
    expect(layoutPrintPages).toHaveBeenCalledTimes(1);
  });
});
