import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DocNumberText, docNumberParts } from '@/components/DocNumberText';

describe('document number wrapping', () => {
  it('splits after each dash and keeps the dash on the left part', () => {
    expect(docNumberParts('MCI–TRT-9999997–DS 9999997–ROTPL–OMM–REV0.1')).toEqual([
      'MCI–', 'TRT-', '9999997–', 'DS 9999997–', 'ROTPL–', 'OMM–', 'REV0.1',
    ]);
    expect(docNumberParts('')).toEqual([]);
  });
  it('renders the full number with break points only between parts', () => {
    const num = 'MCI–PS-9999997–DS 9999997–PSGOBY–OMM–REV0.1';
    const html = renderToStaticMarkup(createElement(DocNumberText, { value: num }));
    expect(html.replace(/<[^>]+>/g, '')).toBe(num);
    expect(html.match(/<wbr\/?>/g)).toHaveLength(6);
    expect(html).toContain('OMM–<wbr/>REV0.1');
    expect(html).not.toContain('nowrap');
    expect(html).toContain('overflow-wrap:anywhere');
  });
});
