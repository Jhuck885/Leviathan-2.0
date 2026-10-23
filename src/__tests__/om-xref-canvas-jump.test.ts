// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RichTextArea } from '@/components/RichTextArea';
import { XrefContext, type XrefContextValue } from '@/components/om-xref-context';
import { getOmTemplate } from '@/lib/om-template';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { resolveXref, xrefCanvasSpot, xrefFullPage, type XrefModel } from '@/lib/om-xref';
import { isMacPlatform, jumpToXref, openCanvasMajor, xrefJumpHint } from '@/lib/om-xref-jump';
import { readFileSync } from 'node:fs';
import { flashCanvasSection } from '@/lib/om-section-text';
import type { CustomSection } from '@/components/OmSectionInsert';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const tpl = getOmTemplate('TRT', { wetTemplateId: 'plh-goby', documentNumber: 'MCI-TRT-9999997-OMM-REV0' });
const custom = { id: 'c9999997001', sectionNum: '8.1', title: 'Pumps', level: 2, content: '' } as CustomSection;
// A section that was turned into a full page placed after 5.11: it keeps its id but prints no heading.
const page = { id: 'c9999997002', sectionNum: '0', title: 'Wiring', level: 1, content: '', page: true, insertAfter: '5.11' } as CustomSection;
const model = (hidden: string[] = []): XrefModel => ({
  fixed: tpl.fixed,
  customSections: { 0: [page], 8: [custom] },
  overrides: { ...emptySectionOverrides(), hidden },
  parentHeadings: tpl.parentHeadings,
});
const parentNum = Object.keys(tpl.parentHeadings).find((n) => !tpl.fixed.some(([, , f]) => f === n)) as string;

let scrolled: Element[] = [];
beforeEach(() => {
  scrolled = [];
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  } as Element['scrollIntoView'];
});
afterEach(() => {
  document.body.innerHTML = '';
  vi.useRealTimers();
});

const section = (key: string) => {
  const el = document.createElement('div');
  el.id = 'om-sec-' + key;
  document.body.appendChild(el);
  return el;
};

describe('xrefCanvasSpot', () => {
  it('finds built-in, parent and custom targets and the canvas major that holds them', () => {
    expect(xrefCanvasSpot('s8', model())).toEqual({ keys: ['s8'], major: 8 });
    expect(xrefCanvasSpot('s5_11', model())).toEqual({ keys: ['s5_11'], major: 5 });
    expect(xrefCanvasSpot(custom.id, model())).toEqual({ keys: [custom.id], major: 8 });
    const p = xrefCanvasSpot('parent:' + parentNum, model());
    expect(p?.major).toBe(parseInt(parentNum, 10));
    expect(p?.keys[0]).toBe('s' + parentNum.replace(/\./g, '_'));
    expect(p?.keys.length).toBeGreaterThan(1);
  });

  it('has no spot for an unknown or invalid id', () => {
    expect(xrefCanvasSpot('c0000000000', model())).toBeNull();
    expect(xrefCanvasSpot('bad id!', model())).toBeNull();
  });
});

