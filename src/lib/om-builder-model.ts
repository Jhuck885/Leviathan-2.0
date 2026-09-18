import type { CustomSection } from '@/components/OmSectionInsert';
import type { MediaMap } from '@/lib/om-media';
import { applyLocalMediaMirror } from '@/lib/om-local-media';
import { initialOmFields, initialOmMedia } from '@/lib/om-defaults';
import { resolveOmTemplate } from '@/lib/resolve-om-template';
import {
  type OmCoverData,
  type RevisionRow,
  emptyCover,
  defaultRevisionRows,
} from '@/lib/om-front-matter';
import {
  type SectionOverrides,
  emptySectionOverrides,
  normalizeSectionOverrides,
} from '@/lib/om-section-overrides';
import { rebucketCustomSections } from '@/lib/om-custom-buckets';
import { looksLikeWrittenSpec, docTypeNameFor } from '@/lib/om-wsp-detect';
import { coverDocTypeCode } from '@/lib/om-cover-project-number';

export interface OmBuilderContext {
  documentNumber: string;
  projectType: string;
  projectNumber: string;
  client: string;
  description: string;
  docType: string;
  docTypeName: string;
  revision: string;
  revisionLabel: string;
  wetTemplateId?: string;
  psTemplateId?: string;
  wspTemplateId?: string;
  blankDocument?: boolean;
}

export type FieldMap = Record<string, string>;

function truthyBlank(v: unknown): boolean {
  return v === true || v === 1 || v === '1' || v === 'true';
}

function filledFieldCount(fields?: Record<string, string> | null): number {
  if (!fields || typeof fields !== 'object') return 0;
  let n = 0;
  Object.values(fields).forEach((v) => {
    if (typeof v === 'string' && v.trim().length > 0) n += 1;
  });
  return n;
}

function draftHasPayload(draft: LoadedDraft | null): boolean {
  if (!draft) return false;
  if (filledFieldCount(draft.fields) > 1) return true;
  if (draft.customSections && typeof draft.customSections === 'object') {
    const n = Object.values(draft.customSections as Record<string, unknown[]>).reduce(
      (sum, list) => sum + (Array.isArray(list) ? list.length : 0),
      0
    );
    if (n > 0) return true;
  }
  return false;
}

export function normalizeContext(raw: Record<string, unknown>): OmBuilderContext | null {
  const documentNumber = String(raw.documentNumber || raw.num || '');
  if (!documentNumber) return null;
  const wetTemplateId = raw.wetTemplateId ? String(raw.wetTemplateId) : undefined;
  const psTemplateId = raw.psTemplateId ? String(raw.psTemplateId) : undefined;
  const wspTemplateId = raw.wspTemplateId ? String(raw.wspTemplateId) : undefined;
  const kind = coverDocTypeCode(documentNumber, String(raw.docType || raw.type || ''));
  const docType = kind || String(raw.docType || raw.type || '');
  const isWsp = looksLikeWrittenSpec({
    docType,
    documentNumber,
    blankDocument: raw.blankDocument,
  });
  const projectType = String(raw.projectType || raw.proj || '');
  const cpOmm = projectType.toUpperCase() === 'CP' && docType === 'OMM';
  const blankDocument = isWsp
    ? false
    : truthyBlank(raw.blankDocument) ||
      wetTemplateId === 'blank' ||
      psTemplateId === 'blank' ||
      cpOmm;
  return {
    documentNumber,
    projectType,
    projectNumber: String(raw.projectNumber || raw.projNum || ''),
    client: String(raw.client || ''),
    description: String(raw.description || raw.desc || ''),
    docType,
    docTypeName: isWsp ? 'Written Specs' : docTypeNameFor(docType) || String(raw.docTypeName || raw.typeName || ''),
    revision: String(raw.revision || raw.rev || ''),
    revisionLabel: String(raw.revisionLabel || ''),
    wetTemplateId: isWsp ? undefined : wetTemplateId,
    psTemplateId: isWsp ? undefined : psTemplateId,
    wspTemplateId: isWsp ? wspTemplateId : undefined,
    blankDocument,
  };
}

export function migrateCustoms(raw: unknown): Record<number, CustomSection[]> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<number, CustomSection[]> = {};
  Object.entries(raw as Record<string, unknown[]>).forEach(([k, list]) => {
    const major = parseInt(k, 10);
    if (!Array.isArray(list)) return;
    out[major] = list.map((item: any, i: number) => {
      const lvl: 1 | 2 | 3 = item.level === 1 ? 1 : item.level === 3 ? 3 : 2;
      return {
        id: String(item.id || 'c' + Date.now() + i),
        sectionNum: String(item.sectionNum || `${major}.${10 + i}`),
        title: String(item.title || 'Custom'),
        content: String(item.content || ''),
        level: lvl,
        insertAfter: item.insertAfter ? String(item.insertAfter) : undefined,
      };
    });
  });
  return rebucketCustomSections(out);
}

function tplOpts(
  projectType?: string,
  wetTemplateId?: string,
  psTemplateId?: string,
  blank?: boolean,
  docType?: string
) {
  return {
    wetTemplateId,
    psTemplateId,
    blankDocument: !!blank || wetTemplateId === 'blank' || psTemplateId === 'blank',
    docType,
  };
}

