

import { FTX_LOGO_DATA } from './ftx-logo-data';
import { WET_LOGO_DATA } from './wet-logo-data';
import type { BrandingKey } from '@/domain/types';

export { FTX_LOGO_DATA, WET_LOGO_DATA };


export const HEADER_LOGO_HEIGHT = 34;


/** Running-header document number size. Every O&M builder and book type, builder HTML and print CSS. */
export const HEADER_DOC_NUMBER_PT = 11;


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


/** @deprecated FloBoy print uses FTX_BRAND_BLUE. Kept as alias so older imports resolve. */
export const FLOBOY_BRAND_BLUE = FTX_BRAND_BLUE;

export const MCI_LOGO_PATH = '/branding/MCI_Primary_Red_Logo.png';


export const WET_LOGO_PATH = '/branding/WET_Primary_Logo_2026.png';

/** WET running header: the 2026 mark without the "A brand of Motor Controls Inc." line, which is unreadable at 34px. */
export const WET_HEADER_LOGO_PATH = '/branding/WET_Primary_Logo_2026_header.png';

/** Official FloBoy Cortex primary mark. Own dark green; not recolored. */
export const FLOBOY_LOGO_PATH = '/branding/MCI_FLOBOY_Primary_Logo.png';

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
      return FLOBOY_LOGO_PATH;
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

/**
 * The brand whose colours a project type prints in. FloBoy prints in the Flowtronex colours (only the
 * logo differs), so every colour below reads this, never the logo brand.
 */
export function colourBranding(projectType: string): BrandingKey {
  const b = brandingFromProjectType(projectType);
  return b === 'floboy' ? 'flowtronex' : b;
}

export function brandTableBlue(projectType: string): string {
  switch (colourBranding(projectType)) {
    case 'flowtronex':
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
  return colourBranding(projectType) === 'wet' ? WET_HEADING_TEAL : brandTableBlue(projectType);
}

/** Running page header rule (CSS border). WET also prints it as a footer rule (see buildPrintCss). */
export function brandPageRule(projectType: string): string {
  return colourBranding(projectType) === 'wet' ? WET_PAGE_RULE : PAGE_RULE;
}

/** Non-text accent (rules, frames). WET keeps its teal here; every other brand uses its table blue. */
export function brandAccentColor(projectType: string): string {
  return colourBranding(projectType) === 'wet' ? WET_BRAND_BLUE : brandTableBlue(projectType);
}

/** Editor link colour override (--om-link-color): WET deep blue for WET; none (the #00468B default) otherwise. */
export function brandEditorLinkColor(projectType: string): string | undefined {
  return colourBranding(projectType) === 'wet' ? WET_DEEP_BLUE : undefined;
}

/** Text-only PDF fallback colours: WET's link and heading colours; the writer's defaults otherwise. */
export function brandPdfTextColors(projectType: string): { linkColor?: string; headingColor?: string } {
  return colourBranding(projectType) === 'wet'
    ? { linkColor: WET_DEEP_BLUE, headingColor: brandHeadingColor(projectType) }
    : {};
}

export function isFlowtronexProject(projectType: string): boolean {
  return (projectType || '').toUpperCase() === 'PS';
}

export function isWetProject(projectType: string): boolean {
  return (projectType || '').toUpperCase() === 'TRT';
}
