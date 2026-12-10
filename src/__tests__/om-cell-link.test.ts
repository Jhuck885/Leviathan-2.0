// @vitest-environment jsdom
/**
 * A `[label](url)` link in a table cell shows as its label in the cell editor (the print already does),
 * and the stored text reads back byte for byte, SET-LINK placeholders included.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { OmRichCell } from '@/components/OmRichCell';
import { richCellHandle } from '@/lib/om-cell-rich';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SET_LINK = 'If the pH level is out of range, then [contact the factory](https://SET-LINK-contact-the-factory).';

let root: Root | undefined;
afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

function mount(value: string, onChange: (next: string) => void = () => {}) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => {
    root!.render(
      createElement(OmRichCell, { value, onChange, className: 'w-full', fallback: () => createElement('textarea') })
    );
  });
  return host.querySelector('[data-om-rich-cell]') as HTMLElement;
}

describe('links in a table cell', () => {
  it('shows the label as a link, not the markdown', () => {
    const cell = mount(SET_LINK);
    const a = cell.querySelector('a') as HTMLAnchorElement;
    expect(a.textContent).toBe('contact the factory');
    expect(a.getAttribute('href')).toBe('https://SET-LINK-contact-the-factory');
    expect(cell.textContent).not.toContain('](');
    expect(cell.textContent).not.toContain('[contact');
    expect(cell.textContent).toBe('If the pH level is out of range, then contact the factory.');
  });

  it('keeps the stored text exactly, whether or not the link sits in bold', () => {
    for (const raw of [SET_LINK, `{b}Call ${SET_LINK}{/b}`, 'See [a](https://a.example/x?y=1&z=2) and [b](mailto:a@b.co).']) {
      const cell = mount(raw);
      expect(richCellHandle(cell)!.value()).toBe(raw);
      expect(cell.querySelector('a')).not.toBeNull();
      act(() => root?.unmount());
      document.body.innerHTML = '';
    }
  });

  it('typing in the label edits the label and keeps the address', () => {
    const seen: string[] = [];
    const cell = mount(SET_LINK, (next) => seen.push(next));
    const label = cell.querySelector('a')!.firstChild as Text;
    act(() => {
      label.textContent = 'contact the factory now';
      cell.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(seen.at(-1)).toBe(SET_LINK.replace('[contact the factory]', '[contact the factory now]'));
  });

  it('leaves a link it cannot draw as typed (unsafe address, marks in the label)', () => {
    for (const raw of ['[x](javascript:alert(1))', '[{b}x{/b}](https://a.example)', '[](https://a.example)']) {
      const cell = mount(raw);
      expect(cell.querySelector('a')).toBeNull();
      expect(richCellHandle(cell)!.value()).toBe(raw);
      act(() => root?.unmount());
      document.body.innerHTML = '';
    }
  });

  it('double-click edits the address and text', () => {
    const seen: string[] = [];
    const cell = mount(SET_LINK, (next) => seen.push(next));
    const answers = ['https://example.com/contact', 'contact us'];
    vi.spyOn(window, 'prompt').mockImplementation(() => answers.shift() ?? null);
    act(() => {
      cell.querySelector('a')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    });
    expect(richCellHandle(cell)!.value()).toBe(
      'If the pH level is out of range, then [contact us](https://example.com/contact).'
    );
    expect(seen.at(-1)).toBe(richCellHandle(cell)!.value());
    expect(cell.querySelector('a')!.textContent).toBe('contact us');
  });
});
