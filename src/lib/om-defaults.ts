import { emptyFieldMap } from '@/lib/om-template';
import { applyFtxStandardVerbiage } from '@/lib/om-presets/ftx-standard-verbiage';
import { applyWetStandardVerbiage } from '@/lib/om-presets/wet-standard-verbiage';
import { resolvePurposeText } from '@/lib/om-presets/ftx-verb-sec1';
import { createOverviewSpecsTable } from '@/lib/om-presets/ftx-overview-table';
import { createAllFtxStandardTables } from '@/lib/om-presets/ftx-standard-tables';
import { createAllAttachmentIndexes } from '@/lib/om-presets/ftx-attachment-index';
import { createAllWetAttachmentIndexes } from '@/lib/om-presets/wet-attachment-index';
import { type MediaMap, emptyMedia, getMedia } from '@/lib/om-media';

export type OmDefaultsContext = {
  projectType: string;
  description?: string;
  client?: string;
};

export function initialOmFields(
  ctx: OmDefaultsContext | string,
  draftFields?: Record<string, string> | null
): Record<string, string> {
  const projectType = typeof ctx === 'string' ? ctx : ctx.projectType;
  const description = typeof ctx === 'string' ? '' : ctx.description || '';
  const client = typeof ctx === 'string' ? '' : ctx.client || '';
  const type = (projectType || '').toUpperCase();

  let fields = emptyFieldMap();
  if (draftFields && typeof draftFields === 'object') {
    fields = { ...fields, ...draftFields };
  }

  // MCI–PS → Flowtronex standard REVB text
  if (type === 'PS') {
    fields = applyFtxStandardVerbiage(fields);
    if (fields.s1_1 && fields.s1_1.includes('{PROJECT}')) {
      fields.s1_1 = resolvePurposeText(fields.s1_1, { description, client });
    } else if (!String(fields.s1_1 || '').trim()) {
      fields.s1_1 = resolvePurposeText(
        applyFtxStandardVerbiage(emptyFieldMap()).s1_1 || '',
        { description, client }
      );
    }
  }

  // MCI–TRT → WET scaffold (same section map; treatment copy refined later)
  if (type === 'TRT') {
    fields = applyWetStandardVerbiage(fields);
    if (fields.s1_1 && fields.s1_1.includes('{PROJECT}')) {
      fields.s1_1 = resolvePurposeText(fields.s1_1, { description, client });
    } else if (!String(fields.s1_1 || '').trim()) {
      fields.s1_1 = resolvePurposeText(
        applyWetStandardVerbiage(emptyFieldMap()).s1_1 || '',
        { description, client }
      );
    }
  }

  return fields;
}

function hasTableTitle(tables: { title?: string }[], needle: string): boolean {
  const n = needle.toLowerCase();
  return (tables || []).some((t) => (t.title || '').toLowerCase().includes(n));
}

function hasTocVariant(tables: { variant?: string }[]): boolean {
  return (tables || []).some((t) => t.variant === 'toc');
}

/**
 * Seed media defaults by division:
 * - PS (Flowtronex): Table 1-1, std tables, pump-station attachment indexes
 * - TRT (WET): Table 1-1 + std data tables + treatment attachment indexes
 */
export function initialOmMedia(
  projectType: string,
  draftMedia?: MediaMap | null
): MediaMap {
  const map: MediaMap = draftMedia && typeof draftMedia === 'object' ? { ...draftMedia } : {};
  const type = (projectType || '').toUpperCase();
  if (type !== 'PS' && type !== 'TRT') return map;

  // Table 1-1 Overview (both divisions)
  {
    const existing = getMedia(map, 's1_4');
    if (!hasTableTitle(existing.tables, 'table 1-1')) {
      map.s1_4 = {
        ...emptyMedia(),
        ...existing,
        images: existing.images || [],
        alerts: existing.alerts || [],
        pdfs: existing.pdfs || [],
        tables: [...(existing.tables || []), createOverviewSpecsTable()],
      };
    }
  }

  // Standard data tables (shared skeleton; header color follows brand)
  const standard = createAllFtxStandardTables();
  for (const [sectionId, tables] of Object.entries(standard)) {
    const existing = getMedia(map, sectionId);
    const toAdd = tables.filter(
      (t) => !hasTableTitle(existing.tables, (t.title || '').slice(0, 12))
    );
    if (!toAdd.length) continue;
    map[sectionId] = {
      ...emptyMedia(),
      ...existing,
      images: existing.images || [],
      alerts: existing.alerts || [],
      pdfs: existing.pdfs || [],
      tables: [...(existing.tables || []), ...toAdd],
    };
  }

  // Sections 6–11 attachment indexes
  const indexes =
    type === 'TRT' ? createAllWetAttachmentIndexes() : createAllAttachmentIndexes();
  for (const [sectionId, indexTable] of Object.entries(indexes)) {
    const existing = getMedia(map, sectionId);
    if (hasTocVariant(existing.tables)) continue;
    map[sectionId] = {
      ...emptyMedia(),
      ...existing,
      images: existing.images || [],
      alerts: existing.alerts || [],
      pdfs: existing.pdfs || [],
      tables: [...(existing.tables || []), indexTable],
    };
  }

  return map;
}
