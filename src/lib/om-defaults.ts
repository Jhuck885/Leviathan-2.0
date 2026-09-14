import { selectOmTemplate } from '@/lib/om-template-select';
import { applyFtxStandardVerbiage } from '@/lib/om-presets/ftx-standard-verbiage';
import { applyHousingVerbiage } from '@/lib/om-presets/ftx-housing-verbiage';
import { applyWetStandardVerbiage } from '@/lib/om-presets/wet-standard-verbiage';
import { resolvePurposeText } from '@/lib/om-presets/ftx-verb-sec1';
import { createOverviewSpecsTable } from '@/lib/om-presets/ftx-overview-table';
import { createAllFtxStandardTables } from '@/lib/om-presets/ftx-standard-tables';
import { createAllHousingTables } from '@/lib/om-presets/ftx-housing-tables';
import { createAllAttachmentIndexes } from '@/lib/om-presets/ftx-attachment-index';
import { createHousingAttachmentIndexes } from '@/lib/om-presets/ftx-housing-indexes';
import { createAllWetAttachmentIndexes } from '@/lib/om-presets/wet-attachment-index';
import { type MediaMap, emptyMedia, getMedia } from '@/lib/om-media';
import { isBlankOmSession } from '@/lib/om-blank-flag';
import { tableLooksLikeWetIndex } from '@/lib/om-ftx-index-guard';
import { sanitizePsFields } from '@/lib/om-division-sanitize';
import { isPsHousingUnit } from '@/lib/om-ps-templates';
import { isWspDocType } from '@/lib/om-template-wsp';
import {
  type WetTemplateId,
  isWetTemplateId,
  isMntFilterTemplateId,
  DEFAULT_WET_TEMPLATE_ID,
  wetSystemIntroBlurb,
  wetEnergyRecoveryTitle,
} from '@/lib/om-wet-templates';

export type OmDefaultsContext = {
  projectType: string;
  description?: string;
  client?: string;
  wetTemplateId?: string | null;
  psTemplateId?: string | null;
  blankDocument?: boolean | null;
  docType?: string | null;
  documentNumber?: string | null;
};

const LEGACY_PACK_NOTE_MARKER =
  'Manufacturer and component documentation for this section is provided as an attached PDF pack';

const PACK_BODY_IDS = ['s6', 's7', 's8', 's9', 's10', 's11'] as const;

function looksWsp(docType?: string | null, documentNumber?: string | null): boolean {
  if (isWspDocType(docType)) return true;
  return /(?:-|\u2013|\u2014)WSP(?:-|\u2013|\u2014)/i.test(String(documentNumber || ''));
}

function clearLegacyPackNotes(fields: Record<string, string>): Record<string, string> {
  const next = { ...fields };
  for (const id of PACK_BODY_IDS) {
    const v = String(next[id] || '');
    if (v.includes(LEGACY_PACK_NOTE_MARKER)) next[id] = '';
  }
  return next;
}

function isRedundantIndexTitle(title: string): boolean {
  const t = (title || '').trim();
  if (!t) return true;
  if (/^attachment index$/i.test(t)) return true;
  if (/^section\s+\d+/i.test(t)) return true;
  return false;
}

function stripRedundantTocTitles(map: MediaMap): MediaMap {
  const next: MediaMap = { ...map };
  Object.keys(next).forEach((key) => {
    const media = next[key];
    if (!media?.tables?.length) return;
    next[key] = {
      ...media,
      tables: media.tables.map((t) => {
        if (t.variant !== 'toc') return t;
        if (!isRedundantIndexTitle(t.title || '')) return t;
        return { ...t, title: '' };
      }),
    };
  });
  return next;
}

function stripWetIndexesFromPs(map: MediaMap): MediaMap {
  const next: MediaMap = { ...map };
  for (const id of PACK_BODY_IDS) {
    const media = getMedia(next, id);
    const tables = (media.tables || []).filter(
      (t) => !(t.variant === 'toc' && tableLooksLikeWetIndex(t.rows))
    );
    next[id] = { ...media, tables };
  }
  return next;
}

function draftFieldsHaveText(fields?: Record<string, string> | null): boolean {
  if (!fields || typeof fields !== 'object') return false;
  return Object.values(fields).some((v) => typeof v === 'string' && v.trim().length > 0);
}

function draftMediaHasPayload(map?: MediaMap | null): boolean {
  if (!map || typeof map !== 'object') return false;
  return Object.values(map).some((m) => {
    if (!m) return false;
    return (
      (m.images && m.images.length > 0) ||
      (m.tables && m.tables.length > 0) ||
      (m.alerts && m.alerts.length > 0) ||
      (m.hmiPlates && m.hmiPlates.length > 0)
    );
  });
}

