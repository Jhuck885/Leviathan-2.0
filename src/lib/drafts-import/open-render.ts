/**
 * The print HTML Lev2 shows for a loaded book, built the way the builder opens it from the drafts list:
 * DraftsList.openDraft builds the context from the saved ctx (minus sectionOverrides), OmBuilder
 * normalizes it and paints the server copy through applyDraftToState (cover defaults, initialOmMedia,
 * custom-section refile, default revision rows), then buildPreviewHTML renders that state. Reuses those
 * functions as they are; nothing here is a copy of builder logic.
 */
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { getOmTemplate } from '@/lib/om-template';
import { defaultRevisionRows } from '@/lib/om-front-matter';
import { applyDraftToState, normalizeContext, type LoadedDraft } from '@/lib/om-builder-model';
import type { LoadedBook } from './open-check';

type Opts = Parameters<typeof buildOmDocumentHtml>[0];
type Setters = Parameters<typeof applyDraftToState>[2];
type State = { [K in keyof Setters]?: Parameters<Setters[K]>[0] };

/** As the JSON API hands it to the browser: dates become ISO strings. */
const isoOrUndefined = (v: unknown): string | undefined =>
  v instanceof Date ? v.toISOString() : typeof v === 'string' && v ? v : undefined;

/** The builder state after opening this book from the drafts list (a fresh browser: no local copy). */
export function builderStateForBook(book: NonNullable<LoadedBook>, documentNumber: string) {
  const savedCtx = book.ctx && typeof book.ctx === 'object' ? { ...book.ctx } : {};
  delete (savedCtx as Record<string, unknown>).sectionOverrides;
  const parsed = normalizeContext({ ...savedCtx, documentNumber, num: documentNumber });
  if (!parsed) throw new Error('the builder cannot read this book\u2019s saved context');
  const updatedAt = isoOrUndefined((book as { updatedAt?: unknown }).updatedAt);
  const draft = {
    fields: book.fields,
    customSections: book.customSections,
    mediaMap: book.mediaMap,
    cover: book.cover,
    revisionRows: book.revisionRows,
    ctx: book.ctx,
    sectionOverrides: book.sectionOverrides,
    savedAt: isoOrUndefined((book as { savedAt?: unknown }).savedAt) || updatedAt,
    updatedAt,
    createdAt: isoOrUndefined(book.createdAt),
  } as LoadedDraft;
  const s: State = {};
  applyDraftToState(parsed, draft, {
    setFields: (v) => (s.setFields = v),
    setMediaMap: (v) => (s.setMediaMap = v),
    setCustomSections: (v) => (s.setCustomSections = v),
    setCover: (v) => (s.setCover = v),
    setRevisionRows: (v) => (s.setRevisionRows = v),
    setCtx: (v) => (s.setCtx = v),
    setSectionOverrides: (v) => (s.setSectionOverrides = v),
  });
  if (!s.setCtx || !s.setCover || !s.setFields || !s.setMediaMap || !s.setCustomSections || !s.setRevisionRows || !s.setSectionOverrides) {
    throw new Error('the builder load did not set every part of the book');
  }
  return {
    ctx: s.setCtx,
    cover: s.setCover,
    fields: s.setFields,
    mediaMap: s.setMediaMap,
    customSections: s.setCustomSections,
    revisionRows: s.setRevisionRows,
    sectionOverrides: s.setSectionOverrides,
    createdAt: draft.createdAt,
  };
}

/** OmBuilder buildPreviewHTML over that state. `walk` passes print's out-params (headingIds, printedIds); it never changes the HTML. */
export function renderLoadedBook(book: NonNullable<LoadedBook>, walk: Pick<Opts, 'headingIds' | 'printedIds'> = {}): string {
  const documentNumber = String(book.documentNumber ?? (book.ctx as { documentNumber?: unknown })?.documentNumber ?? '');
  const st = builderStateForBook(book, documentNumber);
  const ctx = st.ctx;
  const tpl = getOmTemplate(ctx.projectType, {
    wetTemplateId: ctx.wetTemplateId,
    psTemplateId: ctx.psTemplateId,
    blankDocument: ctx.blankDocument,
    docType: ctx.docType,
    documentNumber: ctx.documentNumber,
    wspTemplateId: ctx.wspTemplateId,
    sourceOutline: ctx.sourceOutline,
  });
  return buildOmDocumentHtml({
    ctx: ctx as Opts['ctx'],
    cover: st.cover,
    revisionRows: st.revisionRows.length ? st.revisionRows : defaultRevisionRows(ctx, st.createdAt),
    fields: st.fields,
    fixed: tpl.fixed,
    customSections: st.customSections,
    mediaMap: st.mediaMap,
    sectionOverrides: st.sectionOverrides,
    ...walk,
  });
}
