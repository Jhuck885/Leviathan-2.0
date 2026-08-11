/**
 * Division logos + branding for O&M headers / cover.
 *
 * LOCKED (do not re-lump):
 *   MCI–PS–…  → Flowtronex
 *   MCI–FB–…  → FloBoy
 *   MCI–CP–…  → MCI
 *   MCI–TRT–… → WET
 *
 * WET primary (locked 2026-08-11):
 *   Pantone 306 C (Solid Coated)
 *   HEX #17B0E6 · RGB 20,177,231 · CMYK 75,0,1,0
 *   Logo: public/branding/MCI_WET_Primary_Logo.png (also data-URL fallback)
 */

import { FTX_LOGO_DATA } from './ftx-logo-data';
import { WET_LOGO_DATA } from './wet-logo-data';
import type { BrandingKey } from '@/domain/types';

export { FTX_LOGO_DATA, WET_LOGO_DATA };

/** Page header logo height (px) — Flowtronex + WET + MCI auth headers */
export const HEADER_LOGO_HEIGHT = 28;

/** Cover logo height — matches official FTX O&M cover scale */
export const COVER_LOGO_HEIGHT = 48;

/** Flowtronex table / section bar blue (from FTX O&M samples) */
export const FTX_BRAND_BLUE = '#00468B';

/** MCI red */
export const MCI_RED = '#C41230';

/** WET primary — Pantone 306 C (table headers, major section titles, hyperlinks) */
export const WET_BRAND_BLUE = '#17B0E6';

/** FloBoy accent (placeholder until FloBoy sample locked) */
export const FLOBOY_BRAND_BLUE = '#2E7D32';

function wordmarkDataUrl(label: string, fill: string): string {
  const text = label.replace(/[<>&"']/g, '');
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="36" viewBox="0 0 220 36">` +
    `<text x="0" y="26" font-family="Century Gothic,Arial,sans-serif" font-size="22" font-weight="700" fill="${fill}">${text}</text>` +
    `</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** Public path for official MCI mark (login / CP branding) */
export const MCI_LOGO_PATH = '/branding/MCI_Primary_Red_Logo.png';

/** Public path for official WET mark (also available as WET_LOGO_DATA data URL) */
export const WET_LOGO_PATH = '/branding/MCI_WET_Primary_Logo.png';

const FLOBOY_LOGO_DATA = wordmarkDataUrl('FloBoy', FLOBOY_BRAND_BLUE);

export function brandingFromProjectType(projectType: string): BrandingKey {
  switch ((projectType || '').toUpperCase()) {
    case 'PS':
      return 'flowtronex';
    case 'FB':
      return 'floboy';
    case 'CP':
      return 'mci';
    case 'TRT':
      return 'wet';
    default:
      return 'mci';
  }
}

export function brandLogoDataUrl(projectType: string): string {
  switch (brandingFromProjectType(projectType)) {
    case 'flowtronex':
      return FTX_LOGO_DATA;
    case 'floboy':
      return FLOBOY_LOGO_DATA;
    case 'mci':
      return MCI_LOGO_PATH;
    case 'wet':
      // Prefer embedded data URL so PDF/print works without a missing public file
      return WET_LOGO_DATA || WET_LOGO_PATH;
    default:
      return MCI_LOGO_PATH;
  }
}

export function brandTableBlue(projectType: string): string {
  switch (brandingFromProjectType(projectType)) {
    case 'flowtronex':
      return FTX_BRAND_BLUE;
    case 'floboy':
      return FLOBOY_BRAND_BLUE;
    case 'wet':
      return WET_BRAND_BLUE;
    case 'mci':
    default:
      return MCI_RED;
  }
}

export function isFlowtronexProject(projectType: string): boolean {
  return (projectType || '').toUpperCase() === 'PS';
}

export function isWetProject(projectType: string): boolean {
  return (projectType || '').toUpperCase() === 'TRT';
}
