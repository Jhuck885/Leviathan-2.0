

import type { BrandingKey } from '@/domain/types';


export const HEADER_LOGO_HEIGHT = 34;


export const COVER_LOGO_HEIGHT = 48;


export const FTX_BRAND_BLUE = '#00468B';


export const MCI_RED = '#C41230';


export const WET_BRAND_BLUE = '#17B0E6';


export const FLOBOY_BRAND_BLUE = '#2E7D32';

function wordmarkDataUrl(label: string, fill: string): string {
  const text = label.replace(/[<>&"']/g, '');
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="36" viewBox="0 0 220 36">` +
    `<text x="0" y="26" font-family="Century Gothic,Arial,sans-serif" font-size="22" font-weight="700" fill="${fill}">${text}</text>` +
    `</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}


export const MCI_LOGO_PATH = '/branding/MCI_Primary_Red_Logo.png';


export const WET_LOGO_PATH = '/branding/WET_Primary_Logo.png';


export const FTX_LOGO_PATH = '/branding/MCI_FLOWTRONEX_Primary_Logo.png';

/** PNG brand logos that export embeds once per document (see brand-logo-embed.ts). */
export type BrandLogoKey = 'ftx' | 'wet' | 'mci';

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

/**
 * Logo src for the in-app preview: an app-relative /branding/ path (FB: an inline SVG wordmark).
 * Export replaces the PNG paths with one embedded copy per document (embedBrandLogos).
 */
export function brandLogoDataUrl(projectType: string): string {
  switch (brandingFromProjectType(projectType)) {
    case 'flowtronex':
      return FTX_LOGO_PATH;
    case 'floboy':
      return FLOBOY_LOGO_DATA;
    case 'wet':
      return WET_LOGO_PATH;
    case 'mci':
    default:
      return MCI_LOGO_PATH;
  }
}

/** Which embedded PNG a division's logo uses; null for FB (its wordmark is already inline). */
export function brandLogoKey(projectType: string): BrandLogoKey | null {
  switch (brandingFromProjectType(projectType)) {
    case 'flowtronex':
      return 'ftx';
    case 'floboy':
      return null;
    case 'wet':
      return 'wet';
    case 'mci':
    default:
      return 'mci';
  }
}

/** class attribute value for a brand logo <img>; export keys off om-brand-logo-<key>. */
export function brandLogoClass(projectType: string): string {
  const key = brandLogoKey(projectType);
  return key ? `om-brand-logo om-brand-logo-${key}` : 'om-brand-logo';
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
