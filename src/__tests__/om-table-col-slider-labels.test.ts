// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { OmTableColSliders, columnLabel } from '@/components/OmTableColSliders';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('column width slider labels', () => {
  it('shows the header text without style markers or link syntax', () => {
    expect(columnLabel('{b}Tag{/b}', 0)).toBe('Tag');
    expect(columnLabel('Flow {i}rate{/i}', 1)).toBe('Flow rate');
    expect(columnLabel('[Spec](https://example.com)', 2)).toBe('Spec');
    expect(columnLabel('Plain', 3)).toBe('Plain');
    expect(columnLabel('  ', 4)).toBe('Column 5');
    expect(columnLabel('{b}{/b}', 5)).toBe('Column 6');
  });

  it('decodes the escaped characters link labels keep literal', () => {
    expect(columnLabel('[a&#93;b](https://example.com)', 0)).toBe('a]b');
    expect(columnLabel('[&#123;b&#125;Tag&#123;/b&#125;](https://example.com)', 1)).toBe('{b}Tag{/b}');
    expect(columnLabel('[Size &#123;mm&#125;](https://example.com/s)', 2)).toBe('Size {mm}');
    expect(columnLabel('Size {mm}', 3)).toBe('Size {mm}');
  });

  it('renders bold headers in bold and never shows the raw markers', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(createElement(OmTableColSliders, { headers: ['{b}Tag{/b}', 'Description'], onChange: () => {} }));
    });
    const labels = [...host.querySelectorAll('span.w-28')].map((s) => s as HTMLSpanElement);
    expect(labels.map((s) => s.textContent)).toEqual(['Tag', 'Description']);
    expect(labels.map((s) => s.title)).toEqual(['Tag', 'Description']);
    expect(labels[0].className).toContain('font-bold');
    expect(labels[1].className).not.toContain('font-bold');
    expect(host.textContent).not.toContain('{b}');
    await act(async () => root.unmount());
    host.remove();
  });
});
