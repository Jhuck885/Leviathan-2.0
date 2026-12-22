import { omBuilderHref } from './om-draft-boot';
import { setBlankOmSession } from './om-blank-flag';
import { launchContext } from './om-open-context';

export type OmOpenCtx = {
  documentNumber: string;
  projectType: string;
  projectNumber?: string;
  client?: string;
  description?: string;
  docType?: string;
  docTypeName?: string;
  revision?: string;
  revisionLabel?: string;
  wetTemplateId?: string;
  psTemplateId?: string;
  wspTemplateId?: string;
  blankDocument?: boolean;
  /** Label only, for an unnumbered manual. */
  manualStatus?: 'Master' | 'Working';
};

export function openOmSession(ctx: OmOpenCtx, opts?: { blank?: boolean }) {
  const documentNumber = String(ctx.documentNumber || '').trim();
  if (!documentNumber) {
    alert('Generate a document number first.');
    return;
  }

  const projectType = String(ctx.projectType || '').toUpperCase();
  const docType = String(ctx.docType || '').toUpperCase();
  const isWsp = docType === 'WSP' || docType === 'WS';
  const blank =
    !!opts?.blank ||
    ctx.blankDocument === true ||
    (!isWsp && ctx.wetTemplateId === 'blank') ||
    (!isWsp && ctx.psTemplateId === 'blank') ||
    (isWsp && ctx.wspTemplateId === 'wsp-blank');

  const next: Record<string, unknown> = {
    ...ctx,
    documentNumber,
    num: documentNumber,
    blankDocument: blank,
  };
  if (blank && !isWsp && projectType === 'TRT') next.wetTemplateId = 'blank';
  if (blank && !isWsp && (projectType === 'PS' || projectType === 'FB')) next.psTemplateId = 'blank';
  if (blank && !isWsp && projectType === 'CP') next.psTemplateId = 'blank';
  if (!blank) {
    delete next.blankDocument;
    if (next.wetTemplateId === 'blank') delete next.wetTemplateId;
    if (next.psTemplateId === 'blank') delete next.psTemplateId;
  }

  if (!isWsp) setBlankOmSession(blank);
  else setBlankOmSession(false);

  try {
    localStorage.setItem('mci_om_context', JSON.stringify(launchContext(documentNumber, next, localStorage)));
    localStorage.setItem('mci_om_load_from_server', documentNumber);
  } catch {
    
  }

  window.location.assign(omBuilderHref(documentNumber));
}

export function closeOmSession() {
  try {
    localStorage.removeItem('mci_om_load_from_server');
    localStorage.removeItem('mci_om_blank_mode');
  } catch {
    
  }
  window.location.href = '/dashboard';
}
