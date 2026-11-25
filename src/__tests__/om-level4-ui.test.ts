// @vitest-environment jsdom
// Level-4 pieces with no other test: the builder's Add Section and level buttons, the TOC panel indent,
// the section-text level, and the level-4 heading size in the print CSS and in the CSS the TOC page
// count measures with (it decides the page numbers the TOC prints).
import * as React from 'react';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OmSectionInsert, type AddSectionPayload, type CustomSection } from '@/components/OmSectionInsert';
import { CustomSectionsBlock } from '@/components/CustomSectionsBlock';
import { OmTocPanel } from '@/components/OmTocPanel';
import { buildSectionTextEntries } from '@/components/om-builder-section-entries';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { buildPrintCss } from '@/lib/om-pdf-export';
import { MEASURE_CSS } from '@/lib/om-toc-paginate';
import { getOmTemplate } from '@/lib/om-template';

const g = globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean; React: typeof React };
g.IS_REACT_ACT_ENVIRONMENT = true;
g.React = React;

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  document.head.innerHTML = '';
  vi.restoreAllMocks();
});

async function mount(el: React.ReactElement) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  await act(async () => {
    root = createRoot(host);
    root.render(el);
  });
  return host;
}
const buttons = (host: HTMLElement) => [...host.querySelectorAll('button')];
const byText = (host: HTMLElement, text: string | RegExp) =>
  buttons(host).find((b) => (typeof text === 'string' ? b.textContent?.trim() === text : text.test(b.textContent || '')));
