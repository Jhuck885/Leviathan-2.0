/** Doc-type token in MCI–TYPE–NO–CLIENT–DESC–MNT–REV. */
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

/** Printed cover banner. Writer types this. Do not infer from doc type. */
export function coverBannerText(opts?: {
  docType?: string | null;
  documentNumber?: string | null;
  bannerTitle?: string | null;
}): string {
  const typed = String(opts?.bannerTitle ?? '').trim();
  if (typed) return typed;
  return DEFAULT_COVER_BANNER;
}
