/** Blank mode is opt-in per click. It must not poison other manuals. */

import { coverDocTypeCode } from './om-cover-project-number';
import { looksLikeWrittenSpec } from './om-wsp-detect';
import { isCpVmsTemplate } from './om-cp-templates';

function sessionCtx(): {
  docType?: string;
  documentNumber?: string;
  projectType?: string;
  blankDocument?: unknown;
  wetTemplateId?: string;
  psTemplateId?: string;
} {
  if (typeof window === 'undefined') return {};
  try {
    return JSON.parse(localStorage.getItem('mci_om_context') || '{}') || {};
  } catch {
    return {};
  }
}

function isWspSession(): boolean {
  const ctx = sessionCtx();
  return looksLikeWrittenSpec({
    docType: ctx.docType,
    documentNumber: ctx.documentNumber,
    blankDocument: ctx.blankDocument,
  });
}

export function isBlankOmSession(): boolean {
  if (typeof window === 'undefined') return false;
  if (isWspSession()) return false;
  try {
    const ctx = sessionCtx();
    const kind = coverDocTypeCode(String(ctx.documentNumber || ''), ctx.docType);
    const type = String(ctx.projectType || '').toUpperCase();
    if (isCpVmsTemplate(ctx.psTemplateId)) return false;
    if (type === 'CP' && kind === 'OMM' && ctx.psTemplateId !== 'blank') return false;
    if (localStorage.getItem('mci_om_blank_mode') === '1') {
      if (type === 'CP' && kind === 'OMM' && ctx.psTemplateId !== 'blank') return false;
      return true;
    }
    if (ctx.psTemplateId === 'blank' || ctx.wetTemplateId === 'blank') return true;
    if (kind === 'OMM' && (ctx.blankDocument === true || ctx.blankDocument === '1' || ctx.blankDocument === 'true')) {
      if (type === 'CP') return ctx.psTemplateId === 'blank';
      return true;
    }
    return !!ctx.blankDocument;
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
