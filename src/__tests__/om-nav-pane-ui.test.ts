// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { OmDocToolsBar, openOmDocTool } from '@/components/OmDocToolsBar';
import { OmNavPane, OmNavPaneToggle, NAV_SEARCH_ID } from '@/components/OmNavPane';
import { XrefContext, type XrefContextValue } from '@/components/om-xref-context';
import { getOmTemplate } from '@/lib/om-template';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { listXrefTargets } from '@/lib/om-xref';
import { resetNavPaneStateForTests } from '@/lib/om-nav-pane-state';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const tpl = getOmTemplate('TRT', { wetTemplateId: 'plh-goby', documentNumber: 'MCI-TRT-9999997-OMM-REV0' });
const subs = tpl.fixed.filter(([, level]) => level === 2);
const fields: Record<string, string> = {
  [subs[0][0]]: 'The zebrafish bed is backwashed daily.',
  [subs[3][0]]: 'Replace Zebrafish every five years.',
};
const targets = listXrefTargets({ fixed: tpl.fixed, customSections: {}, overrides: emptySectionOverrides(), parentHeadings: tpl.parentHeadings });

let root: Root | null = null;
let host: HTMLDivElement;
const jump = vi.fn();
const setOpenMajors = vi.fn();
const setOpenSubs = vi.fn();

function render(paneToo: boolean, bookFields: Record<string, string> = fields) {
  host = document.createElement('div');
  document.body.appendChild(host);
  const canvas = document.createElement('div');
  canvas.id = 'om-canvas-root';
  document.body.appendChild(canvas);
  const xref: XrefContextValue = { targets, resolve: () => ({ state: 'ok', label: '' }) as never, jump };
  const bar = createElement(OmDocToolsBar, { entries: [], onJump: () => {}, onExpandAll: () => {} });
  const pane = paneToo
    ? createElement(OmNavPane, {
        fixed: tpl.fixed,
        fields: bookFields,
        customSections: {},
        sectionOverrides: emptySectionOverrides(),
        sectionGroups: tpl.sectionGroups,
        setOpenMajors,
        setOpenSubs,
      })
    : null;
  // Since #93 the toggle lives in the document strip, left of File (OmBuilderToolsSlot); stand it in here.
  const toggle = paneToo ? createElement(OmNavPaneToggle) : null;
  root = createRoot(host);
  act(() => {
    root!.render(createElement(XrefContext.Provider, { value: xref }, pane, toggle, bar));
  });
}

const flush = async (ms = 60) => {
  await act(async () => {
    vi.advanceTimersByTime(ms);
  });
};

const ctrlF = () =>
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, bubbles: true, cancelable: true }));
  });

const type = (el: HTMLInputElement, value: string) =>
  act(() => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    set.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });

const key = (el: Element, k: string, extra: KeyboardEventInit = {}) =>
  act(() => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...extra }));
  });

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  resetNavPaneStateForTests();
  jump.mockReset();
  Element.prototype.scrollIntoView = function () {} as Element['scrollIntoView'];
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 });
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  document.documentElement.style.removeProperty('--om-nav-pad');
  vi.useRealTimers();
});

