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
import { isWspDocType } from '@/lib/om-template-wsp';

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

function numberIsWsp(num?: string): boolean {
  return /(?:-|\u2013|\u2014)WSP(?:-|\u2013|\u2014)/i.test(String(num || ''));
}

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
  let docType = String(raw.docType || raw.type || '');
  if (numberIsWsp(documentNumber) || isWspDocType(docType)) {
    docType = 'WSP';
  }
  const isWsp = docType === 'WSP';
  const blankDocument = isWsp
    ? wspTemplateId === 'wsp-blank' && truthyBlank(raw.blankDocument)
    : truthyBlank(raw.blankDocument) || wetTemplateId === 'blank' || psTemplateId === 'blank';
  return {
    documentNumber,
    projectType: String(raw.projectType || raw.proj || ''),
    projectNumber: String(raw.projectNumber || raw.projNum || ''),
    client: String(raw.client || ''),
    description: String(raw.description || raw.desc || ''),
    docType,
    docTypeName: isWsp
      ? String(raw.docTypeName || raw.typeName || 'Written Specs')
      : String(raw.docTypeName || raw.typeName || ''),
    revision: String(raw.revision || raw.rev || ''),
    revisionLabel: String(raw.revisionLabel || ''),
    wetTemplateId: isWsp ? undefined : wetTemplateId,
    psTemplateId: isWsp ? undefined : psTemplateId,
    wspTemplateId,
    blankDocument: isWsp ? false : blankDocument,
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
  const incomingWsp = numberIsWsp(parsed.documentNumber) || isWspDocType(parsed.docType);
  const incomingBlank = !!parsed.blankDocument && !incomingWsp;
  const savedWins = !incomingBlank && incomingWsp && draftHasPayload(draft);
  let ctx = parsed;

  if (!incomingBlank && draft?.ctx && typeof draft.ctx === 'object') {
    const fromServer = normalizeContext({ ...draft.ctx, documentNumber: parsed.documentNumber });
    if (fromServer) {
      const serverWsp = isWspDocType(fromServer.docType) || numberIsWsp(fromServer.documentNumber);
      ctx = {
        ...fromServer,
        documentNumber: parsed.documentNumber || fromServer.documentNumber,
        docType: incomingWsp || serverWsp ? 'WSP' : parsed.docType || fromServer.docType,
        wetTemplateId: parsed.wetTemplateId || fromServer.wetTemplateId,
        psTemplateId: parsed.psTemplateId || fromServer.psTemplateId,
        wspTemplateId: parsed.wspTemplateId || fromServer.wspTemplateId,
        blankDocument: savedWins ? false : parsed.blankDocument || fromServer.blankDocument,
      };
    }
  }

  if (incomingBlank) {
    ctx = { ...parsed, blankDocument: true };
  } else if (numberIsWsp(ctx.documentNumber) || isWspDocType(ctx.docType)) {
    ctx = { ...ctx, docType: 'WSP', blankDocument: false, psTemplateId: undefined };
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
  } else {
    setters.setCover(emptyCover());
  }
  if (!incomingBlank && Array.isArray(draft?.revisionRows) && draft.revisionRows.length) {
    setters.setRevisionRows(draft.revisionRows);
  } else {
    setters.setRevisionRows(defaultRevisionRows(ctx));
  }
}
