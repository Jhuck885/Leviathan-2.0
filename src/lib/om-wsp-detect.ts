import { isWspDocType } from './om-template-wsp';

function truthyBlank(v: unknown): boolean {
  return v === true || v === 1 || v === '1' || v === 'true';
}

export function looksLikeWrittenSpec(input?: {
  docType?: string | null;
  documentNumber?: string | null;
  num?: string | null;
  description?: string | null;
  desc?: string | null;
  blankDocument?: unknown;
} | null): boolean {
  if (!input) return false;
  if (truthyBlank(input.blankDocument)) return false;
  const dt = String(input.docType || '').toUpperCase();
  if (dt === 'OMM' || dt === 'MNT' || dt === 'SOP') return false;
  if (isWspDocType(input.docType)) return true;
  const num = String(input.documentNumber || input.num || '');
  if (/(?:-|\u2013|\u2014)(OMM|MNT|SOP)(?:-|\u2013|\u2014)/i.test(num)) return false;
  if (/(?:-|\u2013|\u2014)WSP(?:-|\u2013|\u2014)/i.test(num)) return true;
  return false;
}

export function sessionLooksLikeWrittenSpec(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = JSON.parse(localStorage.getItem('mci_om_context') || '{}');
    return looksLikeWrittenSpec(raw);
  } catch {
    return false;
  }
}
