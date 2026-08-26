/**
 * Switch the current builder session to a blank Section 1 document.
 * Cover / document number stay. Preset TOC and body are cleared.
 */
export function startBlankOmSession(): boolean {
  if (typeof window === 'undefined') return false;
  const ok = window.confirm(
    'Start a blank document? Cover page and document number stay. Current sections and figures will be cleared. Save Draft first if you need them.'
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
    alert('Generate or open a document number first, then click New Document.');
    return false;
  }

  ctx.blankDocument = true;
  ctx.documentNumber = documentNumber;

  let cover = {};
  let revisionRows: unknown[] = [];
  try {
    const raw = localStorage.getItem('mci_om_draft_' + documentNumber);
    if (raw) {
      const draft = JSON.parse(raw);
      if (draft?.cover && typeof draft.cover === 'object') cover = draft.cover;
      if (Array.isArray(draft?.revisionRows)) revisionRows = draft.revisionRows;
    }
  } catch {
    /* ignore */
  }

  const blankDraft = {
    documentNumber,
    ctx,
    fields: { s1: '' },
    customSections: {},
    mediaMap: {},
    cover,
    revisionRows,
    sectionOverrides: { hidden: [], titles: {}, numbers: {} },
    status: 'draft',
    savedAt: new Date().toISOString(),
  };

  try {
    localStorage.setItem('mci_om_context', JSON.stringify(ctx));
    localStorage.setItem('mci_om_draft_' + documentNumber, JSON.stringify(blankDraft));
    localStorage.removeItem('mci_om_media_' + documentNumber);
  } catch (err) {
    console.error(err);
    alert('Could not start a blank document in this browser.');
    return false;
  }

  window.location.reload();
  return true;
}