describe('flashCanvasSection', () => {
  it('scrolls to the first key on the canvas and outlines it briefly', () => {
    vi.useFakeTimers();
    const el = section('s8_fallback');
    expect(flashCanvasSection(['s8', 's8_fallback'])).toBe(true);
    expect(scrolled).toEqual([el]);
    expect(el.classList.contains('om-xref-hit')).toBe(true);
    expect(el.style.scrollMarginTop).toBe('64px');
    vi.advanceTimersByTime(2999);
    expect(el.classList.contains('om-xref-hit')).toBe(true);
    vi.advanceTimersByTime(1);
    expect(el.classList.contains('om-xref-hit')).toBe(false);
    expect(el.style.scrollMarginTop).toBe('');
  });

  it('a repeat jump restarts the outline and restores the original margin afterwards', () => {
    vi.useFakeTimers();
    const el = section('s8');
    el.style.scrollMarginTop = '5px';
    flashCanvasSection(['s8']);
    vi.advanceTimersByTime(2000);
    flashCanvasSection(['s8']);
    expect(el.style.scrollMarginTop).toBe('64px');
    vi.advanceTimersByTime(2999);
    expect(el.classList.contains('om-xref-hit')).toBe(true);
    vi.advanceTimersByTime(1);
    expect(el.classList.contains('om-xref-hit')).toBe(false);
    expect(el.style.scrollMarginTop).toBe('5px');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a jump to another section ends the previous outline and restores its margin at once', () => {
    vi.useFakeTimers();
    const a = section('s8');
    const b = section('s5_11');
    flashCanvasSection(['s8']);
    flashCanvasSection(['s5_11']);
    expect(a.classList.contains('om-xref-hit')).toBe(false);
    expect(a.style.scrollMarginTop).toBe('');
    expect(b.classList.contains('om-xref-hit')).toBe(true);
    vi.advanceTimersByTime(3000);
    expect(b.classList.contains('om-xref-hit')).toBe(false);
    expect(b.style.scrollMarginTop).toBe('');
  });

  it('never clears a search highlight on the same section', () => {
    vi.useFakeTimers();
    const el = section('s8');
    el.classList.add('om-search-hit');
    flashCanvasSection(['s8']);
    flashCanvasSection(['s8']);
    vi.advanceTimersByTime(3000);
    expect(el.classList.contains('om-search-hit')).toBe(true);
    expect(el.classList.contains('om-xref-hit')).toBe(false);
  });

  it('the jump outline has its own style on the canvas', () => {
    const src = readFileSync('src/components/OmDocToolsBar.tsx', 'utf8');
    expect(src).toMatch(/\.om-search-hit,\s*\.om-xref-hit \{/);
  });

  it('returns false when no key is on the canvas', () => {
    expect(flashCanvasSection(['s8'])).toBe(false);
    expect(scrolled).toEqual([]);
  });
});

describe('jumpToXref', () => {
  const run = (id: string, m = model()) => {
    const opened: number[] = [];
    const notices: string[] = [];
    jumpToXref(id, m, { openMajor: (n) => opened.push(n), notice: (s) => notices.push(s), later: (fn) => fn() });
    return { opened, notices };
  };

  it('opens the major, then scrolls to the section and outlines it', () => {
    const el = section('s8');
    expect(run('s8')).toEqual({ opened: [8], notices: [] });
    expect(scrolled).toEqual([el]);
    expect(el.classList.contains('om-xref-hit')).toBe(true);
  });

  it('a deleted target opens nothing, scrolls nowhere and shows a short notice', () => {
    section('s8');
    const r = run('c0000000000');
    expect(r.opened).toEqual([]);
    expect(r.notices).toEqual(['The referenced section was deleted, so there is nothing to go to.']);
    expect(scrolled).toEqual([]);
  });

  it('a hidden target opens nothing and shows a short notice', () => {
    section('s5_11');
    const m = model(['s5_11']);
    expect(resolveXref('s5_11', m).state).toBe('hidden');
    const r = run('s5_11', m);
    expect(r.opened).toEqual([]);
    expect(r.notices).toEqual(['Section 5.11 is hidden, so there is nothing to go to.']);
    expect(scrolled).toEqual([]);
  });

  it('a section that became a full page: opens the major it sits in and goes to the page', () => {
    expect(resolveXref(page.id, model()).state).toBe('missing');
    expect(xrefFullPage(page.id, model())).toEqual({ title: 'Wiring' });
    expect(xrefFullPage(custom.id, model())).toBeNull();
    expect(xrefFullPage('c0000000000', model())).toBeNull();
    expect(xrefCanvasSpot(page.id, model())).toEqual({ keys: [page.id], major: 5 });
    const el = section(page.id);
    expect(run(page.id)).toEqual({ opened: [5], notices: [] });
    expect(scrolled).toEqual([el]);
    expect(el.classList.contains('om-xref-hit')).toBe(true);
  });

  it('a full page before the sections needs no major opened; off the canvas it names the page', () => {
    const front = { ...page, insertAfter: 'front' } as CustomSection;
    const m = { ...model(), customSections: { 0: [front] } };
    expect(xrefCanvasSpot(page.id, m)).toEqual({ keys: [page.id], major: 0 });
    expect(run(page.id, m)).toEqual({ opened: [0], notices: ['The full page "Wiring" is not shown on the canvas.'] });
  });

  it('the solo page card on the canvas carries the om-sec id the jump scrolls to', () => {
    const src = readFileSync('src/components/OmBuilderCanvas.tsx', 'utf8');
    expect(src).toMatch(/<div id=\{`om-sec-\$\{page\.id\}`\} className="mt-2 rounded border/);
  });

  it('a target that is not on the canvas gives a notice instead of an error', () => {
    expect(run('s8')).toEqual({ opened: [8], notices: ['Section 8.0 is not shown on the canvas.'] });
  });
});

describe('RichTextArea cross-reference click', () => {
  let root: Root;
  let host: HTMLDivElement;
  const jumped: string[] = [];
  const opened: string[] = [];
  const value = (jump?: (id: string) => void): XrefContextValue => ({
    targets: [],
    resolve: (id) => resolveXref(id, model()),
    jump,
    fullPage: (id) => xrefFullPage(id, model()),
  });
  const TEXT = 'See {xref:s8} and [mail](mailto:a@b.co).';
  const render = async (ctx: XrefContextValue | null, text = TEXT) => {
    await act(async () => {
      root.render(
        createElement(
          XrefContext.Provider,
          { value: ctx },
          createElement(RichTextArea, { value: text, onChange: () => {} })
        )
      );
    });
  };
  const click = async (el: Element, init: MouseEventInit = {}) => {
    let ev!: MouseEvent;
    await act(async () => {
      ev = new MouseEvent('click', { bubbles: true, cancelable: true, ...init });
      el.dispatchEvent(ev);
    });
    return ev;
  };
  const chip = () => host.querySelector('[data-xref="s8"]') as HTMLElement;

  beforeEach(() => {
    jumped.length = 0;
    opened.length = 0;
    vi.spyOn(window, 'open').mockImplementation((u) => (opened.push(String(u)), null));
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    vi.restoreAllMocks();
  });

  it('Ctrl+click and Cmd+click on a reference go to its section', async () => {
    await render(value((id) => jumped.push(id)));
    expect(chip()).not.toBeNull();
    expect((await click(chip(), { ctrlKey: true })).defaultPrevented).toBe(true);
    await click(chip(), { metaKey: true });
    expect(jumped).toEqual(['s8', 's8']);
    expect(chip().title).toMatch(/ Ctrl\+click or Alt\+Enter to go to the section\.$/);
  });

  it('on a Mac the tooltip names Cmd+click and Option+Enter', async () => {
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel');
    await render(value((id) => jumped.push(id)));
    expect(chip().title).toMatch(/ Cmd\+click or Option\+Enter to go to the section\.$/);
    expect(chip().title).not.toMatch(/Ctrl/);
  });

  it('without a jump handler the tooltip offers no jump', async () => {
    await render(value());
    expect(chip().title).not.toMatch(/click/);
  });

  it('a reference to a section that became a full page says so instead of "deleted"', async () => {
    await render(value((id) => jumped.push(id)), `See {xref:${page.id}}.`);
    const c = host.querySelector(`[data-xref="${page.id}"]`) as HTMLElement;
    expect(c.title).toBe(
      'The referenced section is now a full page ("Wiring"), which has no section number. This reference prints as [missing section reference]. Ctrl+click or Alt+Enter to go to the page.'
    );
    await click(c, { ctrlKey: true });
    expect(jumped).toEqual([page.id]);
  });

  const caret = (node: Node, offset: number) => {
    const r = document.createRange();
    r.setStart(node, offset);
    r.collapse(true);
    const sel = window.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(r);
  };
  const press = async (init: KeyboardEventInit) => {
    let ev!: KeyboardEvent;
    const ed = host.querySelector('[contenteditable="true"]') as HTMLElement;
    await act(async () => {
      ev = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...init });
      ed.dispatchEvent(ev);
    });
    return ev;
  };

  it('Alt+Enter with the caret right after or before a reference goes to its section', async () => {
    await render(value((id) => jumped.push(id)));
    caret(chip().nextSibling as Node, 0);
    expect((await press({ altKey: true })).defaultPrevented).toBe(true);
    caret(chip().previousSibling as Node, (chip().previousSibling as Text).length);
    await press({ altKey: true });
    caret(chip().parentNode as Node, Array.from(chip().parentNode!.childNodes).indexOf(chip()) + 1);
    await press({ altKey: true });
    expect(jumped).toEqual(['s8', 's8', 's8']);
    expect(host.querySelectorAll('[data-om-line]').length).toBe(1);
  });

  it('Alt+Enter away from a reference, or a plain Enter on one, still splits the line', async () => {
    await render(value((id) => jumped.push(id)));
    caret(chip().nextSibling as Node, 2);
    await press({ altKey: true });
    expect(jumped).toEqual([]);
    expect(host.querySelectorAll('[data-om-line]').length).toBe(2);
    await render(value((id) => jumped.push(id)), 'Next {xref:s8} end');
    caret(chip().nextSibling as Node, 0);
    await press({});
    expect(jumped).toEqual([]);
  });

  it('isMacPlatform reads userAgentData first, then navigator.platform', () => {
    expect(isMacPlatform({ platform: 'Win32' } as Navigator)).toBe(false);
    expect(isMacPlatform({ platform: 'MacIntel' } as Navigator)).toBe(true);
    expect(isMacPlatform({ platform: 'iPad' } as Navigator)).toBe(true);
    expect(isMacPlatform({ platform: '', userAgentData: { platform: 'macOS' } } as unknown as Navigator)).toBe(true);
    expect(isMacPlatform({ platform: 'Linux x86_64' } as Navigator)).toBe(false);
    expect(isMacPlatform(undefined)).toBe(false);
    expect(xrefJumpHint(true)).toBe('Cmd+click or Option+Enter');
    expect(xrefJumpHint(false)).toBe('Ctrl+click or Alt+Enter');
  });

  it('a plain click on a reference does not jump', async () => {
    await render(value((id) => jumped.push(id)));
    await click(chip());
    expect(jumped).toEqual([]);
  });

  it('without a jump handler a Ctrl+click on a reference does nothing', async () => {
    await render(value());
    await click(chip(), { ctrlKey: true });
    expect(jumped).toEqual([]);
    expect(opened).toEqual([]);
  });

  it('links keep their Ctrl+click behavior', async () => {
    await render(value((id) => jumped.push(id)));
    await click(host.querySelector('a[href^="mailto:"]') as Element, { ctrlKey: true });
    expect(opened).toEqual(['mailto:a@b.co']);
    expect(jumped).toEqual([]);
  });
});

