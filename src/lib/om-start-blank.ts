import { setBlankOmSession } from './om-blank-flag';

export function startBlankOmSession(): boolean {
  if (typeof window === 'undefined') return false;
  const ok = window.confirm(
    'Start a blank document on this number? Cover, sections, and figures will be cleared. Save Draft first if you still need the current book.'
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
  if (projectType === 'PS') ctx.psTemplateId = 'blank';
  setBlankOmSession(true);

  const blankDraft = {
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

  try {
    localStorage.setItem('mci_om_context', JSON.stringify(ctx));
    localStorage.setItem('mci_om_draft_' + documentNumber, JSON.stringify(blankDraft));
  } catch (err) {
    console.error(err);
    alert('Could not start a blank document in this browser.');
    return false;
  }

  void fetch('/api/drafts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(blankDraft),
  }).catch(() => undefined);

  window.location.reload();
  return true;
}
