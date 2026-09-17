import { isWspDocType } from './om-template-wsp';

/** Doc-type token in MCI–TYPE–NO–CLIENT–DESC–MNT–REV. */
const MNT_TOKEN = /(?:-|–|—)MNT(?:-|–|—)/i;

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
}): string {
  const dt = String(opts?.docType || '').toUpperCase();
  const num = String(opts?.documentNumber || '').toUpperCase();
  if (isWspDocType(dt) || /(?:-|–|—)WSP(?:-|–|—)/.test(num) || /-WSP-/.test(num)) {
    return 'WRITTEN SPECIFICATIONS';
  }
  if (isMntDocType(dt, num)) {
    return 'PLANT MAINTENANCE PROCEDURE';
  }
  return 'OPERATION AND MAINTENANCE MANUAL';
}