describe('builder wiring', () => {
  it('openCanvasMajor opens the major and all of its sub groups only', () => {
    let majors: Record<number, boolean> = { 2: true };
    let subs: Record<string, boolean> = { '2.1': false };
    openCanvasMajor(5, tpl.sectionGroups, (fn) => (majors = fn(majors)), (fn) => (subs = fn(subs)));
    expect(majors).toEqual({ 2: true, 5: true });
    const keys5 = tpl.sectionGroups.filter((g) => g.major === 5).flatMap((g) => g.subs.map((s) => s.key));
    expect(keys5.length).toBeGreaterThan(0);
    expect(subs).toEqual({ '2.1': false, ...Object.fromEntries(keys5.map((k) => [k, true])) });
  });

  it('the O&M Builder gives the editors a jump that opens the major and goes to the section', () => {
    const src = readFileSync('src/components/OmBuilder.tsx', 'utf8');
    expect(src).toMatch(/openCanvasMajor\(major, tpl\.sectionGroups, setOpenMajors, setOpenSubs\)/);
    expect(src).toMatch(/jumpToXref\(id, model, \{ openMajor, notice: \(m\) => window\.alert\(m\), outline: opts\?\.outline, bar: opts\?\.bar \}\)/);
    expect(src).toMatch(/resolve: \(id: string\) => resolveXref\(id, model\), jump, fullPage \}/);
    expect(src).toMatch(/const fullPage = \(id: string\) => xrefFullPage\(id, model\);/);
  });
});
