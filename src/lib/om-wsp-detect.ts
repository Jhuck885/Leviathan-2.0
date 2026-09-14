import { isWspDocType } from './om-template-wsp';

export function looksLikeWrittenSpec(input?: {
  docType?: string | null;
  documentNumber?: string | null;
  num?: string | null;
  description?: string | null;
  desc?: string | null;
} | null): boolean {
  if (!input) return false;
  if (isWspDocType(input.docType)) return true;
  const num = String(input.documentNumber || input.num || '');
  if (/WSP/i.test(num)) return true;
  const desc = String(input.description || input.desc || '');
  if (/written\s*spec/i.test(desc)) return true;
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
