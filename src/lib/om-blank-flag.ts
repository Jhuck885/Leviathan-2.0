/** Blank mode is opt-in per click. It must not poison other manuals. */

function sessionDocType(): string {
  if (typeof window === 'undefined') return '';
  try {
    const raw = JSON.parse(localStorage.getItem('mci_om_context') || '{}');
    return String(raw.docType || '').toUpperCase();
  } catch {
    return '';
  }
}

function isWspSession(docType?: string): boolean {
  const t = String(docType || sessionDocType()).toUpperCase();
  return t === 'WSP' || t === 'WS';
}

export function isBlankOmSession(): boolean {
  if (typeof window === 'undefined') return false;
  if (isWspSession()) return false;
  try {
    if (localStorage.getItem('mci_om_blank_mode') === '1') return true;
    const raw = localStorage.getItem('mci_om_context');
    if (!raw) return false;
    const ctx = JSON.parse(raw) as {
      blankDocument?: boolean;
      wetTemplateId?: string;
      psTemplateId?: string;
      docType?: string;
    };
    if (isWspSession(ctx.docType)) return false;
    return !!(ctx.blankDocument || ctx.wetTemplateId === 'blank' || ctx.psTemplateId === 'blank');
  } catch {
    return false;
  }
}

export function setBlankOmSession(on: boolean) {
  if (typeof window === 'undefined') return;
  try {
    if (on && !isWspSession()) {
      localStorage.setItem('mci_om_blank_mode', '1');
      return;
    }
    localStorage.removeItem('mci_om_blank_mode');
  } catch {
    /* ignore */
  }
}
