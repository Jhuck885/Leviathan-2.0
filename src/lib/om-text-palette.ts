import { FLOBOY_BRAND_BLUE, FTX_BRAND_BLUE, MCI_RED, WET_DEEP_BLUE } from './brand-logos';
import { normalizeHex } from './om-rich-text';

/** A brand's preset text colours for the font colour picker (one colour system per manual). */
export type TextSwatch = { name: string; hex: string };
export type TextPaletteBrand = 'wet' | 'flowtronex' | 'mci' | 'floboy';

const INK: TextSwatch = { name: 'Ink', hex: '#111820' };
const RED: TextSwatch = { name: 'Red', hex: '#8B1A2B' };
const COOL_GRAY: TextSwatch = { name: 'Cool gray', hex: '#B2B4B3' };

export const TEXT_PALETTES: Record<TextPaletteBrand, TextSwatch[]> = {
  wet: [INK, { name: 'Teal', hex: '#17B0E6' }, { name: 'Deep blue', hex: '#1F58A5' }, RED, COOL_GRAY],
  flowtronex: [INK, { name: 'Royal blue', hex: '#00468B' }, { name: 'Navy', hex: '#002D5B' }, RED, COOL_GRAY],
  mci: [INK, { name: 'MCI red', hex: '#C41230' }],
  floboy: [INK, { name: 'FloBoy green', hex: '#2E7D32' }],
};

/** The brand of a table from its header fill (tableHeaderBlue of the project type). */
export function paletteBrandForTableBlue(headerBlue: string): TextPaletteBrand {
  switch ((normalizeHex(headerBlue) || '').toUpperCase()) {
    case WET_DEEP_BLUE.toUpperCase():
      return 'wet';
    case FTX_BRAND_BLUE.toUpperCase():
      return 'flowtronex';
    case FLOBOY_BRAND_BLUE.toUpperCase():
      return 'floboy';
    case MCI_RED.toUpperCase():
    default:
      return 'mci';
  }
}

function luminance(hex: string): number {
  const h = (normalizeHex(hex) || '#000000').slice(1);
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6);
  const [r, g, b] = [0, 2, 4].map((i) => {
    const v = parseInt(full.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio of a text colour on white. */
export function contrastOnWhite(hex: string): number {
  return 1.05 / (luminance(hex) + 0.05);
}

/** Under 4.5:1 on white: fails AA for text. */
export function isLowContrast(hex: string): boolean {
  return contrastOnWhite(hex) < 4.5;
}

/** "2.8:1", rounded down so a colour just under 4.5 never reads as 4.5. */
export function contrastLabel(hex: string): string {
  return `${(Math.floor(contrastOnWhite(hex) * 10) / 10).toFixed(1)}:1`;
}

/** The swatch name for a colour in this brand's palette, else its hex. */
export function textColorName(hex: string | null | undefined, brand: TextPaletteBrand): string {
  if (!hex) return 'Default';
  const ok = (normalizeHex(hex) || hex).toUpperCase();
  return TEXT_PALETTES[brand].find((s) => s.hex.toUpperCase() === ok)?.name || ok;
}
