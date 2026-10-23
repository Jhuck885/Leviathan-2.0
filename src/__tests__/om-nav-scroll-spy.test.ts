// @vitest-environment jsdom
// The navigation pane keeps a clicked heading marked until the user scrolls by hand: the wheel, touch,
// the keyboard (outside text fields and the pane itself) or the page scrollbar.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

vi.mock('@/components/OmPagesThumbnails', () => ({ PAGES_RELAYOUT_MS: 1200, default: () => null }));

import { OmNavPane } from '@/components/OmNavPane';
import { XrefContext, type XrefContextValue } from '@/components/om-xref-context';
import { getOmTemplate } from '@/lib/om-template';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { listXrefTargets } from '@/lib/om-xref';
import { ancestorsOf, buildHeadingTree, canvasKeyFor } from '@/lib/om-nav-pane';
import { resetNavPaneStateForTests, setNavPaneOpen } from '@/lib/om-nav-pane-state';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const tpl = getOmTemplate('TRT', { wetTemplateId: 'plh-goby', documentNumber: 'MCI-TRT-9999997-OMM-REV0' });
const targets = listXrefTargets({ fixed: tpl.fixed, customSections: {}, overrides: emptySectionOverrides(), parentHeadings: tpl.parentHeadings });
const tree = buildHeadingTree(targets);
// A heading and the first section under it: when the card's top is the sub's, the spy alone would mark the sub.
const major = tree[0].id;
const sub = targets.find((t) => ancestorsOf(tree, t.id).includes(major))!.id;

let root: Root | null = null;
const realRect = Element.prototype.getBoundingClientRect;

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  resetNavPaneStateForTests();
  Element.prototype.scrollIntoView = vi.fn() as unknown as Element['scrollIntoView'];
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
  Element.prototype.getBoundingClientRect = function (this: Element) {
    const top = this.id === 'om-sec-' + canvasKeyFor(major) ? 0 : this.id === 'om-sec-' + canvasKeyFor(sub) ? 10 : this.id.startsWith('om-sec-') ? 5000 : 0;
    return { top, bottom: top, left: 0, right: 0, width: 0, height: 0, x: 0, y: top, toJSON: () => ({}) } as DOMRect;
  };
  const c = document.createElement('div');
  new Set(targets.map((t) => canvasKeyFor(t.id))).forEach((k) => {
    const d = document.createElement('div');
    d.id = 'om-sec-' + k;
    c.appendChild(d);
  });
  document.body.appendChild(c);
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  vi.runOnlyPendingTimers();
  document.body.innerHTML = '';
  Element.prototype.getBoundingClientRect = realRect;
  vi.useRealTimers();
});

function render() {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const xref: XrefContextValue = { targets, resolve: () => ({ state: 'ok', label: '' }) as never, jump: () => {} };
  root = createRoot(host);
  act(() => {
    root!.render(
      createElement(
        XrefContext.Provider,
        { value: xref },
        createElement(OmNavPane, {
          fixed: tpl.fixed, fields: {}, customSections: {}, sectionOverrides: emptySectionOverrides(), sectionGroups: tpl.sectionGroups,
          setOpenMajors: vi.fn(), setOpenSubs: vi.fn(), buildPreviewHTML: () => '<html></html>',
        })
      )
    );
  });
  act(() => setNavPaneOpen(true, true));
}
const marked = () => document.querySelector('[role="treeitem"][aria-current="location"]')?.getAttribute('data-nav-id');
const row = (id: string) => [...document.querySelectorAll<HTMLElement>('[role="treeitem"]')].find((r) => r.getAttribute('data-nav-id') === id)!;
async function scrolled() {
  await act(async () => {
    window.dispatchEvent(new Event('scroll'));
    vi.advanceTimersByTime(50);
  });
}
async function clickMajor() {
  act(() => row(major).click());
  await act(async () => {
    vi.advanceTimersByTime(1000); // past the pause after a click
  });
  await scrolled();
  expect(marked()).toBe(major);
}

describe('scroll spy pin', () => {
  it('without a click the spy marks the section in view', async () => {
    render();
    await scrolled();
    expect(marked()).toBe(sub);
  });

  it.each(['PageDown', 'PageUp', 'ArrowDown', 'End', ' '])('the %s key on the page lets it go', async (key) => {
    render();
    await clickMajor();
    act(() => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    });
    await scrolled();
    expect(marked()).toBe(sub);
  });

  it('keys in a text field, in the pane, or with a modifier keep it', async () => {
    render();
    await clickMajor();
    const input = document.createElement('textarea');
    document.body.appendChild(input);
    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true }));
      row(major).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', ctrlKey: true, bubbles: true }));
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    });
    await scrolled();
    expect(marked()).toBe(major);
  });

  it('a press on the page scrollbar lets it go; a click in the page does not', async () => {
    render();
    await clickMajor();
    Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, value: 1265 });
    Object.defineProperty(document.documentElement, 'clientHeight', { configurable: true, value: 800 });
    act(() => {
      document.body.dispatchEvent(new MouseEvent('mousedown', { clientX: 600, clientY: 300, bubbles: true }));
    });
    await scrolled();
    expect(marked()).toBe(major);
    act(() => {
      document.documentElement.dispatchEvent(new MouseEvent('mousedown', { clientX: 1272, clientY: 300, bubbles: true }));
    });
    await scrolled();
    expect(marked()).toBe(sub);
  });

  it('the wheel still lets it go', async () => {
    render();
    await clickMajor();
    act(() => {
      window.dispatchEvent(new Event('wheel'));
    });
    await scrolled();
    expect(marked()).toBe(sub);
  });
});
