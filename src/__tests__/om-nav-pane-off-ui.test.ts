// @vitest-environment jsdom
// The pane switched off in code (OM_NAV_PANE_ENABLED = false): the bar's search is back and no pane shows.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

vi.mock('@/lib/om-nav-pane', async (orig) => ({ ...(await orig<typeof import('@/lib/om-nav-pane')>()), OM_NAV_PANE_ENABLED: false }));

import { OmDocToolsBar } from '@/components/OmDocToolsBar';
import { NAV_SEARCH_ID } from '@/components/OmNavPane';
import { useNavPaneFlag } from '@/lib/om-nav-pane-state';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
});

describe('flag off (one-line change in om-nav-pane.ts)', () => {
  it('leaves the bottom bar search as it was and shows no pane toggle', async () => {
    let flag: boolean | null = null;
    const Probe = () => {
      flag = useNavPaneFlag();
      return null;
    };
    const host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root!.render(createElement('div', null, createElement(Probe), createElement(OmDocToolsBar, { entries: [], onJump: () => {}, onExpandAll: () => {} })));
    });
    await act(async () => {
      vi.advanceTimersByTime(60);
    });
    expect(flag).toBe(false);
    expect(document.getElementById('om-document-search')).not.toBeNull();
    expect(document.querySelector('[aria-label="Navigation pane"]')).toBeNull();
    expect(document.getElementById(NAV_SEARCH_ID)).toBeNull();
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, bubbles: true, cancelable: true }));
    });
    await act(async () => {
      vi.advanceTimersByTime(60);
    });
    expect(document.activeElement?.id).toBe('om-document-search');
    expect(Array.from(document.querySelectorAll('button')).some((b) => b.textContent?.includes('Spell Check'))).toBe(true);
  });
});
