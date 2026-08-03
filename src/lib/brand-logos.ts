/** Division logos for O&M headers / cover */

/** Official MCI + Flowtronex primary logo */
export const FTX_LOGO_DATA =
  'https://litter.catbox.moe/as8fvz.png';

/** Official WET primary logo */
export const WET_LOGO_DATA =
  'https://litter.catbox.moe/a42joj.png';

/** Display height in document header (px) */
export const HEADER_LOGO_HEIGHT = 28;

/** Cover logo — match official O&M cover scale */
export const COVER_LOGO_HEIGHT = 52;

export function brandLogoDataUrl(projectType: string): string {
  if (projectType === 'TRT') return WET_LOGO_DATA;
  return FTX_LOGO_DATA; // PS, CP, FB → Flowtronex family
}
