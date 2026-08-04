import { emptyFieldMap } from '@/lib/om-template';
import { applyFtxStandardVerbiage } from '@/lib/om-presets/ftx-standard-verbiage';
import { resolvePurposeText } from '@/lib/om-presets/ftx-verb-sec1';
import { createOverviewSpecsTable } from '@/lib/om-presets/ftx-overview-table';
import { type MediaMap, emptyMedia, getMedia } from '@/lib/om-media';

export type OmDefaultsContext = {
  projectType: string;
  description?: string;
  client?: string;
};

/**
 * Build starting field map for the O&M builder.
 * PS (Flowtronex): pre-fill all standard REVB verbiage.
 * Purpose inserts project name from description/client.
 * Draft values always win over defaults.
 */
export function initialOmFields(
  ctx: OmDefaultsContext | string,
  draftFields?: Record<string, string> | null
): Record<string, string> {
  const projectType = typeof ctx === 'string' ? ctx : ctx.projectType;
  const description = typeof ctx === 'string' ? '' : ctx.description || '';
  const client = typeof ctx === 'string' ? '' : ctx.client || '';

  let fields = emptyFieldMap();
  if (draftFields && typeof draftFields === 'object') {
    fields = { ...fields, ...draftFields };
  }
  if ((projectType || '').toUpperCase() === 'PS') {
    fields = applyFtxStandardVerbiage(fields);
    // Resolve Purpose project slot when still at template (or empty)
    if (fields.s1_1 && fields.s1_1.includes('{PROJECT}')) {
      fields.s1_1 = resolvePurposeText(fields.s1_1, { description, client });
    } else if (!String(fields.s1_1 || '').trim()) {
      fields.s1_1 = resolvePurposeText(
        applyFtxStandardVerbiage(emptyFieldMap()).s1_1 || '',
        { description, client }
      );
    }
  }
  return fields;
}

/**
 * Seed Section 1.4 with Table 1-1 (labels fixed, specs blank for project fill).
 * Does not overwrite an existing overview table already in the draft.
 */
export function initialOmMedia(
  projectType: string,
  draftMedia?: MediaMap | null
): MediaMap {
  const map: MediaMap = draftMedia && typeof draftMedia === 'object' ? { ...draftMedia } : {};
  if ((projectType || '').toUpperCase() !== 'PS') return map;

  const existing = getMedia(map, 's1_4');
  const hasOverviewTable = (existing.tables || []).some((t) =>
    (t.title || '').toLowerCase().includes('table 1-1')
  );
  if (hasOverviewTable) return map;

  const table = createOverviewSpecsTable();
  map.s1_4 = {
    ...emptyMedia(),
    ...existing,
    images: existing.images || [],
    alerts: existing.alerts || [],
    pdfs: existing.pdfs || [],
    tables: [...(existing.tables || []), table],
  };
  return map;
}
