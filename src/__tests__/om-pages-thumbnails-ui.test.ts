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
    dispose: vi.fn(),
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
