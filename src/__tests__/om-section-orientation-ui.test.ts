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

  it('fixed section: shown next to Rename, pressed when landscape, click hands the toggle to the builder', async () => {
    let calls = 0;
    const host = await mount(field({ landscape: false, onToggleLandscape: () => (calls += 1) }));
    const b = button(host, 's5_13')!;
    expect(b.getAttribute('aria-pressed')).toBe('false');
    expect(b.title).toMatch(/landscape pages \(11 x 8\.5\)/);
    expect(b.nextElementSibling?.textContent?.trim()).toBe('Rename');
    await click(b);
    expect(calls).toBe(1);
    await act(async () => root!.render(field({ landscape: true, onToggleLandscape: () => {} })));
    expect(button(host, 's5_13')!.getAttribute('aria-pressed')).toBe('true');
  });

  it('fixed section without the builder handler: no toggle', async () => {
    const host = await mount(field({}));
    expect(button(host, 's5_13')).toBeUndefined();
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
});
