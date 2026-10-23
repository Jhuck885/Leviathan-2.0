// @vitest-environment jsdom
import * as React from 'react';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { OmTextColorPicker } from '@/components/OmTextColorPicker';
import { TEXT_PALETTES, type TextPaletteBrand } from '@/lib/om-text-palette';

const g = globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean; React: typeof React };
g.IS_REACT_ACT_ENVIRONMENT = true;
g.React = React;

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
});

// VERT's font colour picker presets, as decided (style guide rev2 §F; cell spec rev2 §3).
const DECIDED: Record<TextPaletteBrand, [string, string][]> = {
  wet: [['Ink', '#111820'], ['Teal', '#17B0E6'], ['Deep blue', '#1F58A5'], ['Red', '#8B1A2B'], ['Cool gray', '#B2B4B3']],
  flowtronex: [['Ink', '#111820'], ['Royal blue', '#00468B'], ['Navy', '#002D5B'], ['Red', '#8B1A2B'], ['Cool gray', '#B2B4B3']],
  mci: [['Ink', '#111820'], ['MCI red', '#C41230']],
  floboy: [['Ink', '#111820'], ['FloBoy green', '#2E7D32']],
};

function swatchesOf(brand: TextPaletteBrand, context: 'cell' | 'body'): [string, string][] {
  const anchor = document.createElement('button');
  document.body.appendChild(anchor);
  const host = document.createElement('div');
  document.body.appendChild(host);
  act(() => {
    root = createRoot(host);
    root.render(createElement(OmTextColorPicker, { anchor, brand, context, current: null, onApply: () => {}, onClose: () => {} }));
  });
  // The name is the accessible name; the hex is in the tooltip ("Deep blue #1F58A5"), also on disabled swatches' colour chip.
  const out = [...document.querySelectorAll<HTMLButtonElement>('[data-om-color-picker] [data-swatch]')].map((b) => {
    const chip = b.querySelector<HTMLElement>('span[aria-hidden]')!;
    const rgb = chip.style.backgroundColor.match(/\d+/g)!.map(Number);
    const hex = '#' + rgb.map((c) => c.toString(16).padStart(2, '0')).join('').toUpperCase();
    return [b.getAttribute('aria-label')!, hex] as [string, string];
  });
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  return out;
}

describe('font colour picker: cell and body swatches come from one source', () => {
  for (const brand of Object.keys(DECIDED) as TextPaletteBrand[]) {
    it(`${brand}: the same names, hexes and order in the cell picker, the body picker and the decided palette`, () => {
      const source = TEXT_PALETTES[brand].map((s) => [s.name, s.hex] as [string, string]);
      expect(source).toEqual(DECIDED[brand]);
      const cell = swatchesOf(brand, 'cell');
      const body = swatchesOf(brand, 'body');
      expect(cell).toEqual(source);
      expect(body).toEqual(source);
    });
  }

  it('no component keeps its own copy of a palette: swatches are read from TEXT_PALETTES', () => {
    const src = (f: string) => readFileSync(join(__dirname, '..', 'components', f), 'utf8');
    const picker = src('OmTextColorPicker.tsx');
    expect(picker).toContain('TEXT_PALETTES[brand]');
    const hexes = [...new Set(Object.values(TEXT_PALETTES).flat().map((s) => s.hex.toUpperCase()))];
    for (const f of ['OmTextColorPicker.tsx', 'SectionMediaControls.tsx', 'RichTextArea.tsx']) {
      const upper = src(f).toUpperCase();
      expect(hexes.filter((h) => upper.includes(h)), f).toEqual([]);
    }
  });
});