async function click(el: Element | undefined) {
  expect(el).toBeTruthy();
  await act(async () => {
    (el as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}
async function type(input: HTMLInputElement, value: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  await act(async () => {
    set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function openInsert(contextNum: string | undefined, major = 2) {
  const added: AddSectionPayload[] = [];
  const host = await mount(
    createElement(OmSectionInsert, { major, fixedNums: [], existing: [], contextNum, onAdd: (s: AddSectionPayload) => added.push(s) })
  );
  await click(byText(host, /^\+ Add Section/));
  return { host, added };
}
async function addCustomNumber(contextNum: string | undefined, major: number, num: string) {
  const { host, added } = await openInsert(contextNum, major);
  await click(byText(host, 'Customize…'));
  const inputs = [...host.querySelectorAll<HTMLInputElement>('input[type="text"], input:not([type])')];
  const numInput = inputs.find((i) => /e\.g\.|number/i.test(i.placeholder || '')) || inputs[inputs.length - 1];
  await type(numInput, num);
  await click(buttons(host).find((b) => /^Add\b/.test(b.textContent?.trim() || '') && !/Section/.test(b.textContent || '')));
  return { host, added };
}

describe('Add Section: level 4', () => {
  it('offers Level 4 after a level-3 or level-4 section only, and adds X.Y.Z.1 / the next level-4', async () => {
    for (const [ctx, offered] of [['2.2.1', true], ['2.2.1.1', true], ['2.2', false], ['2', false], [undefined, false]] as const) {
      const { host } = await openInsert(ctx);
      expect(!!byText(host, 'Level 4')).toBe(offered);
      act(() => root?.unmount());
    }
    const a = await openInsert('2.2.1');
    await click(byText(a.host, 'Level 4'));
    expect(a.host.textContent).toContain('2.2.1.1');
    await click(buttons(a.host).find((b) => /^Add\b/.test(b.textContent?.trim() || '') && !/Section/.test(b.textContent || '')));
    expect(a.added).toEqual([expect.objectContaining({ level: 4, sectionNum: '2.2.1.1', insertAfter: '2.2.1' })]);
    act(() => root?.unmount());
    const b = await openInsert('2.2.1.1');
    expect(b.host.textContent).toContain('2.2.1.2');
  });

  it('custom number: x.y.z.w only after a level-3 section, never 5 parts; the help text names level 4', async () => {
    const alert = vi.fn();
    vi.stubGlobal('alert', alert);
    let r = await addCustomNumber('3', 3, '3.1.1.1');
    expect(r.added).toEqual([]);
    expect(alert).toHaveBeenLastCalledWith(expect.stringMatching(/Level 4 \(e\.g\. 3\.1\.1\.1\) goes under a level-3 section/));
    expect(r.host.textContent).toMatch(/Level 2 or 3\. Level 4 goes under a level-3 section\./);
    act(() => root?.unmount());
    r = await addCustomNumber('2.2.1', 2, '2.2.1.1.1');
    expect(r.added).toEqual([]);
    expect(alert).toHaveBeenLastCalledWith(expect.stringMatching(/at most 4 parts/));
    expect(r.host.textContent).toMatch(/Level 2 or 3 or 4\./);
    act(() => root?.unmount());
    r = await addCustomNumber('2.2.1', 2, '2.2.1.1');
    expect(r.added).toEqual([expect.objectContaining({ level: 4 })]);
    vi.unstubAllGlobals();
  });
});

describe('custom section level buttons', () => {
  const tpl = getOmTemplate('TRT', { wetTemplateId: 'plh-goby', documentNumber: 'MCI-TRT-9999997-OMM-REV0', docType: 'OMM' } as never);
  const sections: CustomSection[] = [
    { id: 'p', sectionNum: '2.3', title: 'P', content: '', level: 2 },
    { id: 't', sectionNum: '2.3.1', title: 'T', content: '', level: 3 },
    { id: 'k1', sectionNum: '2.3.1.1', title: 'K1', content: '', level: 4 },
    { id: 'k2', sectionNum: '2.3.1.2', title: 'K2', content: '', level: 4 },
  ];
  const block = (extra: Record<string, unknown>) =>
    createElement(CustomSectionsBlock, {
      major: 2, fixedNums: [], fixed: tpl.fixed, sections, onChange: () => {}, mediaMap: {}, onMediaChange: () => {},
      projectType: 'TRT', onAddSection: () => {}, ...extra,
    } as never);
  const levelButtons = (host: HTMLElement, id: string) =>
    [...host.querySelectorAll(`[data-om-section="${id}"] button`)].map((b) => b.textContent?.trim()).filter((t) => /^L\d$/.test(t || ''));

  it('shows L4 on level-3 and level-4 sections only', async () => {
    const host = await mount(block({}));
    expect(levelButtons(host, 'p')).toEqual(['L1', 'L2', 'L3']);
    expect(levelButtons(host, 't')).toEqual(['L1', 'L2', 'L3', 'L4']);
    expect(levelButtons(host, 'k1')).toEqual(['L1', 'L2', 'L3', 'L4']);
  });

  it('hands the change to the builder, which checks the whole manual and confirms', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const calls: [string, number][] = [];
    const host = await mount(block({ onChangeLevel: (id: string, level: number) => calls.push([id, level]) }));
    await click([...host.querySelectorAll('[data-om-section="t"] button')].find((b) => b.textContent?.trim() === 'L2'));
    expect(calls).toEqual([['t', 2]]);
    expect(confirm).not.toHaveBeenCalled();
  });

  it('without the builder: the confirm names the subsections, and a refused change alerts and keeps them', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const changes: CustomSection[][] = [];
    const host = await mount(block({ onChange: (next: CustomSection[]) => changes.push(next) }));
    const btn = (id: string, l: string) => [...host.querySelectorAll(`[data-om-section="${id}"] button`)].find((b) => b.textContent?.trim() === l);
    await click(btn('t', 'L4'));
    expect(alert).toHaveBeenCalledWith(`Can't change 2.3.1 "T" to Level 4: it has 2 subsections, and the deepest would go below Level 4. Move or delete those subsections first.`);
    expect(changes).toEqual([]);
    await click(btn('t', 'L2'));
    expect(confirm).toHaveBeenCalledWith('Change "T" to Level 2? It becomes 2.4. Its 2 subsections move with it, one level up each, and keep their text. TOC and numbering will update.');
    expect(changes.length).toBe(1);
    expect(changes[0].map((s) => [s.title, s.sectionNum, s.level]).sort()).toEqual([
      ['K1', '2.4.1', 3], ['K2', '2.4.2', 3], ['P', '2.3', 2], ['T', '2.4', 2],
    ]);
  });
});

describe('level 4 in the TOC panel, section text and CSS', () => {
  it('TOC panel indents level 4 one step (12px) past level 3', async () => {
    const host = await mount(
      createElement(OmTocPanel, {
        entries: [
          { num: '2', title: 'A', level: 1 }, { num: '2.2', title: 'B', level: 2 },
          { num: '2.2.1', title: 'C', level: 3 }, { num: '2.2.1.1', title: 'D', level: 4 },
        ],
        counted: null, pdfBefore: {}, pdfOn: {}, pages: {}, onPage: () => {}, onClear: () => {}, onUpdate: () => {}, counting: false, onOmit: () => {},
      })
    );
    const pad = (t: string) => [...host.querySelectorAll('td')].find((td) => td.textContent?.includes(t))?.style.paddingLeft;
    expect([pad('2.0 A'), pad('2.2 B'), pad('2.2.1 C'), pad('2.2.1.1 D')]).toEqual(['12px', '24px', '36px', '48px']);
  });

  it('section text entries keep level 4 for customs and for X.Y.Z.W fields', () => {
    const tpl = getOmTemplate('TRT', { wetTemplateId: 'plh-goby', documentNumber: 'MCI-TRT-9999997-OMM-REV0', docType: 'OMM' } as never);
    const list = buildSectionTextEntries({
      fixed: tpl.fixed, fields: { s2_2_1_1: 'Field text' }, sectionOverrides: emptySectionOverrides(),
      customSections: { 2: [{ id: 'c4', sectionNum: '2.2.1.2', title: 'L4', content: 'x', level: 4 }, { id: 'c3', sectionNum: '2.2.2', title: 'L3', content: 'x', level: 3 }] },
    });
    expect(list.find((e) => e.key === 'c4')?.level).toBe(4);
    expect(list.find((e) => e.key === 'c3')?.level).toBe(3);
    expect(list.find((e) => e.key === 's2_2_1_1')?.level).toBe(4);
  });

  const sizes = (css: string, scope: string) => {
    const style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);
    const wrap = document.createElement('div');
    wrap.className = scope;
    wrap.innerHTML = '<h3 class="om-sub-heading">2.2</h3><h4 class="om-sub-heading">2.2.1</h4><h4 class="om-sub-heading om-sub-heading-4">2.2.1.1</h4>';
    document.body.appendChild(wrap);
    return [...wrap.children].map((h) => getComputedStyle(h).fontSize);
  };
  it('print CSS: level-4 headings at 11px, one step under level 3 (12px)', () => {
    expect(sizes(buildPrintCss('#1565A3'), '')).toEqual(['13px', '12px', '11px']);
  });
  it('TOC page-count CSS measures level-4 headings at 11px too', () => {
    expect(sizes(MEASURE_CSS, 'om-toc-measuring')).toEqual(['13px', '12px', '11px']);
  });
});
