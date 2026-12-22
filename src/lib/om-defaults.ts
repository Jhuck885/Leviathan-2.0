import { selectOmTemplate, selectOmTemplateFromLocked } from '@/lib/om-template-select';
import { applyFtxStandardVerbiage, FTX_STANDARD_VERBIAGE } from '@/lib/om-presets/ftx-standard-verbiage';
import { applyHousingVerbiage } from '@/lib/om-presets/ftx-housing-verbiage';
import { applyWtpVerbiage, WTP_FIELDS } from '@/lib/om-presets/ftx-wtp-verbiage';
import { applyWetStandardVerbiage } from '@/lib/om-presets/wet-standard-verbiage';
import { WET_0544_LIVE } from '@/lib/om-presets/wet-0544-live';
import { resolvePurposeText } from '@/lib/om-presets/ftx-verb-sec1';
import { createOverviewSpecsTable } from '@/lib/om-presets/ftx-overview-table';
import { createAllFtxStandardTables } from '@/lib/om-presets/ftx-standard-tables';
import { createAllHousingTables } from '@/lib/om-presets/ftx-housing-tables';
import { createAllAttachmentIndexes } from '@/lib/om-presets/ftx-attachment-index';
import { createHousingAttachmentIndexes } from '@/lib/om-presets/ftx-housing-indexes';
import { createAllWetAttachmentIndexes } from '@/lib/om-presets/wet-attachment-index';
import { createWetPreventiveMaintenanceTable } from '@/lib/om-presets/wet-pm-table';
import { type MediaMap, emptyMedia, getMedia } from '@/lib/om-media';
import { isBlankOmSession } from '@/lib/om-blank-flag';
import { tableLooksLikeWetIndex } from '@/lib/om-ftx-index-guard';
import { sanitizePsFields, sanitizeFloboyBrandFields, stripForeignGoByFields } from '@/lib/om-division-sanitize';
import { isPsHousingUnit, isPsWtp } from '@/lib/om-ps-templates';
import { isWspDocType } from '@/lib/om-template-wsp';
import { isPcnDocType } from '@/lib/om-template-pcn';
import {
  createPcnApprovalTable,
  createPcnChangeTypeTable,
  createPcnDistributionTable,
  createPcnProductsTable,
  createPcnRevisionTable,
} from '@/lib/om-presets/pcn-tables';
import { lockSession, sessionIsHousing } from '@/lib/om-division-lock';
import { remapSeedIndexesOffGaps } from '@/lib/om-outline-gap-media';
import {
  type WetTemplateId,
  isWetTemplateId,
  isMntFilterTemplateId,
  isRoTemplateId,
  DEFAULT_WET_TEMPLATE_ID,
} from '@/lib/om-wet-templates';

