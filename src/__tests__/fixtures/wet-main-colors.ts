import { PAGE_RULE, WET_BRAND_BLUE, WET_DEEP_BLUE, WET_HEADING_TEAL, WET_PAGE_RULE } from '@/lib/brand-logos';

/** The CSS buildPrintCss appends for WET only (teal headings, footer rule margin box). */
const WET_PRINT_CSS =
  /\n {2}h2\.om-major-heading, \.om-major-heading, h2\.om-major-heading strong, \.om-major-heading strong \{ color: #14B1E7 !important; \}\n {2}@page \{ @bottom-center \{[^\n]*\} \}\n {2}@page :first \{ @bottom-center \{ content: none; \} \}\n/g;

/**
 * WET level 1 headings now print in WET teal and the running header rule is 1pt #B1B3B3 (with a footer
 * rule in the print CSS). Map those back to main 0a7d02a (headings deep blue, rule 1px #ccc, no extra
 * print CSS): everything else must still match main byte for byte. Other brands never contain them.
 */
export function asMainWetStyle(html: string): string {
  return html
    .replace(WET_PRINT_CSS, '')
    .split(WET_PAGE_RULE)
    .join(PAGE_RULE)
    .split(WET_HEADING_TEAL)
    .join(WET_DEEP_BLUE)
    .split('rgb(20, 177, 231)')
    .join('rgb(31, 88, 165)');
}

/**
 * Main printed WET table headers, headings, level-1 TOC entries and links in the teal; they now print in
 * WET deep blue. The byte-identity pins hash main's output, so map the deep blue back to the teal first:
 * everything else must still match main byte for byte. Flowtronex output never contains the deep blue.
 */
export function asMainWetColors(html: string): string {
  return asMainWetStyle(html).split(WET_DEEP_BLUE).join(WET_BRAND_BLUE).split('rgb(31, 88, 165)').join('rgb(23, 176, 230)');
}
