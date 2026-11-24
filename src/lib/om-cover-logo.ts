import { brandHeaderLogoDataUrl, brandLogoDataUrl } from './brand-logos';
import { checkImageSrc } from './om-image-src';

/** The cover fields the logo reads: an optional per-book upload and the size %. */
type LogoCover = { logoDataUrl?: string; logoWidthPercent?: number };

export type CoverLogo = {
  /** The <img> source: the book's upload, or the brand default when there is none. */
  src: string;
  /** true when the book has its own logo (Remove is offered). */
  uploaded: boolean;
  /** true when a stored upload cannot be shown; src is '' then. */
  broken: boolean;
};

/**
 * Which logo the cover shows, for the builder control and print alike. No upload (absent or '')
 * is the brand default for the book's resolved brand, exactly as before uploads existed.
 */
export function coverLogoSrc(cover: LogoCover | null | undefined, brandType: string): CoverLogo {
  const raw = String(cover?.logoDataUrl || '');
  if (!raw) return { src: brandLogoDataUrl(brandType), uploaded: false, broken: false };
  const check = checkImageSrc(raw);
  return check.ok ? { src: check.src, uploaded: true, broken: false } : { src: '', uploaded: true, broken: true };
}

/**
 * The running header's logo: the same choice as the cover. A book with its own logo shows it in every
 * header; a broken one shows no header logo rather than a different one. With no upload the brand
 * default prints, as before (WET uses its header cut of the same mark).
 */
export function headerLogoSrc(cover: LogoCover | null | undefined, brandType: string): CoverLogo {
  const logo = coverLogoSrc(cover, brandType);
  return logo.uploaded ? logo : { ...logo, src: brandHeaderLogoDataUrl(brandType) };
}

/** Replace: the book's own cover logo. The size % stays as it is. */
export function withCoverLogo<T extends LogoCover>(cover: T, dataUrl: string): T {
  return { ...cover, logoDataUrl: dataUrl };
}

/**
 * Remove: back to the brand default. Stored as '' (not deleted) so merging with an older copy
 * that still holds the upload cannot bring it back. The size % stays as it is.
 */
export function withoutCoverLogo<T extends LogoCover>(cover: T): T {
  return { ...cover, logoDataUrl: '' };
}