export function defaultOpenMajors(
  projectType?: string,
  wetTemplateId?: string,
  psTemplateId?: string,
  blank?: boolean,
  docType?: string
): Record<number, boolean> {
  const o: Record<number, boolean> = {};
  resolveOmTemplate(projectType, tplOpts(projectType, wetTemplateId, psTemplateId, blank, docType)).sectionGroups.forEach(
    (g) => {
      o[g.major] = true;
    }
  );
  return o;
}

export function defaultOpenSubs(
  projectType?: string,
  wetTemplateId?: string,
  psTemplateId?: string,
  blank?: boolean,
  docType?: string
): Record<string, boolean> {
  const o: Record<string, boolean> = {};
  resolveOmTemplate(projectType, tplOpts(projectType, wetTemplateId, psTemplateId, blank, docType)).sectionGroups.forEach(
    (g) => {
      g.subs.forEach((s) => {
        o[s.key] = true;
      });
    }
  );
  return o;
}

export type LoadedDraft = {
  fields?: Record<string, string>;
  customSections?: unknown;
  mediaMap?: MediaMap;
  cover?: Partial<OmCoverData>;
  revisionRows?: RevisionRow[];
  ctx?: Record<string, unknown>;
  sectionOverrides?: unknown;
  savedAt?: string;
  updatedAt?: string;
};

export function extractOverrides(draft: LoadedDraft | null): SectionOverrides {
  if (!draft) return emptySectionOverrides();
  if (draft.sectionOverrides) return normalizeSectionOverrides(draft.sectionOverrides);
  if (draft.ctx && typeof draft.ctx === 'object' && (draft.ctx as any).sectionOverrides) {
    return normalizeSectionOverrides((draft.ctx as any).sectionOverrides);
  }
  return emptySectionOverrides();
}

export function applyDraftToState(
  parsed: OmBuilderContext,
  draft: LoadedDraft | null,
  setters: {
    setFields: (v: FieldMap) => void;
    setMediaMap: (v: MediaMap) => void;
    setCustomSections: (v: Record<number, CustomSection[]>) => void;
    setCover: (v: OmCoverData) => void;
    setRevisionRows: (v: RevisionRow[]) => void;
    setCtx: (v: OmBuilderContext) => void;
    setSectionOverrides: (v: SectionOverrides) => void;
  }
) {
  const incomingWsp = looksLikeWrittenSpec({
    docType: parsed.docType,
    documentNumber: parsed.documentNumber,
    blankDocument: parsed.blankDocument,
  });
  const kind = coverDocTypeCode(parsed.documentNumber, parsed.docType);
  const incomingBlank =
    !incomingWsp &&
    (!!parsed.blankDocument || ((parsed.projectType || '').toUpperCase() === 'CP' && kind === 'OMM'));
  let ctx = parsed;

  if (!incomingBlank && incomingWsp && draft?.ctx && typeof draft.ctx === 'object') {
    const fromServer = normalizeContext({ ...draft.ctx, documentNumber: parsed.documentNumber });
    if (fromServer) {
      ctx = {
        ...fromServer,
        documentNumber: parsed.documentNumber || fromServer.documentNumber,
        docType: 'WSP',
        wetTemplateId: parsed.wetTemplateId || fromServer.wetTemplateId,
        psTemplateId: parsed.psTemplateId || fromServer.psTemplateId,
        wspTemplateId: parsed.wspTemplateId || fromServer.wspTemplateId,
        blankDocument: false,
      };
    }
  }

  if (incomingBlank) {
    ctx = {
      ...parsed,
      docType: kind || parsed.docType,
      docTypeName: docTypeNameFor(kind || parsed.docType),
      blankDocument: true,
      wspTemplateId: undefined,
    };
  }

  setters.setCtx(ctx);
  setters.setSectionOverrides(incomingBlank ? emptySectionOverrides() : extractOverrides(draft));
  setters.setFields(
    initialOmFields(
      {
        projectType: ctx.projectType,
        description: ctx.description,
        client: ctx.client,
        wetTemplateId: ctx.wetTemplateId,
        psTemplateId: ctx.psTemplateId,
        blankDocument: incomingBlank || !!ctx.blankDocument,
        docType: ctx.docType,
        documentNumber: ctx.documentNumber,
      },
      incomingBlank ? null : draft?.fields || null
    )
  );
  const mergedMedia = incomingBlank
    ? {}
    : applyLocalMediaMirror(ctx.documentNumber, draft?.mediaMap || {});
  setters.setMediaMap(
    initialOmMedia(ctx.projectType, mergedMedia, incomingBlank || !!ctx.blankDocument, ctx.psTemplateId)
  );
  if (!incomingBlank && draft?.customSections) {
    setters.setCustomSections(migrateCustoms(draft.customSections));
  } else {
    setters.setCustomSections({});
  }
  if (!incomingBlank && draft?.cover && typeof draft.cover === 'object') {
    setters.setCover({ ...emptyCover(), ...draft.cover });
  } else if (incomingBlank) {
    setters.setCover(emptyCover());
  }
  if (!incomingBlank && Array.isArray(draft?.revisionRows) && draft.revisionRows.length) {
    setters.setRevisionRows(draft.revisionRows);
  } else {
    setters.setRevisionRows(defaultRevisionRows(ctx));
  }
}
