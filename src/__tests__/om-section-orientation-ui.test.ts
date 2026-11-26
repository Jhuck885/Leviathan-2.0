// @vitest-environment jsdom
// The Landscape toggle in the section controls: fixed sections (OmFieldBlock, with Rename / Delete),
// custom sections (CustomSectionsBlock bar), and the canvas writing sectionOverrides.landscape.
import { afterEach, describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { OmFieldBlock } from '@/components/OmFieldBlock';
import { CustomSectionsBlock } from '@/components/CustomSectionsBlock';
import { getOmTemplate } from '@/lib/om-template';
import type { CustomSection } from '@/components/OmSectionInsert';
import { landscapeParentNum, landscapeSectionNums } from '@/lib/om-section-overrides';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
});
const mount = async (el: React.ReactElement) => {
  const host = document.createElement('div');
  document.body.appendChild(host);
  await act(async () => {
    root = createRoot(host);
    root.render(el);
  });
  return host;
};
const button = (host: HTMLElement, scope: string) =>
  [...host.querySelectorAll(`[data-om-section="${scope}"] button`)].find((b) => b.textContent?.trim() === 'Landscape') as HTMLButtonElement | undefined;
const click = async (b: Element | undefined) => {
  await act(async () => b!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
};

describe('Landscape toggle', () => {
  const field = (extra: object) =>
    createElement(OmFieldBlock, {
      id: 's5_13', label: '5.13 RO Cleaning Log Sheet', value: '', onChange: () => {}, mediaMap: {}, onMediaChange: () => {},
      projectType: 'TRT', major: 5, isFixed: true, onRename: () => {}, ...extra,
    } as never);

  it('fixed section: shown next to the \u22ef menu (Rename, Delete), pressed when landscape, click hands the toggle to the builder', async () => {
    let calls = 0;
    const host = await mount(field({ landscape: false, onToggleLandscape: () => (calls += 1) }));
    const b = button(host, 's5_13')!;
    expect(b.getAttribute('aria-pressed')).toBe('false');
    expect(b.title).toMatch(/landscape pages \(11 x 8\.5\)/);
    // One section row (D-P0-3): Landscape, then the \u22ef menu that holds Rename and Delete (D-P1-6).
    expect(b.nextElementSibling?.getAttribute('aria-label')).toBe('More actions for section 5.13');
    await click(b);
    expect(calls).toBe(1);
    await act(async () => root!.render(field({ landscape: true, onToggleLandscape: () => {} })));
    expect(button(host, 's5_13')!.getAttribute('aria-pressed')).toBe('true');
  });

  it('fixed section without the builder handler: the toggle shows disabled with the reason, never missing', async () => {
    const host = await mount(field({}));
    const b = button(host, 's5_13')!;
    expect(b.disabled).toBe(true);
    expect(b.title).toBe('This section can\u2019t print landscape');
  });

  it('custom section bar: pressed for the listed ids, click passes the section id; text boxes have none', async () => {
    const tpl = getOmTemplate('TRT', { wetTemplateId: 'plh-goby' } as never);
    const sections = [
      { id: 'c1', sectionNum: '5.12', title: 'RO Maintenance Schedule', level: 2, content: '' },
      { id: 'c2', sectionNum: '5.13', title: 'RO Cleaning Log Sheet', level: 2, content: '' },
      { id: 'b1', sectionNum: '5.13', title: '', level: 2, content: 'x', box: true },
    ] as CustomSection[];
    const toggled: string[] = [];
    const host = await mount(
      createElement(CustomSectionsBlock, {
        major: 5, fixedNums: [], fixed: tpl.fixed, sections, onChange: () => {}, mediaMap: {}, onMediaChange: () => {},
        projectType: 'TRT', onAddSection: () => {}, landscapeIds: ['c2'], onToggleLandscape: (id: string) => toggled.push(id),
      } as never)
    );
    expect(button(host, 'c1')!.getAttribute('aria-pressed')).toBe('false');
    expect(button(host, 'c2')!.getAttribute('aria-pressed')).toBe('true');
    expect(button(host, 'b1')).toBeUndefined();
    await click(button(host, 'c1'));
    await click(button(host, 'c2'));
    expect(toggled).toEqual(['c1', 'c2']);
  });

  it('the canvas writes sectionOverrides.landscape for fixed, major and custom sections', () => {
    const src = readFileSync('src/components/OmBuilderCanvas.tsx', 'utf8');
    expect(src).toMatch(/const toggleLandscape = \(id: string\) => setSectionOverrides\(\(prev\) => withLandscape\(prev, id, !isLandscape\(id, prev\)\)\);/);
    expect(src.match(/landscapeIds=\{sectionOverrides\.landscape\}\s+onToggleLandscape=\{toggleLandscape\}/g)).toHaveLength(3);
    expect(src).toMatch(/landscape=\{isLandscape\(id, sectionOverrides\)\}\s+onToggleLandscape=\{\(\) => toggleLandscape\(id\)\}/);
    expect(src).toMatch(/landscape=\{isLandscape\(majorId, sectionOverrides\)\}\s+onToggleLandscape=\{\(\) => toggleLandscape\(majorId\)\}/);
  });

  it('fixed subsection of a landscape section: shown on (inherited from the parent), not clickable, with the badge', async () => {
    let calls = 0;
    const host = await mount(field({ landscape: false, landscapeFrom: '5', onToggleLandscape: () => (calls += 1) }));
    const b = button(host, 's5_13')!;
    expect(b.getAttribute('aria-pressed')).toBe('true');
    expect(b.getAttribute('data-om-inherited')).toBe('5');
    expect(b.disabled).toBe(true);
    expect(b.title).toMatch(/^On from Section 5\.0: prints on landscape pages with it\. Change it on Section 5\.0\.$/);
    await click(b);
    expect(calls).toBe(0);
    const badge = host.querySelector('[data-om-section="s5_13"] [data-om-orient-badge]')!;
    expect(badge.textContent).toBe('Landscape');
    expect(badge.getAttribute('title')).toMatch(/with Section 5\.0\.$/);
  });

  it('badge only on landscape sections; own setting wins over the inherited state', async () => {
    const host = await mount(field({ landscape: false, onToggleLandscape: () => {} }));
    expect(host.querySelector('[data-om-orient-badge]')).toBeNull();
    await act(async () => root!.render(field({ landscape: true, landscapeFrom: '5', onToggleLandscape: () => {} })));
    const b = button(host, 's5_13')!;
    expect([b.getAttribute('aria-pressed'), b.hasAttribute('data-om-inherited'), b.disabled]).toEqual(['true', false, false]);
    expect(host.querySelector('[data-om-orient-badge]')!.getAttribute('title')).toBe('Prints on landscape pages (11 x 8.5).');
  });

  it('custom section under a landscape parent: inherited state and badge in the bar', async () => {
    const tpl = getOmTemplate('TRT', { wetTemplateId: 'plh-goby' } as never);
    const sections = [
      { id: 'c1', sectionNum: '5.12', title: 'RO Maintenance Schedule', level: 2, content: '' },
      { id: 'c3', sectionNum: '5.12.1', title: 'Weekly', level: 3, content: '' },
      { id: 'c2', sectionNum: '5.13', title: 'RO Cleaning Log Sheet', level: 2, content: '' },
    ] as CustomSection[];
    const host = await mount(
      createElement(CustomSectionsBlock, {
        major: 5, fixedNums: [], fixed: tpl.fixed, sections, onChange: () => {}, mediaMap: {}, onMediaChange: () => {},
        projectType: 'TRT', onAddSection: () => {}, landscapeIds: ['c1'], onToggleLandscape: () => {},
        landscapeFrom: (num: string) => landscapeParentNum(num, ['5.12']),
      } as never)
    );
    const state = (id: string) => {
      const b = button(host, id)!;
      return [b.getAttribute('aria-pressed'), b.getAttribute('data-om-inherited'), !!host.querySelector(`[data-om-section="${id}"] [data-om-orient-badge]`)];
    };
    expect(state('c1')).toEqual(['true', null, true]);
    expect(state('c3')).toEqual(['true', '5.12', true]);
    expect(state('c2')).toEqual(['false', null, false]);
  });

  it('inherited landscape follows the print scope: descendants by number, 5.1 is not a parent of 5.10, hidden never prints', () => {
    expect(landscapeParentNum('5.12.1', ['5.12', '5'])).toBe('5');
    expect(landscapeParentNum('5.10', ['5.1'])).toBeNull();
    expect(landscapeParentNum('5.1.2', ['5.1'])).toBe('5.1');
    expect(landscapeParentNum('5', ['5'])).toBeNull();
    const nums = { s5: '5', s5_12: '5.12', c9: '7.2' } as Record<string, string>;
    expect(landscapeSectionNums({ titles: {}, hidden: ['s5'], numbers: {}, pages: {}, omitToc: false, landscape: ['s5', 's5_12', 'gone', 'c9'] } as never, (id) => nums[id] ?? null)).toEqual(['5.12', '7.2']);
  });

  it('the canvas hands the inherited state to every section control', () => {
    const src = readFileSync('src/components/OmBuilderCanvas.tsx', 'utf8');
    expect(src.match(/onToggleLandscape=\{toggleLandscape\}\s+landscapeFrom=\{landscapeFrom\}/g)).toHaveLength(3);
    expect(src).toMatch(/onToggleLandscape=\{\(\) => toggleLandscape\(id\)\}\s+landscapeFrom=\{landscapeFrom\(num\)\}/);
    expect(src).toMatch(/onToggleLandscape=\{\(\) => toggleLandscape\(majorId\)\}\s+landscapeFrom=\{landscapeFrom\(/);
  });
});
