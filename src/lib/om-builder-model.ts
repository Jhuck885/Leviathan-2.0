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
  blankDocument?: boolean;
}

export type FieldMap = Record<string, string>;

export function normalizeContext(raw: Record<string, unknown>): OmBuilderContext | null {
  const documentNumber = String(raw.documentNumber || raw.num || '');
  if (!documentNumber) return null;
  const wetTemplateId = raw.wetTemplateId ? String(raw.wetTemplateId) : undefined;
  const psTemplateId = raw.psTemplateId ? String(raw.psTemplateId) : undefined;
  const blankDocument =
    raw.blankDocument === true || wetTemplateId === 'blank' || psTemplateId === 'blank';
  return {
    documentNumber,
    projectType: String(raw.projectType || raw.proj || ''),
    projectNumber: String(raw.projectNumber || raw.projNum || ''),
    client: String(raw.client || ''),
    description: String(raw.description || raw.desc || ''),
    docType: String(raw.docType || raw.type || ''),
    docTypeName: String(raw.docTypeName || raw.typeName || ''),
    revision: String(raw.revision || raw.rev || ''),
    revisionLabel: String(raw.revisionLabel || ''),
    wetTemplateId,
    psTemplateId,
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

function tplOpts(projectType?: string, wetTemplateId?: string, psTemplateId?: string, blank?: boolean) {
  return {
    wetTemplateId,
    psTemplateId,
    blankDocument: !!blank || wetTemplateId === 'blank' || psTemplateId === 'blank',
  };
}

export function defaultOpenMajors(
  projectType?: string,
  wetTemplateId?: string,
  psTemplateId?: string,
  blank?: boolean
): Record<number, boolean> {
  const o: Record<number, boolean> = {};
  resolveOmTemplate(projectType, tplOpts(projectType, wetTemplateId, psTemplateId, blank)).sectionGroups.forEach(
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
  blank?: boolean
): Record<string, boolean> {
  const o: Record<string, boolean> = {};
  resolveOmTemplate(projectType, tplOpts(projectType, wetTemplateId, psTemplateId, blank)).sectionGroups.forEach(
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
  let ctx = parsed;
  if (draft?.ctx && typeof draft.ctx === 'object') {
    const fromServer = normalizeContext(draft.ctx);
    if (fromServer) {
      ctx = {
        ...fromServer,
        documentNumber: parsed.documentNumber || fromServer.documentNumber,
        wetTemplateId: parsed.wetTemplateId || fromServer.wetTemplateId,
        psTemplateId: parsed.psTemplateId || fromServer.psTemplateId,
        blankDocument: parsed.blankDocument || fromServer.blankDocument,
      };
    }
  }
  setters.setCtx(ctx);
  setters.setSectionOverrides(extractOverrides(draft));
  setters.setFields(
    initialOmFields(
      {
        projectType: ctx.projectType,
        description: ctx.description,
        client: ctx.client,
        wetTemplateId: ctx.wetTemplateId,
        psTemplateId: ctx.psTemplateId,
        blankDocument: ctx.blankDocument,
        docType: ctx.docType,
      },
      ctx.blankDocument ? { s1: draft?.fields?.s1 || '' } : draft?.fields || null
    )
  );
  const mergedMedia = applyLocalMediaMirror(
    ctx.documentNumber,
    ctx.blankDocument ? {} : draft?.mediaMap || {}
  );
  setters.setMediaMap(
    initialOmMedia(ctx.projectType, mergedMedia, !!ctx.blankDocument, ctx.psTemplateId)
  );
  if (ctx.blankDocument) {
    setters.setCustomSections(migrateCustoms(draft?.customSections || {}));
  } else if (draft?.customSections) {
    setters.setCustomSections(migrateCustoms(draft.customSections));
  }
  if (draft?.cover && typeof draft.cover === 'object') {
    setters.setCover({ ...emptyCover(), ...draft.cover });
  }
  if (Array.isArray(draft?.revisionRows) && draft.revisionRows.length) {
    setters.setRevisionRows(draft.revisionRows);
  } else {
    setters.setRevisionRows(defaultRevisionRows(ctx));
  }
}