function applySavedFields(
  fields: Record<string, string>,
  draftFields?: Record<string, string> | null
): Record<string, string> {
  if (!draftFields || typeof draftFields !== 'object') return fields;
  const next = { ...fields };
  Object.entries(draftFields).forEach(([k, v]) => {
    if (typeof v === 'string') next[k] = v;
  });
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
  const psTemplateId = typeof ctx === 'string' ? null : ctx.psTemplateId;
  const docType = typeof ctx === 'string' ? '' : String(ctx.docType || '');
  const documentNumber = typeof ctx === 'string' ? '' : String(ctx.documentNumber || '');
  const blankFlag =
    (typeof ctx === 'object' && !!ctx.blankDocument) || isBlankOmSession();
  const blank = blankFlag && !draftFieldsHaveText(draftFields);
  let wetId: WetTemplateId = isWetTemplateId(wetTemplateIdRaw)
    ? wetTemplateIdRaw
    : DEFAULT_WET_TEMPLATE_ID;
  if (!wetTemplateIdRaw && docType.toUpperCase() === 'MNT') wetId = 'mmf-filter-maint';

  const wsp = looksWsp(docType, documentNumber);

  if (wsp) {
    const tpl = selectOmTemplate(projectType, {
      wetTemplateId: wetId,
      psTemplateId,
      docType: 'WSP',
    });
    return applySavedFields(tpl.emptyFieldMap(), draftFields);
  }

  if (blank) {
    return { s1: '', ...(draftFields && typeof draftFields === 'object' ? draftFields : {}) };
  }

  const type = (projectType || '').toUpperCase();
  const tpl = selectOmTemplate(projectType, {
    wetTemplateId: wetId,
    psTemplateId,
    docType,
  });

  let fields = tpl.emptyFieldMap();
  if (draftFields && typeof draftFields === 'object') {
    fields = { ...fields, ...draftFields };
  }
  fields = clearLegacyPackNotes(fields);

  if (type === 'PS') {
    const housing = isPsHousingUnit(psTemplateId);
    fields = housing ? applyHousingVerbiage(fields) : applyFtxStandardVerbiage(fields);
    fields = clearLegacyPackNotes(fields);
    fields = sanitizePsFields(fields, { description, client });
    if (!housing) {
      if (fields.s1_1 && fields.s1_1.includes('{PROJECT}')) {
        fields.s1_1 = resolvePurposeText(fields.s1_1, { description, client });
      } else if (!String(fields.s1_1 || '').trim() && !(draftFields && 's1_1' in draftFields)) {
        fields.s1_1 = resolvePurposeText(
          applyFtxStandardVerbiage(tpl.emptyFieldMap()).s1_1 || '',
          { description, client }
        );
      }
    }
  }

  if (type === 'TRT' && !isMntFilterTemplateId(wetId)) {
    fields = applyWetStandardVerbiage(fields);
    fields = clearLegacyPackNotes(fields);
    if (fields.s1_1 && fields.s1_1.includes('{PROJECT}')) {
      fields.s1_1 = resolvePurposeText(fields.s1_1, { description, client });
    } else if (!String(fields.s1_1 || '').trim() && !(draftFields && 's1_1' in draftFields)) {
      fields.s1_1 = resolvePurposeText(
        applyWetStandardVerbiage(tpl.emptyFieldMap()).s1_1 || '',
        { description, client }
      );
    }
    if (!String(fields.s2 || '').trim() && !(draftFields && 's2' in draftFields)) {
      fields.s2 =
        wetSystemIntroBlurb(wetId) +
        ' Capacity, recovery, and power requirements are project-specific — fill the System Design / Specifications table for this job.';
    }
    if (!String(fields.s2_1_8 || '').trim() && !(draftFields && 's2_1_8' in draftFields)) {
      const title = wetEnergyRecoveryTitle(wetId);
      fields.s2_1_8 = title
        ? `Where provided, the ${title.toLowerCase()} recovers energy from the reject stream or supports process auxiliaries as shown on the drawings. Add the equipment data table for this job.`
        : '';
    }
  }

  return applySavedFields(fields, draftFields);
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
  draftMedia?: MediaMap | null,
  blankDocument?: boolean,
  psTemplateId?: string | null
): MediaMap {
  let map: MediaMap = draftMedia && typeof draftMedia === 'object' ? { ...draftMedia } : {};
  if ((blankDocument || isBlankOmSession()) && !draftMediaHasPayload(map)) {
    return stripRedundantTocTitles(map);
  }

  const type = (projectType || '').toUpperCase();
  if (type !== 'PS' && type !== 'TRT') return stripRedundantTocTitles(map);
  if (typeof window !== 'undefined') {
    try {
      const raw = JSON.parse(localStorage.getItem('mci_om_context') || '{}');
      if (looksWsp(String(raw.docType || ''), String(raw.documentNumber || raw.num || ''))) {
        return stripRedundantTocTitles(map);
      }
    } catch {
      /* ignore */
    }
  }
  const housing = type === 'PS' && isPsHousingUnit(psTemplateId);

  if (type === 'PS') {
    map = stripWetIndexesFromPs(map);
    if (!housing) {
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
    const standard = housing ? createAllHousingTables() : createAllFtxStandardTables();
    for (const [sectionId, tables] of Object.entries(standard)) {
      const ex = getMedia(map, sectionId);
      const toAdd = tables.filter((t) => !hasTableTitle(ex.tables, (t.title || '').slice(0, 12)));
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
    type === 'TRT'
      ? createAllWetAttachmentIndexes()
      : housing
        ? createHousingAttachmentIndexes()
        : createAllAttachmentIndexes();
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

  return stripRedundantTocTitles(map);
}
