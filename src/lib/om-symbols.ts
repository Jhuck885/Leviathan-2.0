/** Symbols offered by Format › Symbols, for text boxes, table cells, and figure captions alike. */
export type OmSymbolCategory = 'units' | 'arrows' | 'marks';

export const OM_SYMBOL_GROUPS: ReadonlyArray<{ id: OmSymbolCategory; label: string }> = [
  { id: 'units', label: 'Units and measurement' },
  { id: 'arrows', label: 'Arrows' },
  { id: 'marks', label: 'Marks' },
];

export const OM_SYMBOLS: ReadonlyArray<{ name: string; value: string; category: OmSymbolCategory }> = [
  { name: 'Degree', value: '\u00B0', category: 'units' },
  { name: 'Micron', value: '\u00B5m', category: 'units' },
  { name: 'Diameter', value: '\u00D8', category: 'units' },
  { name: 'Delta (change)', value: '\u0394', category: 'units' },
  { name: 'Left', value: '\u2190', category: 'arrows' },
  { name: 'Right', value: '\u2192', category: 'arrows' },
  { name: 'Up', value: '\u2191', category: 'arrows' },
  { name: 'Down', value: '\u2193', category: 'arrows' },
  { name: 'Up-right', value: '\u2197', category: 'arrows' },
  { name: 'Down-right', value: '\u2198', category: 'arrows' },
  { name: 'Check', value: '\u2713', category: 'marks' },
  { name: 'Copyright', value: '\u00A9', category: 'marks' },
  { name: 'Trademark', value: '\u2122', category: 'marks' },
];

/** Plain-text insert at a selection (used for table cells and captions); returns the new text and caret. */
export function insertSymbolText(text: string, start: number, end: number, symbol: string): { text: string; caret: number } {
  const a = Math.max(0, Math.min(start, text.length));
  const b = Math.max(a, Math.min(end, text.length));
  return { text: text.slice(0, a) + symbol + text.slice(b), caret: a + symbol.length };
}
