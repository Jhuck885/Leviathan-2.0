import { isRoTemplateId } from './om-wet-templates';
import type { UnnumberedStart } from './om-unnumbered-start';
import type { OmOpenCtx } from './om-open-session';

/** Context of a book started from the "No number yet" card: always a Working draft. */
export function unnumberedStartContext(documentNumber: string, choice: UnnumberedStart): OmOpenCtx {
  return {
    documentNumber,
    ...choice,
    docType: 'OMM',
    docTypeName: 'O&M Manual',
    manualStatus: 'Working',
  };
}

/** The first server copy of that book: the RO Template for WET, otherwise just its context. */
export async function unnumberedStartDraft(
  ctx: OmOpenCtx,
  seedRo: (documentNumber: string, ctx: Record<string, unknown>) => Promise<Record<string, unknown>>
): Promise<Record<string, unknown>> {
  const record = { ...ctx, num: ctx.documentNumber } as Record<string, unknown>;
  if (ctx.projectType === 'TRT' && isRoTemplateId(ctx.wetTemplateId)) {
    return seedRo(ctx.documentNumber, record);
  }
  return {
    documentNumber: ctx.documentNumber,
    ctx: record,
    fields: {},
    customSections: {},
    mediaMap: {},
    cover: {},
    revisionRows: [],
    sectionOverrides: { hidden: [], titles: {}, numbers: {} },
    status: 'draft',
    savedAt: new Date().toISOString(),
  };
}

/**
 * Store the book on the server before the builder opens, so its link works at once (no autosave
 * or Save Draft needed). Writes the drafts table only: no register row, no status, nothing issued.
 */
export async function persistUnnumberedStart(
  choice: UnnumberedStart,
  deps: {
    newKey: () => string;
    seedRo: (documentNumber: string, ctx: Record<string, unknown>) => Promise<Record<string, unknown>>;
    post: (draft: Record<string, unknown>) => Promise<{ ok: boolean; error?: string }>;
  }
): Promise<{ ok: true; ctx: OmOpenCtx } | { ok: false; error: string }> {
  const ctx = unnumberedStartContext(deps.newKey(), choice);
  let draft: Record<string, unknown>;
  try {
    draft = await unnumberedStartDraft(ctx, deps.seedRo);
  } catch {
    return { ok: false, error: 'The RO Template did not load. Try Start again.' };
  }
  const posted = await deps.post(draft);
  if (!posted.ok) return { ok: false, error: posted.error || 'The book was not stored.' };
  return { ok: true, ctx };
}
