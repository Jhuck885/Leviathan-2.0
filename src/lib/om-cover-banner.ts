
const MNT_TOKEN = /(?:-|\u2013|\u2014)MNT(?:-|\u2013|\u2014)/i;

export const DEFAULT_COVER_BANNER = 'TITLE';

export function isMntDocType(
  docType?: string | null,
  documentNumber?: string | null
): boolean {
  const dt = String(docType || '').toUpperCase().trim();
  const num = String(documentNumber || '').toUpperCase();
  if (dt === 'MNT') return true;
  if (MNT_TOKEN.test(num) || /-MNT-/.test(num)) return true;
  return false;
}


export function coverBannerText(opts?: {
  docType?: string | null;
  documentNumber?: string | null;
  bannerTitle?: string | null;
}): string {
  const typed = String(opts?.bannerTitle ?? '').trim();
  if (typed) return typed;
  return DEFAULT_COVER_BANNER;
}
