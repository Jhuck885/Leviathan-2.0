import { omBuilderHref } from './om-draft-boot';
import { setBlankOmSession } from './om-blank-flag';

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
  blankDocument?: boolean;
};

export function openOmSession(ctx: OmOpenCtx, opts?: { blank?: boolean }) {
  const documentNumber = String(ctx.documentNumber || '').trim();
  if (!documentNumber) {
    alert('Generate a document number first.');
    return;
  }

  const projectType = String(ctx.projectType || '').toUpperCase();
  const blank =
    !!opts?.blank ||
    ctx.blankDocument === true ||
    ctx.wetTemplateId === 'blank' ||
    ctx.psTemplateId === 'blank';

  const next: Record<string, unknown> = {
    ...ctx,
    documentNumber,
    num: documentNumber,
    blankDocument: blank,
  };
  if (blank && projectType === 'TRT') next.wetTemplateId = 'blank';
  if (blank && projectType === 'PS') next.psTemplateId = 'blank';

  setBlankOmSession(blank);

  try {
    localStorage.setItem('mci_om_context', JSON.stringify(next));
    localStorage.setItem('mci_om_load_from_server', documentNumber);
    if (blank) {
      localStorage.setItem(
        'mci_om_draft_' + documentNumber,
        JSON.stringify({
          documentNumber,
          ctx: next,
          fields: { s1: '' },
          customSections: {},
          mediaMap: {},
          cover: {},
          revisionRows: [],
          sectionOverrides: { hidden: [], titles: {}, numbers: {} },
          status: 'draft',
          savedAt: new Date().toISOString(),
        })
      );
    }
  } catch {
    /* private mode */
  }

  window.location.href = omBuilderHref(documentNumber);
}

export function closeOmSession() {
  try {
    localStorage.removeItem('mci_om_load_from_server');
  } catch {
    /* ignore */
  }
  window.location.href = '/dashboard';
}
