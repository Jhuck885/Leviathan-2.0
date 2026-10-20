// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RichTextArea } from '@/components/RichTextArea';
import { XrefContext, type XrefContextValue } from '@/components/om-xref-context';
import { getOmTemplate } from '@/lib/om-template';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { resolveXref, xrefCanvasSpot, type XrefModel } from '@/lib/om-xref';
import { jumpToXref, openCanvasMajor } from '@/lib/om-xref-jump';
import { readFileSync } from 'node:fs';
import { flashCanvasSection } from '@/lib/om-section-text';
import type { CustomSection } from '@/components/OmSectionInsert';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const tpl = getOmTemplate('TRT', { wetTemplateId: 'plh-goby', documentNumber: 'MCI-TRT-9999997-OMM-REV0' });
const custom = { id: 'c9999997001', sectionNum: '8.1', title: 'Pumps', level: 2, content: '' } as CustomSection;
const model = (hidden: string[] = []): XrefModel => ({
  fixed: tpl.fixed,
  customSections: { 8: [custom] },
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
    expect(el.classList.contains('om-search-hit')).toBe(true);
    expect(el.style.scrollMarginTop).toBe('64px');
    vi.advanceTimersByTime(2999);
    expect(el.classList.contains('om-search-hit')).toBe(true);
    vi.advanceTimersByTime(1);
    expect(el.classList.contains('om-search-hit')).toBe(false);
    expect(el.style.scrollMarginTop).toBe('');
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
    expect(el.classList.contains('om-search-hit')).toBe(true);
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
  });
  const render = async (ctx: XrefContextValue | null) => {
    await act(async () => {
      root.render(
        createElement(
          XrefContext.Provider,
          { value: ctx },
          createElement(RichTextArea, { value: 'See {xref:s8} and [mail](mailto:a@b.co).', onChange: () => {} })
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
    expect(chip().title).toMatch(/Ctrl\+click to go to the section\./);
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
    expect(src).toMatch(/jumpToXref\(id, model, \{ openMajor, notice: \(m\) => window\.alert\(m\) \}\)/);
    expect(src).toMatch(/resolve: \(id: string\) => resolveXref\(id, model\), jump \}/);
  });
});
