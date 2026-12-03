import { setBlankOmSession } from './om-blank-flag';
import { launchContext } from './om-open-context';
import { markBlankUnsaved } from './om-local-book-cache';
import { bookIdentity, identitySignature, withIdentityOf } from './om-book-identity';

/** The server copy's saved context for `documentNumber`: null when the server has no such book. */
export async function fetchServerCtx(documentNumber: string): Promise<Record<string, unknown> | null | 'error'> {
  try {
    const res = await fetch('/api/drafts/' + encodeURIComponent(documentNumber));
    if (res.status === 404) return null;
    if (!res.ok) return 'error';
    const data = await res.json().catch(() => null);
    const ctx = data?.draft?.ctx;
    return ctx && typeof ctx === 'object' ? (ctx as Record<string, unknown>) : {};
  } catch {
    return 'error';
  }
}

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

  // The book's identity is the server copy's, not whatever the shared context last held; the blank's
  // save names it as the identity it changes (the server refuses any other change).
  const serverCtx = await fetchServerCtx(documentNumber);
  if (serverCtx === 'error') {
    alert('Could not reach the server to check this book. Try Blank Doc again.');
    return false;
  }
  if (serverCtx) ctx = withIdentityOf(ctx, serverCtx);
  const fromIdentity = serverCtx ? identitySignature(bookIdentity(serverCtx, documentNumber)) : '';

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
    markBlankUnsaved(localStorage, documentNumber, fromIdentity);
  } catch (err) {
    console.error(err);
    alert('Could not start a blank document in this browser.');
    return false;
  }

  // Only this browser's copy changes: nothing reaches the server until Save Draft.
  window.location.reload();
  return true;
}