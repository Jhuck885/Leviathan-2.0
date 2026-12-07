import { projectTypeFromDocumentNumber } from './om-cover-panel-brand';
import { coverDocTypeCode } from './om-cover-project-number';
import { docTypeNameFor } from './om-wsp-detect';
import { lockSession } from './om-division-lock';

const KEY = 'mci_om_context';

export function syncStoredDivisionFromDocumentNumber(documentNumber: string): void {
  if (typeof window === 'undefined') return;
  const type = projectTypeFromDocumentNumber(documentNumber);
  const kind = coverDocTypeCode(documentNumber, null);
  try {
    const raw = window.localStorage.getItem(KEY);
    const obj = raw ? JSON.parse(raw) : {};
    if (!obj || typeof obj !== 'object') return;
    const locked = lockSession({
      projectType: obj.projectType || type,
      documentNumber,
      docType: kind || obj.docType,
      wetTemplateId: obj.wetTemplateId,
      psTemplateId: obj.psTemplateId,
      wspTemplateId: obj.wspTemplateId,
      blankDocument: obj.blankDocument,
      // An exact copy keeps the stored division and template ids. Without this, a TRT number
      // rewrites a PS outline to the default WET template and leaves sourceOutline sitting on it.
      sourceOutline: obj.sourceOutline,
    });
    let dirty = false;
    if (obj.projectType !== locked.division) {
      obj.projectType = locked.division;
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
    const nextWet = locked.wetTemplateId;
    const nextPs = locked.psTemplateId;
    const nextWsp = locked.wspTemplateId;
    if (obj.wetTemplateId !== nextWet) {
      if (nextWet) obj.wetTemplateId = nextWet;
      else delete obj.wetTemplateId;
      dirty = true;
    }
    if (obj.psTemplateId !== nextPs) {
      if (nextPs) obj.psTemplateId = nextPs;
      else delete obj.psTemplateId;
      dirty = true;
    }
    if (obj.wspTemplateId !== nextWsp) {
      if (nextWsp) obj.wspTemplateId = nextWsp;
      else delete obj.wspTemplateId;
      dirty = true;
    }
    if (locked.blank) obj.blankDocument = '1';
    else delete obj.blankDocument;
    if (dirty) window.localStorage.setItem(KEY, JSON.stringify(obj));
  } catch {
    
  }
}
