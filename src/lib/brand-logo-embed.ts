import type { BrandLogoKey } from './brand-logos';

/** 1×1 transparent GIF: the per-image src once the logo comes from the single CSS rule. */
export const BLANK_IMG_SRC = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

const LOGO_IMG = /<img\b[^>]*\bclass="om-brand-logo om-brand-logo-(ftx|wet|mci)"[^>]*>/g;

async function loadLogoData(): Promise<Record<BrandLogoKey, string>> {
  // Loaded only at export time, so the ~145 KB of base64 stays out of the page bundles.
  const [ftx, wet, mci] = await Promise.all([
    import('./ftx-logo-data'),
    import('./wet-logo-data'),
    import('./mci-logo-png-data'),
  ]);
  return { ftx: ftx.FTX_LOGO_DATA, wet: wet.WET_LOGO_DATA, mci: mci.MCI_LOGO_PNG_DATA };
}

/**
 * Makes export HTML self-contained: every brand logo <img> (cover and page headers) gets a tiny
 * blank src, and one <style> rule per brand used supplies the PNG once per document via
 * `content: url(data:…)`. No /branding/ path is left for these images.
 */
export async function embedBrandLogos(html: string): Promise<string> {
  const used = new Set<BrandLogoKey>();
  html.replace(LOGO_IMG, (tag, key: BrandLogoKey) => {
    used.add(key);
    return tag;
  });
  if (!used.size) return html;
  const data = await loadLogoData();
  const body = html.replace(LOGO_IMG, (tag) => tag.replace(/\bsrc="[^"]*"/, `src="${BLANK_IMG_SRC}"`));
  const css = [...used].map((k) => `img.om-brand-logo-${k}{content:url("${data[k]}");}`).join('');
  return `<style class="om-brand-logo-css">${css}</style>${body}`;
}
