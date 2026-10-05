import { isWspDocType } from './om-template-wsp';
import { coverDocTypeCode } from './om-cover-project-number';

function truthyBlank(v: unknown): boolean {
  return v === true || v === 1 || v === '1' || v === 'true';
}

const NOT_WSP = new Set(['OMM', 'MNT', 'SOP']);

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

  const num = String(input.documentNumber || input.num || '');
  const fromNumber = coverDocTypeCode(num, null);
  if (NOT_WSP.has(fromNumber)) return false;
  if (fromNumber === 'WSP' || fromNumber === 'WS') return true;

  const dt = String(input.docType || '').toUpperCase();
  if (NOT_WSP.has(dt)) return false;
  if (isWspDocType(input.docType)) return true;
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

export function docTypeNameFor(code: string): string {
  switch (String(code || '').toUpperCase()) {
    case 'WSP':
    case 'WS':
      return 'Written Specs';
    case 'PCN':
      return 'Project Change Notification';
    case 'OMM':
      return 'O&M Manual';
    case 'MNT':
      return 'Plant Maintenance Procedure';
    case 'SOP':
      return 'Standard Operating Procedure';
    default:
      return String(code || '');
  }
}
