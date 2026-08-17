import { getOmTemplate } from '@/lib/om-template';
import { applyFtxStandardVerbiage } from '@/lib/om-presets/ftx-standard-verbiage';
import { applyWetStandardVerbiage } from '@/lib/om-presets/wet-standard-verbiage';
import { resolvePurposeText } from '@/lib/om-presets/ftx-verb-sec1';
import { createOverviewSpecsTable } from '@/lib/om-presets/ftx-overview-table';
import { createAllFtxStandardTables } from '@/lib/om-presets/ftx-standard-tables';
import { createAllAttachmentIndexes } from '@/lib/om-presets/ftx-attachment-index';
import { createAllWetAttachmentIndexes } from '@/lib/om-presets/wet-attachment-index';
import { type MediaMap, emptyMedia, getMedia } from '@/lib/om-media';
import {
  type WetTemplateId,
  isWetTemplateId,
  DEFAULT_WET_TEMPLATE_ID,
  wetSystemIntroBlurb,
  wetEnergyRecoveryTitle,
} from '@/lib/om-wet-templates';

export type OmDefaultsContext = {
  projectType: string;
  description?: string;
  client?: string;
  wetTemplateId?: string | null;
};

const LEGACY_PACK_NOTE_MARKER =
  'Manufacturer and component documentation for this section is provided as an attached PDF pack';

const PACK_BODY_IDS = ['s6', 's7', 's8', 's9', 's10', 's11'] as const;

/** Drop the old Acrobat-merge paragraph from pack majors (callouts only). */
function clearLegacyPackNotes(fields: Record<string, string>): Record<string, string> {
  const next = { ...fields };
  for (const id of PACK_BODY_IDS) {
    const v = String(next[id] || '');
    if (v.includes(LEGACY_PACK_NOTE_MARKER)) {
      next[id] = '';
    }
  }
  return next;
}

export function initialOmFields(
  ctx: OmDefaultsContext | string,
  draftFields?: Record<string, string> | null
): Record<string, string> {
  const projectType = typeof ctx === 'string' ? ctx : ctx.projectType;
  const description = typeof ctx === 'string' ? '' : ctx.description || '';
  const client = typeof ctx === 'string' ? '' : ctx.client || '';
  const wetTemplateIdRaw = typeof ctx === 'string' ? null : ctx.wetTemplateId;
  const wetId: WetTemplateId = isWetTemplateId(wetTemplateIdRaw)
    ? wetTemplateIdRaw
    : DEFAULT_WET_TEMPLATE_ID;

  const type = (projectType || '').toUpperCase();
  const tpl = getOmTemplate(projectType, { wetTemplateId: wetId });

  let fields = tpl.emptyFieldMap();
  if (draftFields && typeof draftFields === 'object') {
    fields = { ...fields, ...draftFields };
  }

  // Always strip legacy pack boilerplate so drafts / PDF stay callouts-only
  fields = clearLegacyPackNotes(fields);

  if (type === 'PS') {
    fields = applyFtxStandardVerbiage(fields);
    fields = clearLegacyPackNotes(fields);
    if (fields.s1_1 && fields.s1_1.includes('{PROJECT}')) {
      fields.s1_1 = resolvePurposeText(fields.s1_1, { description, client });
    } else if (!String(fields.s1_1 || '').trim()) {
      fields.s1_1 = resolvePurposeText(
        applyFtxStandardVerbiage(tpl.emptyFieldMap()).s1_1 || '',
        { description, client }
      );
    }
  }

  if (type === 'TRT') {
    fields = applyWetStandardVerbiage(fields);
    fields = clearLegacyPackNotes(fields);
    if (fields.s1_1 && fields.s1_1.includes('{PROJECT}')) {
      fields.s1_1 = resolvePurposeText(fields.s1_1, { description, client });
    } else if (!String(fields.s1_1 || '').trim()) {
      fields.s1_1 = resolvePurposeText(
        applyWetStandardVerbiage(tpl.emptyFieldMap()).s1_1 || '',
        { description, client }
      );
    }
    if (!String(fields.s2 || '').trim()) {
      fields.s2 =
        wetSystemIntroBlurb(wetId) +
        ' Capacity, recovery, and power requirements are project-specific — fill the System Design / Specifications table for this job.';
    }
    if (!String(fields.s2_1_8 || '').trim()) {
      const title = wetEnergyRecoveryTitle(wetId);
      if (wetId === 'swro-turbo') {
        fields.s2_1_8 =
          'This system uses an energy recovery turbocharger that transfers energy from the high-pressure reject stream to the feed stream. The turbocharger reduces the workload of the high-pressure pump, saves energy, and improves overall system efficiency. Add the turbocharger data table for this job.';
      } else if (wetId === 'swro-px-booster') {
        fields.s2_1_8 =
          'This system uses a pressure exchanger with booster pump to recover energy from the high-pressure reject stream. Add the PX and booster data tables for this job. Refer to OEM documentation in Section 7 / 8.';
      } else if (wetId === 'mmf') {
        fields.s2_1_8 =
          'Backwash and auxiliary equipment for the multimedia filter package are provided as shown on the project drawings. Add equipment data tables for this job.';
      } else {
        fields.s2_1_8 = `Where provided, the ${title.toLowerCase()} recovers energy from the reject stream or supports process auxiliaries as shown on the drawings. Add the equipment data table for this job.`;
      }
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
  if (type !== 'PS' && type !== 'TRT') return map;

  if (type === 'PS') {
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
  }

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
