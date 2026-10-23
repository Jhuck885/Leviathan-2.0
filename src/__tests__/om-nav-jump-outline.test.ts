// @vitest-environment jsdom
// The amber outline marks search results only: a heading or page click in the navigation pane just
// scrolls there; a cross-reference jump from the editor still outlines its section.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

vi.mock('@/components/OmPagesThumbnails', () => ({
  PAGES_RELAYOUT_MS: 1200,
  default: ({ onJump }: { onJump: (p: unknown) => void }) =>
    createElement(
      'div',
      null,
      createElement('button', { type: 'button', 'data-stub': 'toc', onClick: () => onJump({ page: 2, landscape: false, kind: 'toc', sec: null, heading: '' }) }),
      createElement('button', { type: 'button', 'data-stub': 'sec', onClick: () => onJump({ page: 3, landscape: false, kind: 'body', sec: '1', heading: '1' }) })
    ),
}));

import { OmNavPane, NAV_SEARCH_ID } from '@/components/OmNavPane';
import { XrefContext, type XrefContextValue } from '@/components/om-xref-context';
import { getOmTemplate } from '@/lib/om-template';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { listXrefTargets, xrefCanvasSpot, type XrefModel } from '@/lib/om-xref';
import { jumpToXref } from '@/lib/om-xref-jump';
import { flashCanvasSection } from '@/lib/om-section-text';
import { resetNavPaneStateForTests, setNavPaneOpen } from '@/lib/om-nav-pane-state';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const tpl = getOmTemplate('TRT', { wetTemplateId: 'plh-goby', documentNumber: 'MCI-TRT-9999997-OMM-REV0' });
const subs = tpl.fixed.filter(([, level]) => level === 2);
const fields: Record<string, string> = { [subs[0][0]]: 'The zebrafish bed is backwashed daily.' };
const model: XrefModel = { fixed: tpl.fixed, customSections: {}, overrides: emptySectionOverrides(), parentHeadings: tpl.parentHeadings };
const targets = listXrefTargets(model);

let root: Root | null = null;

/** A canvas with an om-sec-<key> card for every section the pane can go to, and the front matter. */
function canvas() {
  const c = document.createElement('div');
  c.id = 'om-canvas-root';
  const keys = new Set<string>(['toc', 'revision', 'cover']);
  targets.forEach((t) => xrefCanvasSpot(t.id, model)?.keys.forEach((k) => keys.add(k)));
  tpl.fixed.forEach(([k]) => keys.add(k));
  keys.forEach((k) => {
    const d = document.createElement('div');
    d.id = 'om-sec-' + k;
    if (fields[k]) d.textContent = fields[k];
    c.appendChild(d);
  });
  document.body.appendChild(c);
}

const outlined = () => document.querySelectorAll('.om-xref-hit').length;

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  resetNavPaneStateForTests();
  Element.prototype.scrollIntoView = vi.fn() as unknown as Element['scrollIntoView'];
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
  canvas();
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  vi.runOnlyPendingTimers();
  document.body.innerHTML = '';
  vi.useRealTimers();
});

describe('flashCanvasSection / jumpToXref', () => {
  it('outline by default (cross-reference jumps), none with outline: false; both scroll', () => {
    expect(flashCanvasSection(['toc'])).toBe(true);
    expect(document.getElementById('om-sec-toc')!.classList.contains('om-xref-hit')).toBe(true);
    (Element.prototype.scrollIntoView as ReturnType<typeof vi.fn>).mockClear();
    expect(flashCanvasSection(['cover'], 3000, { outline: false })).toBe(true);
    expect(outlined()).toBe(0);
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(1);
    const id = targets[0].id;
    const deps = { openMajor: () => {}, notice: vi.fn(), later: (fn: () => void) => fn() };
    jumpToXref(id, model, { ...deps, outline: false });
    expect(outlined()).toBe(0);
    jumpToXref(id, model, deps);
    expect(outlined()).toBe(1);
    expect(deps.notice).not.toHaveBeenCalled();
  });
});

describe('navigation pane', () => {
  function render() {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const xref: XrefContextValue = {
      targets,
      resolve: () => ({ state: 'ok', label: '' }) as never,
      jump: (id, opts) => jumpToXref(id, model, { openMajor: () => {}, notice: () => {}, later: (fn) => fn(), outline: opts?.outline }),
    };
    root = createRoot(host);
    act(() => {
      root!.render(
        createElement(
          XrefContext.Provider,
          { value: xref },
          createElement(OmNavPane, {
            fixed: tpl.fixed,
            fields,
            customSections: {},
            sectionOverrides: emptySectionOverrides(),
            sectionGroups: tpl.sectionGroups,
            setOpenMajors: vi.fn(),
            setOpenSubs: vi.fn(),
            buildPreviewHTML: () => '<html></html>',
          })
        )
      );
    });
    act(() => setNavPaneOpen(true, true));
  }
  const click = (el: Element | null) => act(() => (el as HTMLElement).click());

  it('heading and page clicks scroll without the outline; a search result gets it', async () => {
    render();
    click(document.querySelector('[role="treeitem"]'));
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    expect(outlined()).toBe(0);

    click(Array.from(document.querySelectorAll('[role="tab"]')).find((b) => b.textContent === 'Pages')!);
    (Element.prototype.scrollIntoView as ReturnType<typeof vi.fn>).mockClear();
    click(document.querySelector('[data-stub="toc"]'));
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    click(document.querySelector('[data-stub="sec"]'));
    expect(outlined()).toBe(0);

    const input = document.getElementById(NAV_SEARCH_ID) as HTMLInputElement;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'zebrafish');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      vi.advanceTimersByTime(200);
    });
    click(document.querySelector('#om-nav-panel-results li button, #om-nav-panel-results [role="option"]'));
    await act(async () => {
      vi.advanceTimersByTime(200);
    });
    expect(document.querySelectorAll('.om-search-hit').length).toBe(1);
    expect(outlined()).toBe(0);
  });
});
