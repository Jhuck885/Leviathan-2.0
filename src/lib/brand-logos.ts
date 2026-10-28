

import { FTX_LOGO_DATA } from './ftx-logo-data';
import { WET_LOGO_DATA } from './wet-logo-data';
import type { BrandingKey } from '@/domain/types';

export { FTX_LOGO_DATA, WET_LOGO_DATA };


export const HEADER_LOGO_HEIGHT = 34;


export const COVER_LOGO_HEIGHT = 48;


export const FTX_BRAND_BLUE = '#00468B';


export const MCI_RED = '#C41230';


export const WET_BRAND_BLUE = '#17B0E6';

/** WET deep blue: WET table header fills and teal-text replacements (headings, level-1 TOC, links). */
export const WET_DEEP_BLUE = '#1F58A5';

/** WET teal for level 1 headings (e.g. "1.0 Purpose"): RGB 20, 177, 231. */
export const WET_HEADING_TEAL = '#14B1E7';

/** WET branding gray for the running header and footer rules: RGB 177, 179, 179. */
export const WET_RULE_GRAY = '#B1B3B3';

/** Running header rule of the other brands: 1px (0.75pt) light gray. */
export const PAGE_RULE = '1px solid #ccc';

/** WET running header and footer rule: the same 1px as the old rule, in branding gray. */
export const WET_PAGE_RULE = `1px solid ${WET_RULE_GRAY}`;


/** @deprecated FloBoy print uses FTX_BRAND_BLUE (VERT 2026-10-28 / designer rev2.2). Kept as alias so older imports resolve. */
export const FLOBOY_BRAND_BLUE = FTX_BRAND_BLUE;

function wordmarkDataUrl(label: string, fill: string): string {
  const text = label.replace(/[<>&"']/g, '');
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="36" viewBox="0 0 220 36">` +
    `<text x="0" y="26" font-family="Century Gothic,Arial,sans-serif" font-size="22" font-weight="700" fill="${fill}">${text}</text>` +
    `</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}


export const MCI_LOGO_PATH = '/branding/MCI_Primary_Red_Logo.png';


export const WET_LOGO_PATH = '/branding/WET_Primary_Logo_2026.png';

/** WET running header: the 2026 mark without the "A brand of Motor Controls Inc." line, which is unreadable at 34px. */
export const WET_HEADER_LOGO_PATH = '/branding/WET_Primary_Logo_2026_header.png';

/** Slot for the official FloBoy primary PNG once VERT/Designer supply it. Wordmark stays until then. */
export const FLOBOY_LOGO_PATH = '/branding/MCI_FLOBOY_Primary_Logo.png';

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
      return WET_LOGO_DATA || WET_LOGO_PATH;
    default:
      return MCI_LOGO_PATH;
  }
}

export function brandHeaderLogoDataUrl(projectType: string): string {
  return brandingFromProjectType(projectType) === 'wet' ? WET_HEADER_LOGO_PATH : brandLogoDataUrl(projectType);
}

export function brandTableBlue(projectType: string): string {
  switch (brandingFromProjectType(projectType)) {
    case 'flowtronex':
      return FTX_BRAND_BLUE;
    case 'floboy':
      // Designer rev2.2 / VERT: FloBoy print accents = Flowtronex blue (no separate FB token).
      return FTX_BRAND_BLUE;
    case 'wet':
      return WET_DEEP_BLUE;
    case 'mci':
    default:
      return MCI_RED;
  }
}

/** Level 1 heading color: WET teal for WET; every other brand keeps its table blue. */
export function brandHeadingColor(projectType: string): string {
  return brandingFromProjectType(projectType) === 'wet' ? WET_HEADING_TEAL : brandTableBlue(projectType);
}

/** Running page header rule (CSS border). WET also prints it as a footer rule (see buildPrintCss). */
export function brandPageRule(projectType: string): string {
  return brandingFromProjectType(projectType) === 'wet' ? WET_PAGE_RULE : PAGE_RULE;
}

/** Non-text accent (rules, frames). WET keeps its teal here; every other brand uses its table blue. */
export function brandAccentColor(projectType: string): string {
  return brandingFromProjectType(projectType) === 'wet' ? WET_BRAND_BLUE : brandTableBlue(projectType);
}

export function isFlowtronexProject(projectType: string): boolean {
  return (projectType || '').toUpperCase() === 'PS';
}

export function isWetProject(projectType: string): boolean {
  return (projectType || '').toUpperCase() === 'TRT';
}
