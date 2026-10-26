import { setBlankOmSession } from './om-blank-flag';
import { launchContext } from './om-open-context';
import { markBlankUnsaved } from './om-local-book-cache';

export function blankBookPayload(documentNumber: string, ctx: Record<string, unknown>) {
  return {
    documentNumber,
    ctx,
    fields: { s1: '' },
    customSections: {},
    mediaMap: {},
    cover: {
      documentNumber,
      projectTitle: '',
      systemLine: '',
      logoScale: 50,
      systemImageScale: 70,
    },
    revisionRows: [],
    sectionOverrides: { hidden: [], titles: {}, numbers: {} },
    status: 'draft',
    savedAt: new Date().toISOString(),
  };
}

export async function startBlankOmSession(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const ok = window.confirm(
    'Start a blank document on this number? Cover, sections, and figures will be cleared in the editor. ' +
      'The copy saved on the server stays as it is until you click Save Draft.'
  );
  if (!ok) return false;

  let ctx: Record<string, unknown> = {};
  try {
    ctx = JSON.parse(localStorage.getItem('mci_om_context') || '{}');
  } catch {
    ctx = {};
  }
  const documentNumber = String(ctx.documentNumber || ctx.num || '').trim();
  if (!documentNumber) {
    alert('Open a document from the Dashboard first, then click Blank Doc.');
    return false;
  }

  const projectType = String(ctx.projectType || '').toUpperCase();
  ctx.blankDocument = true;
  ctx.documentNumber = documentNumber;
  if (projectType === 'TRT') ctx.wetTemplateId = 'blank';
  if (projectType === 'PS' || projectType === 'CP' || projectType === 'FB' || projectType === 'ENG') ctx.psTemplateId = 'blank';
  setBlankOmSession(true);

  const blankDraft = blankBookPayload(documentNumber, ctx);

  try {
    localStorage.setItem('mci_om_context', JSON.stringify(launchContext(documentNumber, ctx, localStorage)));
    localStorage.setItem('mci_om_draft_' + documentNumber, JSON.stringify(blankDraft));
    // The old book's side copies here would be merged back into the blank when it opens.
    for (const prefix of ['mci_om_fields_', 'mci_om_customs_', 'mci_om_media_', 'mci_om_coverimg_']) {
      localStorage.removeItem(prefix + documentNumber);
    }
    markBlankUnsaved(localStorage, documentNumber);
  } catch (err) {
    console.error(err);
    alert('Could not start a blank document in this browser.');
    return false;
  }

  // Only this browser's copy changes: nothing reaches the server until Save Draft.
  window.location.reload();
  return true;
}