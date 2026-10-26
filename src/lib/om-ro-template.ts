import { RO_TEMPLATE_ID } from './om-wet-templates';

/** Shape of src/lib/om-presets/wet-ro-template.json. */
export type RoTemplateSnapshot = {
  kind: 'wet-ro-template';
  goBy: string;
  note: string;
  fields: Record<string, string>;
  customSections: Record<string, unknown[]>;
  sectionOverrides: Record<string, unknown>;
  mediaMap: Record<string, unknown>;
  cover: Record<string, unknown>;
};

/**
 * The RO Template snapshot (about 1 MB with its figures), loaded on demand so it never rides in
 * the dashboard or generator bundles.
 */
export async function loadRoTemplate(): Promise<RoTemplateSnapshot> {
  const mod = await import('./om-presets/wet-ro-template.json');
  return ((mod as { default?: unknown }).default ?? mod) as RoTemplateSnapshot;
}

/**
 * A new Working book seeded from the RO Template: outline, fields, custom sections, spec tables,
 * and cover. Same draft shape as seedDraftFromUserTemplate; the revision table starts empty.
 */
export function roTemplateDraft(
  documentNumber: string,
  ctx: Record<string, unknown>,
  snap: RoTemplateSnapshot
): Record<string, unknown> {
  const copy = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
  return {
    documentNumber,
    ctx: { ...ctx, wetTemplateId: RO_TEMPLATE_ID },
    fields: copy(snap.fields),
    customSections: copy(snap.customSections),
    mediaMap: copy(snap.mediaMap),
    cover: copy(snap.cover),
    revisionRows: [],
    sectionOverrides: copy(snap.sectionOverrides),
    status: 'draft',
    savedAt: new Date().toISOString(),
  };
}

/** roTemplateDraft, also kept in this browser like every seeded book. */
export async function seedRoTemplateDraft(
  documentNumber: string,
  ctx: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const draft = roTemplateDraft(documentNumber, ctx, await loadRoTemplate());
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem('mci_om_draft_' + documentNumber, JSON.stringify(draft));
    } catch {
      // A full localStorage only loses the local copy; the server row is the book.
    }
  }
  return draft;
}
