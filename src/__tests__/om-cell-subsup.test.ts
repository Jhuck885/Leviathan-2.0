// @vitest-environment jsdom
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { SectionMediaControls } from '@/components/SectionMediaControls';
import { cellEditorHtml, readCellEditor } from '@/lib/om-cell-rich';
import { displayLineHtml, serializeLineEl } from '@/lib/om-rich-text';
import { renderSectionTableHtml } from '@/lib/om-preview-media';
import type { SectionMedia, SectionTable } from '@/lib/om-media';
import { fieldValue, findTableField, selectTableField } from './rich-cell-helpers';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
});

const SURFACE = 'XXX FT{sup}2{/sup}';

const membranes = (cell = SURFACE): SectionTable => ({
  id: 'tm',
  title: 'Membranes',
  headers: ['Description', 'System Parameters'],
  colWidths: [55, 45],
  rows: [['Membrane Model #', 'XXX'], ['Surface Area', cell], ['Water', 'H{sub}2{/sub}O']],
  rowKinds: ['data', 'data', 'data'],
  variant: 'grid',
});

async function mount(tbl: SectionTable = membranes()) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const state = { media: { images: [], alerts: [], tables: [tbl] } as unknown as SectionMedia, changes: 0 };
  function Harness() {
    const [media, setMedia] = useState(state.media);
    return createElement(SectionMediaControls, {
      media,
      onChange: (next: SectionMedia) => {
        state.media = next;
        state.changes += 1;
        setMedia(next);
      },
    });
  }
  await act(async () => {
    root = createRoot(host);
    root.render(createElement(Harness));
  });
  return { host, state, cell: () => state.media.tables[0].rows[1][1] };
}

async function input(el: HTMLElement) {
  await act(async () => {
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

describe('table cells show sub/superscript as it prints (as body text does)', () => {
  it('a cell with {sup}2{/sup} shows a real superscript and no raw marks', async () => {
    const { host, state } = await mount();
    const cell = findTableField(host, SURFACE);
    expect(cell).toBeTruthy();
    expect(cell.tagName).not.toBe('TEXTAREA');
    expect(cell.querySelector('sup')?.textContent).toBe('2');
    expect(cell.textContent).toBe('XXX FT2');
    expect(host.querySelector('table')!.textContent).not.toContain('{sup}');
    expect(findTableField(host, 'H{sub}2{/sub}O').querySelector('sub')?.textContent).toBe('2');
    // showing it changes nothing stored
    expect(state.changes).toBe(0);
  });

  it('a rich cell keeps the browser focus ring, as the fallback textarea does (WCAG 2.4.7)', async () => {
    const { host } = await mount();
    const cell = findTableField(host, SURFACE) as HTMLElement;
    expect(cell.tagName).not.toBe('TEXTAREA');
    expect(cell.style.outline).toBe('');
    expect(cell.getAttribute('style') ?? '').not.toMatch(/outline/);
    expect(cell.className).not.toMatch(/outline-none/);
  });

  it('typing in the cell saves the exact stored string, marks kept', async () => {
    const { host, cell } = await mount();
    const el = findTableField(host, SURFACE);
    const tail = document.createTextNode(' max');
    el.appendChild(tail);
    await input(el);
    expect(cell()).toBe('XXX FT{sup}2{/sup} max');
    el.querySelector('sup')!.firstChild!.textContent = '23';
    await input(el);
    expect(cell()).toBe('XXX FT{sup}23{/sup} max');
  });

  it('x\u00B2 by shortcut, paste, Enter and undo round-trip the stored text', async () => {
    const { host, cell } = await mount(membranes('12 in2'));
    const el = findTableField(host, '12 in2');
    await selectTableField(el, 5, 6);
    await act(async () => {
      el.dispatchEvent(new KeyboardEvent('keydown', { key: '.', ctrlKey: true, bubbles: true, cancelable: true }));
    });
    expect(cell()).toBe('12 in{sup}2{/sup}');
    expect(el.querySelector('sup')?.textContent).toBe('2');
    await selectTableField(el, 0, 0);
    await act(async () => {
      const ev = new Event('paste', { bubbles: true, cancelable: true }) as Event & { clipboardData: unknown };
      ev.clipboardData = { getData: () => 'Area ' };
      el.dispatchEvent(ev);
    });
    expect(cell()).toBe('Area 12 in{sup}2{/sup}');
    await act(async () => {
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
    });
    expect(cell()).toBe('12 in{sup}2{/sup}');
    await act(async () => {
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'y', ctrlKey: true, bubbles: true, cancelable: true }));
    });
    expect(cell()).toBe('Area 12 in{sup}2{/sup}');
  });

  it('a value that would not read back exactly stays in the plain field, untouched', async () => {
    const odd = 'A{sup}\u200B2{/sup}';
    const { host, state } = await mount(membranes(odd));
    const ta = [...host.querySelectorAll('table textarea')].find((t) => (t as HTMLTextAreaElement).value === odd);
    expect(ta).toBeTruthy();
    expect(state.changes).toBe(0);
  });

  it('cell editor and body editor draw and read back the same marks (parity)', () => {
    for (const raw of [SURFACE, 'H{sub}2{/sub}O at 5 ft{sup}3{/sup}/min', 'plain 1 < 2 & 3']) {
      const body = document.createElement('div');
      body.innerHTML = displayLineHtml(raw);
      const cell = document.createElement('div');
      cell.innerHTML = cellEditorHtml(raw);
      expect(cell.textContent).toBe(body.textContent);
      expect([...cell.querySelectorAll('sub,sup')].map((e) => `${e.tagName}:${e.textContent}`)).toEqual(
        [...body.querySelectorAll('sub,sup')].map((e) => `${e.tagName}:${e.textContent}`)
      );
      expect(readCellEditor(cell).raw).toBe(raw);
      expect(serializeLineEl(body)).toBe(raw);
    }
  });

  it('print of the table is unchanged by the editor', async () => {
    const tbl = membranes();
    const before = renderSectionTableHtml(tbl, '#00468B');
    const { host, state } = await mount(tbl);
    expect(fieldValue(findTableField(host, SURFACE))).toBe(SURFACE);
    expect(renderSectionTableHtml(state.media.tables[0], '#00468B')).toBe(before);
    expect(before).toContain('<sup');
  });
});
