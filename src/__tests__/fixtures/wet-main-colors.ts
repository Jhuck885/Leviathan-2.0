import { WET_BRAND_BLUE, WET_DEEP_BLUE } from '@/lib/brand-logos';

/**
 * Main printed WET table headers, headings, level-1 TOC entries and links in the teal; they now print in
 * WET deep blue. The byte-identity pins hash main's output, so map the deep blue back to the teal first:
 * everything else must still match main byte for byte. Flowtronex output never contains the deep blue.
 */
export function asMainWetColors(html: string): string {
  return html.split(WET_DEEP_BLUE).join(WET_BRAND_BLUE).split('rgb(31, 88, 165)').join('rgb(23, 176, 230)');
}
