import { projectTypeFromDocumentNumber } from './om-cover-panel-brand';

const KEY = 'mci_om_context';

export function syncStoredDivisionFromDocumentNumber(documentNumber: string): void {
  if (typeof window === 'undefined') return;
  const type = projectTypeFromDocumentNumber(documentNumber);
  if (!type) return;
  try {
    const raw = window.localStorage.getItem(KEY);
    const obj = raw ? JSON.parse(raw) : {};
    if (!obj || typeof obj !== 'object') return;
    if (obj.projectType === type && obj.documentNumber === documentNumber) return;
    obj.projectType = type;
    obj.documentNumber = documentNumber || obj.documentNumber;
    if (type === 'PS') delete obj.wetTemplateId;
    window.localStorage.setItem(KEY, JSON.stringify(obj));
  } catch {
    /* ignore quota / parse */
  }
}
