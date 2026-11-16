import { describe, expect, it } from 'vitest';
import { tableMinWidthPx } from '@/components/SectionMediaControls';

describe('editor table min width', () => {
  it('keeps the narrowest column at 36px or more', () => {
    // 5% step column: 36px needs a 720px table, plus the 44px menu column.
    expect(tableMinWidthPx([5, 15, 80])).toBe(764);
  });
  it('wide columns need little room', () => {
    expect(tableMinWidthPx([50, 50])).toBe(116);
  });
  it('caps very narrow columns and ignores empty widths', () => {
    expect(tableMinWidthPx([1, 99])).toBe(1600);
    expect(tableMinWidthPx([])).toBeUndefined();
    expect(tableMinWidthPx([0, 100])).toBe(80);
  });
});
