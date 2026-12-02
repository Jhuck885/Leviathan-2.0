/**
 * ANSI Z535.6 signal-word colours for in-cell chips and compact editor chips.
 * The printed legend and section alerts are white three-column boxes and use
 * the original icons (src/lib/icon-danger.ts and its siblings). They do not
 * fill these colours.
 */

export const Z535_PANEL = {
  DANGER: { bg: '#C8102E', fg: '#FFFFFF', symbol: true, italic: false },
  WARNING: { bg: '#FF8200', fg: '#000000', symbol: true, italic: false },
  CAUTION: { bg: '#FFD100', fg: '#000000', symbol: true, italic: false },
  NOTE: { bg: '#0072CE', fg: '#FFFFFF', symbol: false, italic: true },
} as const;

export type Z535Level = keyof typeof Z535_PANEL;

export function isZ535Level(t: unknown): t is Z535Level {
  return t === 'DANGER' || t === 'WARNING' || t === 'CAUTION' || t === 'NOTE';
}

export function z535Panel(type: string): (typeof Z535_PANEL)[Z535Level] | null {
  return isZ535Level(type) ? Z535_PANEL[type] : null;
}

/** Inline style for an in-cell chip. Boxed legend and section alerts do not use it. */
export function z535PanelCellCss(type: string, extra = ''): string {
  const p = z535Panel(type);
  if (!p) return extra;
  const italic = p.italic ? 'font-style:italic;' : 'font-style:normal;';
  return (
    `background:${p.bg};color:${p.fg};font-weight:700;letter-spacing:0.03em;text-transform:uppercase;${italic}` +
    `print-color-adjust:exact;-webkit-print-color-adjust:exact;${extra}`
  );
}
