/**
 * Division logos for O&M headers / cover.
 *
 * STRATEGY (2026-08):
 * - Settle Flowtronex (PS / FB / CP) completely first.
 * - WET / other divisions: copy this module + front-matter styles and rebrand.
 */

import { FTX_LOGO_DATA } from './ftx-logo-data';

export { FTX_LOGO_DATA };

/** Until WET branch is cut, fall back to FTX so TRT still renders a logo */
export const WET_LOGO_DATA = FTX_LOGO_DATA;

/** Page header logo height (px) */
export const HEADER_LOGO_HEIGHT = 28;

/** Cover logo height — matches official FTX O&M cover scale */
export const COVER_LOGO_HEIGHT = 48;

/** Flowtronex table / section bar blue (from FTX O&M samples) */
export const FTX_BRAND_BLUE = '#00468B';

/** MCI red */
export const MCI_RED = '#C41230';

export function brandLogoDataUrl(projectType: string): string {
  // FTX-first: PS, FB, CP, and any unknown → Flowtronex
  // TRT will switch when WET branding is branched
  if (projectType === 'TRT') return WET_LOGO_DATA;
  return FTX_LOGO_DATA;
}

export function isFlowtronexProject(projectType: string): boolean {
  const t = (projectType || '').toUpperCase();
  return t === 'PS' || t === 'FB' || t === 'CP' || t === 'FTX';
}
