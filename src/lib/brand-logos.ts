/**
 * Division logos + branding for O&M headers / cover.
 *
 * LOCKED (do not re-lump):
 *   MCI–PS–…  → Flowtronex
 *   MCI–FB–…  → FloBoy
 *   MCI–CP–…  → MCI
 *   MCI–TRT–… → WET
 *
 * Strategy: settle Flowtronex (PS) O&M fully, then copy/paste rebrand per division.
 */

import { FTX_LOGO_DATA } from './ftx-logo-data';
import type { BrandingKey } from '@/domain/types';

export { FTX_LOGO_DATA };

/** Page header logo height (px) */
export const HEADER_LOGO_HEIGHT = 28;

/** Cover logo height — matches official FTX O&M cover scale */
export const COVER_LOGO_HEIGHT = 48;

/** Flowtronex table / section bar blue (from FTX O&M samples) */
export const FTX_BRAND_BLUE = '#00468B';

/** MCI red */
export const MCI_RED = '#C41230';

/** WET / treatment accent (placeholder until WET sample locked) */
export const WET_BRAND_BLUE = '#0D47A1';

/** FloBoy accent (placeholder until FloBoy sample locked) */
export const FLOBOY_BRAND_BLUE = '#2E7D32';

/**
 * Temporary wordmark SVG when an official logo embed is not yet on file.
 * Replace with permanent data URL embeds the same way as FTX_LOGO_DATA.
 */
function wordmarkDataUrl(label: string, fill: string): string {
  const text = label.replace(/[<>&"']/g, '');
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="36" viewBox="0 0 220 36">` +
    `<text x="0" y="26" font-family="Century Gothic,Arial,sans-serif" font-size="22" font-weight="700" fill="${fill}">${text}</text>` +
    `</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** Official embeds when available; wordmarks until logos are provided */
const MCI_LOGO_DATA = wordmarkDataUrl('MCI', MCI_RED);
const FLOBOY_LOGO_DATA = wordmarkDataUrl('FloBoy', FLOBOY_BRAND_BLUE);
const WET_LOGO_DATA = wordmarkDataUrl('WET', WET_BRAND_BLUE);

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
      return MCI_LOGO_DATA;
    case 'wet':
      return WET_LOGO_DATA;
    default:
      return MCI_LOGO_DATA;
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

/** Flowtronex pump-station family only — HMI pack, FTX TOC, etc. */
export function isFlowtronexProject(projectType: string): boolean {
  return (projectType || '').toUpperCase() === 'PS';
}
