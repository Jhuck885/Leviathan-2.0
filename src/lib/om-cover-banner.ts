import { isWspDocType } from './om-template-wsp';

export function coverBannerText(opts?: {
  docType?: string | null;
  documentNumber?: string | null;
}): string {
  const dt = String(opts?.docType || '').toUpperCase();
  const num = String(opts?.documentNumber || '').toUpperCase();
  if (isWspDocType(dt) || /(?:-|\u2013|\u2014)WSP(?:-|\u2013|\u2014)/.test(num) || /-WSP-/.test(num)) {
    return 'WRITTEN SPECIFICATIONS';
  }
  if (dt === 'MNT' || /FILTER\s+MAINTENANCE/.test(num)) {
    return 'FILTER MAINTENANCE MANUAL';
  }
  return 'OPERATION AND MAINTENANCE MANUAL';
}
