import { getOmTemplate } from '@/lib/om-template';
import { applyFtxStandardVerbiage } from '@/lib/om-presets/ftx-standard-verbiage';
import { resolvePurposeText } from '@/lib/om-presets/ftx-verb-sec1';
import { createOverviewSpecsTable } from '@/lib/om-presets/ftx-overview-table';
import { createAllFtxStandardTables } from '@/lib/om-presets/ftx-standard-tables';
import { createAllAttachmentIndexes } from '@/lib/om-presets/ftx-attachment-index';
import { type MediaMap, emptyMedia, getMedia } from '@/lib/om-media';

export type OmDefaultsContext = {
  projectType: string;
  description?: string;
  client?: string;
  wetTemplateId?: string | null;
  psTemplateId?: string | null;
};

export function initialOmFields(
  ctx: OmDefaultsContext | string,
  draftFields?: Record<string, string> | null
): Record<string, string> {
  const projectType = typeof ctx === 'string' ? ctx : ctx.projectType;
  const description = typeof ctx === 'string' ? '' : ctx.description || '';
  const client = typeof ctx === 'string' ? '' : ctx.client || '';
  const psTemplateIdRaw = typeof ctx === 'string' ? null : ctx.psTemplateId;

  const type = (projectType || '').toUpperCase();
  const tpl = getOmTemplate(projectType, {
    psTemplateId: psTemplateIdRaw,
  });

  let fields = tpl.emptyFieldMap();
  if (draftFields && typeof draftFields === 'object') {
    fields = { ...fields, ...draftFields };
  }

  // PS and TRT O&M both use Flowtronex standard Turf MPC verbiage
  if (type === 'PS' || type === 'TRT') {
    fields = applyFtxStandardVerbiage(fields);
    if (fields.s1_1 && fields.s1_1.includes('{PROJECT}')) {
      fields.s1_1 = resolvePurposeText(fields.s1_1, { description, client });
    } else if (!String(fields.s1_1 || '').trim()) {
      fields.s1_1 = resolvePurposeText(
        applyFtxStandardVerbiage(tpl.emptyFieldMap()).s1_1 || '',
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

export function initialOmMedia(
  projectType: string,
  draftMedia?: MediaMap | null
): MediaMap {
  const map: MediaMap = draftMedia && typeof draftMedia === 'object' ? { ...draftMedia } : {};
  const type = (projectType || '').toUpperCase();
  // Flowtronex structure for PS and TRT
  if (type !== 'PS' && type !== 'TRT') return map;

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

  const standard = createAllFtxStandardTables();
  for (const [sectionId, tables] of Object.entries(standard)) {
    const ex = getMedia(map, sectionId);
    const toAdd = tables.filter(
      (t) => !hasTableTitle(ex.tables, (t.title || '').slice(0, 12))
    );
    if (!toAdd.length) continue;
    map[sectionId] = {
      ...emptyMedia(),
      ...ex,
      images: ex.images || [],
      alerts: ex.alerts || [],
      pdfs: ex.pdfs || [],
      tables: [...(ex.tables || []), ...toAdd],
    };
  }

  const indexes = createAllAttachmentIndexes();
  for (const [sectionId, indexTable] of Object.entries(indexes)) {
    const existingIdx = getMedia(map, sectionId);
    if (hasTocVariant(existingIdx.tables)) continue;
    map[sectionId] = {
      ...emptyMedia(),
      ...existingIdx,
      images: existingIdx.images || [],
      alerts: existingIdx.alerts || [],
      pdfs: existingIdx.pdfs || [],
      tables: [...(existingIdx.tables || []), indexTable],
    };
  }

  return map;
}
