import { projectTypeFromDocumentNumber } from './om-cover-panel-brand';
import { coverDocTypeCode } from './om-cover-project-number';
import { docTypeNameFor } from './om-wsp-detect';

const KEY = 'mci_om_context';

export function syncStoredDivisionFromDocumentNumber(documentNumber: string): void {
  if (typeof window === 'undefined') return;
  const type = projectTypeFromDocumentNumber(documentNumber);
  const kind = coverDocTypeCode(documentNumber, null);
  try {
    const raw = window.localStorage.getItem(KEY);
    const obj = raw ? JSON.parse(raw) : {};
    if (!obj || typeof obj !== 'object') return;
    let dirty = false;
    if (type && obj.projectType !== type) {
      obj.projectType = type;
      dirty = true;
    }
    if (documentNumber && obj.documentNumber !== documentNumber) {
      obj.documentNumber = documentNumber;
      dirty = true;
    }
    if (kind && String(obj.docType || '').toUpperCase() !== kind) {
      obj.docType = kind;
      obj.docTypeName = docTypeNameFor(kind);
      dirty = true;
    }
    if (kind && kind !== 'WSP' && kind !== 'WS') {
      delete obj.wspTemplateId;
      if (kind === 'OMM' && type === 'CP') {
        obj.blankDocument = '1';
        obj.psTemplateId = undefined;
      }
      dirty = true;
    }
    if (type === 'PS') delete obj.wetTemplateId;
    if (dirty) window.localStorage.setItem(KEY, JSON.stringify(obj));
  } catch {
    /* ignore quota / parse */
  }
}