describe('flag on (the default)', () => {

  it('moves search out of the strip: no magnifier, the toggle opens the pane', async () => {
    render(true);
    await flush();
    expect(document.getElementById('om-document-search')).toBeNull();
    expect(document.querySelector('[aria-label="Search document"]')).toBeNull();
    const toggle = document.querySelector('[aria-label="Navigation pane"]') as HTMLButtonElement;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    act(() => toggle.click());
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(document.querySelector('nav[aria-label="Document navigation"]')).not.toBeNull();
    expect(document.documentElement.style.getPropertyValue('--om-nav-pad')).toBe('280px');
    expect(document.documentElement.style.getPropertyValue('--om-nav-ml')).toBe('calc(280px + max(0px, (100% - 280px - 960px) / 2))');
    act(() => (document.querySelector('[aria-label="Close navigation pane"]') as HTMLButtonElement).click());
    expect(document.querySelector('nav[aria-label="Document navigation"]')).toBeNull();
    expect(document.documentElement.style.getPropertyValue('--om-nav-pad')).toBe('');
  });

  it('Ctrl+F and openOmDocTool("search") open the pane and focus its search', async () => {
    render(true);
    await flush();
    ctrlF();
    await flush();
    expect(document.activeElement?.id).toBe(NAV_SEARCH_ID);
    act(() => (document.querySelector('[aria-label="Close navigation pane"]') as HTMLButtonElement).click());
    await flush();
    act(() => openOmDocTool('search'));
    await flush();
    expect(document.activeElement?.id).toBe(NAV_SEARCH_ID);
  });

  it('shows the heading tree, collapses, and jumps on click and Enter', async () => {
    render(true);
    await flush();
    ctrlF();
    await flush();
    const tree = document.querySelector('[role="tree"]')!;
    const items = () => Array.from(tree.querySelectorAll('[role="treeitem"]'));
    expect(items().length).toBe(targets.length);
    expect(items()[0].textContent).toMatch(/^.?1\.0 /);
    const firstParent = items().find((el) => el.getAttribute('aria-expanded') === 'true')!;
    act(() => (firstParent.querySelector('span[aria-hidden]') as HTMLElement).click());
    expect(items().length).toBeLessThan(targets.length);
    expect(jump).not.toHaveBeenCalled();
    const sub = items().find((el) => el.getAttribute('aria-level') === '2')!;
    act(() => (sub as HTMLElement).click());
    expect(jump).toHaveBeenCalledWith(sub.getAttribute('data-nav-id'), { outline: false });
    expect(sub.getAttribute('aria-current')).toBe('location');
    act(() => (sub as HTMLElement).focus());
    key(sub, 'ArrowDown');
    await act(async () => {
      vi.advanceTimersByTime(20);
    });
    key(tree, 'Enter');
    expect(jump).toHaveBeenCalledTimes(2);
    // A top-level row (1.0, 2.0, ...) asks for its section's dark bar to land under the strip.
    act(() => (items()[0] as HTMLElement).click());
    expect(jump).toHaveBeenLastCalledWith(items()[0].getAttribute('data-nav-id'), { outline: false, bar: true });
    act(() => (document.querySelector('button.text-\\[12px\\]') as HTMLButtonElement).click());
    expect(document.body.textContent).toContain('Expand all');
  });

  it('typing switches to Results with "Result n of N", steps with Enter and the arrows, Esc clears then returns to the canvas', async () => {
    render(true);
    await flush();
    ctrlF();
    await flush();
    const input = document.getElementById(NAV_SEARCH_ID) as HTMLInputElement;
    type(input, 'zebrafish');
    await flush();
    const selected = document.querySelector('[role="tab"][aria-selected="true"]')!;
    expect(selected.textContent).toBe('Results');
    expect(document.body.textContent).toContain('Result 1 of 2');
    const strong = Array.from(document.querySelectorAll('#om-nav-panel-results strong')).map((s) => s.textContent);
    expect(strong).toEqual(['zebrafish', 'Zebrafish']);
    key(input, 'Enter');
    await flush(200);
    expect(document.body.textContent).toContain('Result 2 of 2');
    expect(setOpenMajors).toHaveBeenCalled();
    act(() => (document.querySelector('[aria-label="Next result"]') as HTMLButtonElement).click());
    expect(document.body.textContent).toContain('Result 1 of 2');
    act(() => (document.querySelector('[aria-label="Previous result"]') as HTMLButtonElement).click());
    expect(document.body.textContent).toContain('Result 2 of 2');
    type(input, 'zzqx');
    expect(document.body.textContent).toContain('No results');
    key(input, 'Escape');
    expect(input.value).toBe('');
    expect(document.querySelector('[role="tab"][aria-selected="true"]')!.textContent).toBe('Headings');
    key(input, 'Escape');
    expect(document.activeElement?.id).toBe('om-canvas-root');
    act(() => (document.activeElement as HTMLElement).blur());
    expect(document.getElementById('om-canvas-root')!.hasAttribute('tabindex')).toBe(false);
  });

  it('F3 steps one result: the search box steps itself, and the page-wide F3 leaves a key it has handled', async () => {
    render(true, { ...fields, [subs[5][0]]: 'A zebrafish third.' });
    await flush();
    ctrlF();
    await flush();
    const input = document.getElementById(NAV_SEARCH_ID) as HTMLInputElement;
    type(input, 'zebrafish');
    await flush();
    expect(document.body.textContent).toContain('Result 1 of 3');
    key(input, 'F3');
    await flush(200);
    expect(document.body.textContent).toContain('Result 2 of 3');
    key(input, 'F3', { shiftKey: true });
    await flush(200);
    expect(document.body.textContent).toContain('Result 1 of 3');
    // A key already handled on the way up (as the box's own F3 is in the browser) is not stepped again.
    const canvas = document.getElementById('om-canvas-root')!;
    const handled = (e: Event) => e.preventDefault();
    canvas.addEventListener('keydown', handled);
    key(canvas, 'F3');
    await flush(200);
    expect(document.body.textContent).toContain('Result 1 of 3');
    canvas.removeEventListener('keydown', handled);
    key(canvas, 'F3');
    await flush(200);
    expect(document.body.textContent).toContain('Result 2 of 3');
  });

  it("the strip's Esc and panel close leave the pane's search highlight alone", async () => {
    render(true);
    await flush();
    ctrlF();
    await flush();
    const input = document.getElementById(NAV_SEARCH_ID) as HTMLInputElement;
    type(input, 'zebrafish');
    await flush(200);
    const mark = document.createElement('div');
    mark.className = 'om-search-hit';
    document.getElementById('om-canvas-root')!.appendChild(mark);
    act(() => (document.activeElement as HTMLElement | null)?.blur());
    key(document.body, 'Escape');
    await flush();
    expect(mark.classList.contains('om-search-hit')).toBe(true);
    act(() => openOmDocTool('spell'));
    await flush();
    act(() => (document.querySelector('[aria-label="Close spell check"]') as HTMLButtonElement).click());
    await flush();
    expect(mark.classList.contains('om-search-hit')).toBe(true);
    expect(input.value).toBe('zebrafish');
  });

  it('the toggle is a ghost button when closed (like File) and bordered action-soft when open', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
    render(true);
    await flush();
    const toggle = document.querySelector('[aria-label="Navigation pane"]') as HTMLButtonElement;
    if (toggle.getAttribute('aria-expanded') === 'true') act(() => toggle.click());
    expect(toggle.className).toContain('border-transparent');
    expect(toggle.className).toContain('bg-transparent');
    expect(toggle.className).not.toContain('border-[#1565A3]');
    expect(toggle.className).not.toContain('border-gray-300');
    act(() => toggle.click());
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(toggle.className).toContain('border-[#1565A3]');
    expect(toggle.className).toContain('bg-[#EEF4FA]');
    expect(toggle.className).not.toContain('border-transparent');
  });

  it('shows Pages as a disabled tab (thumbnails come in PR B)', async () => {
    render(true);
    await flush();
    ctrlF();
    await flush();
    const pages = Array.from(document.querySelectorAll('[role="tab"]')).find((b) => b.textContent === 'Pages')!;
    expect(pages.getAttribute('aria-disabled')).toBe('true');
  });

  it('as an overlay below 1024px, closes after going to a heading and on the scrim', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 900 });
    render(true);
    await flush();
    const toggle = document.querySelector('[aria-label="Navigation pane"]') as HTMLButtonElement;
    act(() => toggle.click());
    await flush();
    expect(document.querySelector('nav')!.getAttribute('data-mode')).toBe('overlay');
    expect(document.documentElement.style.getPropertyValue('--om-nav-pad')).toBe('');
    act(() => (document.querySelector('[role="treeitem"]') as HTMLElement).click());
    expect(jump).toHaveBeenCalled();
    expect(document.querySelector('nav[aria-label="Document navigation"]')).toBeNull();
    act(() => toggle.click());
    act(() => (document.querySelector('[data-testid="om-nav-scrim"]') as HTMLElement).click());
    expect(document.querySelector('nav[aria-label="Document navigation"]')).toBeNull();
    expect(localStorage.getItem('mci_om_nav_pane_open')).toBeNull();
  });

  it('as a phone drawer is modal', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
    render(true);
    await flush();
    act(() => (document.querySelector('[aria-label="Navigation pane"]') as HTMLButtonElement).click());
    const nav = document.querySelector('nav')!;
    expect(nav.getAttribute('data-mode')).toBe('drawer');
    expect(nav.getAttribute('aria-modal')).toBe('true');
  });

  it('as a phone drawer, Esc puts focus back where it was opened from, or on the toggle when that is gone', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
    render(true);
    await flush();
    const toggle = document.getElementById('om-nav-pane-toggle') as HTMLButtonElement;
    for (const remove of [false, true]) {
      const from = document.createElement('button');
      document.getElementById('om-canvas-root')!.appendChild(from);
      from.focus();
      act(() => toggle.click());
      await flush();
      const nav = document.querySelector('nav')!;
      expect(nav.contains(document.activeElement)).toBe(true);
      key(document.activeElement!, 'Escape');
      // Gone by the time focus goes back (say the canvas re-rendered as the drawer closed).
      if (remove) from.remove();
      await flush();
      expect(document.querySelector('nav[aria-label="Document navigation"]')).toBeNull();
      expect(document.activeElement).toBe(remove ? toggle : from);
      from.remove();
    }
  });

  it('as a phone drawer, Esc puts focus on the toggle when it was opened from the page itself or from something that cannot take focus', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
    render(true);
    await flush();
    const toggle = document.getElementById('om-nav-pane-toggle') as HTMLButtonElement;
    for (const opener of ['body', 'disabled'] as const) {
      const from = document.createElement('button');
      document.getElementById('om-canvas-root')!.appendChild(from);
      if (opener === 'body') (document.activeElement as HTMLElement | null)?.blur();
      else from.focus();
      expect(document.activeElement).toBe(opener === 'body' ? document.body : from);
      act(() => toggle.click());
      await flush();
      expect(document.querySelector('nav')!.contains(document.activeElement)).toBe(true);
      if (opener === 'disabled') from.disabled = true;
      key(document.activeElement!, 'Escape');
      await flush();
      expect(document.querySelector('nav[aria-label="Document navigation"]')).toBeNull();
      expect(document.activeElement).toBe(toggle);
      from.remove();
      toggle.blur();
    }
  });

  it('tidies away the old pane switch once on load, and leaves the open/closed memory alone', async () => {
    localStorage.setItem('mci_om_nav_pane', '1');
    localStorage.setItem('mci_om_nav_pane_open', '0');
    render(true);
    await flush();
    expect(localStorage.getItem('mci_om_nav_pane')).toBeNull();
    expect(localStorage.getItem('mci_om_nav_pane_open')).toBe('0');
  });
});
