/** Symbols offered by the editor's Symbol dropdown, for text boxes and table cells alike. */
export const OM_SYMBOLS: ReadonlyArray<{ name: string; value: string }> = [
  { name: 'Degree', value: '\u00B0' },
  { name: 'Check', value: '\u2713' },
  { name: 'Micron', value: '\u00B5m' },
  { name: 'Copyright', value: '\u00A9' },
  { name: 'Trademark', value: '\u2122' },
  { name: 'Left', value: '\u2190' },
  { name: 'Down', value: '\u2193' },
  { name: 'Up', value: '\u2191' },
  { name: 'Right', value: '\u2192' },
  { name: 'Up-right', value: '\u2197' },
  { name: 'Down-right', value: '\u2198' },
  { name: 'Delta (change)', value: '\u0394' },
  { name: 'Diameter', value: '\u00D8' },
];

/** Plain-text insert at a selection (used for table cells); returns the new text and caret. */
export function insertSymbolText(text: string, start: number, end: number, symbol: string): { text: string; caret: number } {
  const a = Math.max(0, Math.min(start, text.length));
  const b = Math.max(a, Math.min(end, text.length));
  return { text: text.slice(0, a) + symbol + text.slice(b), caret: a + symbol.length };
}