export type OmDefaultsContext = {
  projectType: string;
  description?: string;
  client?: string;
  wetTemplateId?: string | null;
  psTemplateId?: string | null;
  wspTemplateId?: string | null;
  blankDocument?: boolean | null;
  docType?: string | null;
  documentNumber?: string | null;
  sourceOutline?: unknown;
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
  const wspTemplateId = typeof ctx === 'string' ? null : ctx.wspTemplateId;
  const docType = typeof ctx === 'string' ? '' : String(ctx.docType || '');
  const documentNumber = typeof ctx === 'string' ? '' : String(ctx.documentNumber || '');
  const sourceOutline = typeof ctx === 'object' ? ctx.sourceOutline : undefined;
  const blankFlag =
    (typeof ctx === 'object' && !!ctx.blankDocument) || isBlankOmSession();
  const blank = blankFlag && !draftFieldsHaveText(draftFields);

  const locked = lockSession({
    projectType,
    documentNumber,
    docType,
    wetTemplateId: wetTemplateIdRaw,
    psTemplateId,
    wspTemplateId,
    blankDocument: blankFlag,
    sourceOutline,
  });
  const type = locked.division;
  const wetId: WetTemplateId = isWetTemplateId(locked.wetTemplateId)
    ? locked.wetTemplateId
    : DEFAULT_WET_TEMPLATE_ID;

  const wsp = locked.kind === 'WSP' || looksWsp(docType, documentNumber);

  if (wsp) {
    const tpl = selectOmTemplate(type, {
      wetTemplateId: locked.wetTemplateId,
      psTemplateId: locked.psTemplateId,
      docType: 'WSP',
      documentNumber,
      wspTemplateId: locked.wspTemplateId,
      sourceOutline,
    });
    return stripForeignGoByFields(
      applySavedFields(tpl.emptyFieldMap(), draftFields),
      type,
      'WSP'
    );
  }

  if (locked.kind === 'PCN' || isPcnDocType(docType, documentNumber)) {
    const tpl = selectOmTemplate(type, {
      docType: 'PCN',
      documentNumber,
      blankDocument: false,
    });
    const stamp = (fields: Record<string, string>) => {
      const num = /^PCN-/i.test(documentNumber) ? documentNumber : '';
      if (!num) return fields;
      const next: Record<string, string> = {};
      Object.entries(fields).forEach(([id, value]) => {
        next[id] = String(value || '').split('PCN-XXX').join(num);
      });
      return next;
    };
    const seeded = stamp(tpl.emptyFieldMap());
    if (!draftFields || typeof draftFields !== 'object') return seeded;
    const hasText = Object.values(draftFields).some((v) => typeof v === 'string' && v.trim());
    if (!hasText) return seeded;
    return stamp(applySavedFields(seeded, draftFields));
  }

  if (blank || locked.blank) {
    return { s1: '', ...(draftFields && typeof draftFields === 'object' ? draftFields : {}) };
  }

  const tpl = selectOmTemplate(type, {
    wetTemplateId: locked.wetTemplateId,
    psTemplateId: locked.psTemplateId,
    docType,
    documentNumber,
    blankDocument: locked.blank,
    wspTemplateId: locked.wspTemplateId,
    sourceOutline,
  });

  // The RO Template's fixed sections are the PS go-by ones (see om-template-ro.ts), so its fields
  // follow the PS rules; the book itself stays TRT/WET.
  const fieldType = type === 'TRT' && isRoTemplateId(locked.wetTemplateId) ? 'PS' : type;

  let fields = tpl.emptyFieldMap();
  if (draftFields && typeof draftFields === 'object') {
    fields = { ...fields, ...draftFields };
  }
  fields = clearLegacyPackNotes(fields);
  fields = stripForeignGoByFields(fields, fieldType, locked.kind);

  // FloBoy reuses the PS go-by stock path (shared FTX verbiage); brand swap runs after.
  const seedAsPs = fieldType === 'PS' || fieldType === 'FB';
  if (seedAsPs) {
    const housing = isPsHousingUnit(locked.psTemplateId);
    fields = housing ? applyHousingVerbiage(fields) : applyFtxStandardVerbiage(fields);
    fields = clearLegacyPackNotes(fields);
    fields = sanitizePsFields(fields, { description, client });
    fields = stripForeignGoByFields(fields, fieldType === 'FB' ? 'FB' : 'PS', locked.kind);
    if (!housing) {
      const purposeOpts = { description, client, projectType: fieldType };
      if (fields.s1_1 && fields.s1_1.includes('{PROJECT}')) {
        fields.s1_1 = resolvePurposeText(fields.s1_1, purposeOpts);
      } else if (!String(fields.s1_1 || '').trim() && !(draftFields && 's1_1' in draftFields)) {
        fields.s1_1 = resolvePurposeText(
          applyFtxStandardVerbiage(tpl.emptyFieldMap()).s1_1 || '',
          purposeOpts
        );
      }
    }
    if (isPsWtp(locked.psTemplateId)) {
      fields = applyWtpVerbiage(fields);
    }
    // FloBoy: sanitize stock (incl. keys omitted from a sparse draft). Explicit draft
    // keys are restored below without re-sanitize so intentional Flowtronex sticks.
    if (fieldType === 'FB') {
      fields = sanitizeFloboyBrandFields(fields, { description, client });
    }
  }

  if (fieldType === 'TRT' && !isMntFilterTemplateId(locked.wetTemplateId || wetId)) {
    fields = applyWetStandardVerbiage(fields);
    fields = { ...fields, ...WET_0544_LIVE };
    fields = clearLegacyPackNotes(fields);
    fields = stripForeignGoByFields(fields, 'TRT', locked.kind);
    if (fields.s1_1 && fields.s1_1.includes('{PROJECT}')) {
      fields.s1_1 = resolvePurposeText(fields.s1_1, { description, client });
    }
  }

  
  if (draftFields && typeof draftFields === 'object') {
    const next = { ...fields };
    Object.entries(draftFields).forEach(([id, v]) => {
      if (typeof v !== 'string') return;
      const wtp = isPsWtp(locked.psTemplateId);
      const stock = (FTX_STANDARD_VERBIAGE[id] || '').trim();
      const edited = (WTP_FIELDS[id] || '').trim();
      if (wtp && edited && stock && v.trim() === stock && edited !== stock) return;
      next[id] = v;
    });
    fields = clearLegacyPackNotes(next);
    fields = stripForeignGoByFields(fields, fieldType, locked.kind);
    if (fieldType === 'PS' || fieldType === 'FB') {
      fields = sanitizePsFields(fields, { description, client });
      // Restore draft overlay only — do not re-sanitize (preserves intentional Flowtronex).
    }
  }
  if (fields.s1_1 && fields.s1_1.includes('{PROJECT}')) {
    fields.s1_1 = resolvePurposeText(fields.s1_1, { description, client, projectType: fieldType });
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
  draftMedia?: MediaMap | null,
  blankDocument?: boolean,
  psTemplateId?: string | null,
  wetTemplateId?: string | null,
  docType?: string | null,
  documentNumber?: string | null,
  opts: { stockAttachIndex?: boolean; sourceOutline?: unknown; wspTemplateId?: string | null } = {}
): MediaMap {
  let map: MediaMap = draftMedia && typeof draftMedia === 'object' ? { ...draftMedia } : {};
  const locked = lockSession({
    projectType,
    documentNumber,
    docType,
    wetTemplateId,
    psTemplateId,
    wspTemplateId: opts.wspTemplateId,
    blankDocument: !!blankDocument || isBlankOmSession(),
    sourceOutline: opts.sourceOutline,
  });

  if (locked.kind === 'PCN' || isPcnDocType(docType, documentNumber)) {
    const seed: [string, ReturnType<typeof createPcnRevisionTable>][] = [
      ['s2', createPcnRevisionTable()],
      ['s3', createPcnApprovalTable()],
      ['s4', createPcnChangeTypeTable()],
      ['s4_1', createPcnProductsTable()],
      ['s11', createPcnDistributionTable()],
    ];
    seed.forEach(([id, table]) => {
      const existing = map[id] || { images: [], tables: [], alerts: [], pdfs: [], hmiPlates: [] };
      if (hasTableTitle(existing.tables || [], table.title || '')) return;
      map[id] = {
        ...existing,
        images: existing.images || [],
        alerts: existing.alerts || [],
        pdfs: existing.pdfs || [],
        hmiPlates: existing.hmiPlates || [],
        tables: [...(existing.tables || []), table],
      };
    });
    return stripRedundantTocTitles(map);
  }

  // WSP, blank, CP, ENG, MNT, and RO Template books never receive stock O&M tables or attachment indexes.
  if (locked.kind === 'WSP') return stripRedundantTocTitles(map);
  if (locked.blank) return stripRedundantTocTitles(map);
  if ((blankDocument || isBlankOmSession()) && !draftMediaHasPayload(map)) {
    return stripRedundantTocTitles(map);
  }

  const type = locked.division;
  if (type !== 'PS' && type !== 'TRT' && type !== 'FB') return stripRedundantTocTitles(map);
  if (locked.kind === 'MNT' || isMntFilterTemplateId(locked.wetTemplateId)) {
    return stripRedundantTocTitles(map);
  }
  // The RO Template brings its own tables and indexes; never add PS or WET stock tables to it.
  if (type === 'TRT' && isRoTemplateId(locked.wetTemplateId)) {
    return stripRedundantTocTitles(map);
  }

  const housing = sessionIsHousing(locked);

  if (type === 'PS' || type === 'FB') {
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

  if (type === 'TRT' && locked.wetTemplateId === 'plh-goby') {
    const pm = createWetPreventiveMaintenanceTable();
    const ex = getMedia(map, 's5_3');
    if (!hasTableTitle(ex.tables, 'table 5-1')) {
      map.s5_3 = {
        ...emptyMedia(),
        ...ex,
        images: ex.images || [],
        alerts: ex.alerts || [],
        pdfs: ex.pdfs || [],
        tables: [...(ex.tables || []), pm],
      };
    }
  }

  // Explicit stock attachment index switch on resolved outline (never a catch-all fallback).
  let indexes: Record<string, ReturnType<typeof createAllAttachmentIndexes>[string]> = {};
  if (opts.stockAttachIndex !== false) {
    if (type === 'TRT' && locked.wetTemplateId === 'plh-goby') {
      indexes = createAllWetAttachmentIndexes();
    } else if (type === 'PS' || type === 'FB') {
      if (housing) {
        indexes = createHousingAttachmentIndexes();
      } else if (locked.psTemplateId === 'ps-go-by' || locked.psTemplateId === 'ps-wtp') {
        indexes = createAllAttachmentIndexes();
      }
    }
  }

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

  // New books: seed gap-key indexes onto densified owners (WSP s7 → Hardware s8).
  // Existing drafts keep stored keys; print absorbs at render time (zero writes on open).
  const tpl = selectOmTemplateFromLocked(locked);
  map = remapSeedIndexesOffGaps(map, tpl, {});

  return stripRedundantTocTitles(map);
}
