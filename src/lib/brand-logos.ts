/** Division logos for O&M headers / cover — data URLs for reliable PDF export */
import { FTX_LOGO_0 } from './ftx-logo-0';
import { FTX_LOGO_1 } from './ftx-logo-1';

export const FTX_LOGO_DATA = 'data:image/png;base64,' + FTX_LOGO_0 + FTX_LOGO_1;

/** WET uses same height; swap asset when WET logo module is added */
export const WET_LOGO_DATA = FTX_LOGO_DATA;

/** Display height in document header (px) */
export const HEADER_LOGO_HEIGHT = 22;

/** Cover logo slightly larger */
export const COVER_LOGO_HEIGHT = 36;

export function brandLogoDataUrl(projectType: string): string {
  if (projectType === 'TRT') return WET_LOGO_DATA;
  return FTX_LOGO_DATA; // PS, CP, FB → Flowtronex family
}
