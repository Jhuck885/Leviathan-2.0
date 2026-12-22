import type { CustomSection } from '@/components/OmSectionInsert';
import type { MediaMap } from '@/lib/om-media';
import { sectionTextBoxes, textAlignOf } from '@/lib/om-media';
import { applyLocalMediaMirror } from '@/lib/om-local-media';
import { initialOmFields, initialOmMedia } from '@/lib/om-defaults';
import { selectOmTemplate } from '@/lib/om-template-select';
import { persistableBodyFontSize } from './om-body-typo';
import {
  type OmCoverData,
  type RevisionRow,
  emptyCover,
  newCover,
  defaultRevisionRows,
} from '@/lib/om-front-matter';
import {
  type SectionOverrides,
  emptySectionOverrides,
  normalizeSectionOverrides,
} from '@/lib/om-section-overrides';
import { rebucketCustomSections, refileCustomBuckets, isSoloPage } from '@/lib/om-custom-buckets';
import { isParentBodyDuplicate, parentNumForTitle, shownParentByTemplate } from '@/lib/om-section-numbering';
import { fieldIdFromSectionNum } from '@/lib/om-parent-body';
import { majorBodyFieldId, type SectionLevel } from '@/lib/om-template';
import { looksLikeWrittenSpec, docTypeNameFor } from '@/lib/om-wsp-detect';
import { coverDocTypeCode } from '@/lib/om-cover-project-number';
import { DEFAULT_CP_TEMPLATE_ID, isCpVmsTemplate } from '@/lib/om-cp-templates';
import { bookIdentityDetail } from '@/lib/om-book-identity';
import { manualStatusFields, type ManualStatus } from '@/lib/om-unnumbered';
import { isPsWtp } from '@/lib/om-ps-templates';
import type { PersistableDraftSlice } from '@/lib/om-persist-baseline';
import { WTP_HIDDEN, WTP_TITLES } from '@/lib/om-presets/ftx-wtp-verbiage';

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
  /** Label only (Master/Working) for an unnumbered manual; see om-unnumbered.ts. */
  manualStatus?: ManualStatus;
  /** A numbered Master: the number it was given (see keptManualStatus). */
  masterNumber?: string;
  /** Owner-set picker name for a Master (ctx.masterName; same key publishToMaster writes). */
  masterName?: string;
  /** Redacted Master GET carries role after the label was stripped (PLAN §2c). */
  role?: 'master' | 'working' | 'document';
  /** Per-book body text size (px). Omitted at default so open never dirties. */
  bodyFontSize?: number;
  /** Set on books stored by open-new (template, not Master): no stock Attachment Index at open. */
  noStockAttachIndex?: true;
  /**
   * The Master a Working copy was made from (ctx.workingOf). Read for the brand only. It is a
   * server-owned link key (preserveLinkCtx keeps the stored value on every save) and is not in
   * ctxPersist, so carrying it never dirties or rewrites a book.
   */
  workingOf?: string;
  /** Exact copy: the outline is the source book's, not the new number's built-in sections. */
  sourceOutline?: true;
}

export type FieldMap = Record<string, string>;

function filledFieldCount(fields?: Record<string, string> | null): number {
  if (!fields || typeof fields !== 'object') return 0;
  let n = 0;
  Object.values(fields).forEach((v) => {
    if (typeof v === 'string' && v.trim().length > 0) n += 1;
  });
  return n;
}

/** Custom section as stored in a draft (JSON, so fields may be missing). */
type StoredCustomSection = {
  id?: string;
  level?: number;
  sectionNum?: string;
  title?: string;
  content?: string;
  insertAfter?: string;
  insertBefore?: string;
  box?: boolean;
  align?: unknown;
  border?: boolean;
  page?: boolean;
  titleRich?: unknown;
  titleBoldMarks?: unknown;
  unlockedFrom?: unknown;
};

export type LoadedDraft = {
  role?: 'master' | 'working' | 'document';
  fields?: Record<string, string>;
  customSections?: unknown;
  mediaMap?: MediaMap;
  cover?: Partial<OmCoverData>;
  revisionRows?: RevisionRow[];
  ctx?: Record<string, unknown>;
  sectionOverrides?: unknown;
  savedAt?: string;
  updatedAt?: string;
  /** When the saved book was first created (server row), dating its default revision row. */
  createdAt?: string;
};

export function draftHasPayload(draft: LoadedDraft | null): boolean {
  if (!draft) return false;
  if (filledFieldCount(draft.fields) > 0) return true;
  if (draft.customSections && typeof draft.customSections === 'object') {
    const n = Object.values(draft.customSections as Record<string, unknown[]>).reduce(
      (sum, list) => sum + (Array.isArray(list) ? list.length : 0),
      0
    );
    if (n > 0) return true;
  }
  if (draft.mediaMap && typeof draft.mediaMap === 'object') {
    const has = Object.values(draft.mediaMap).some((m) => {
      if (!m) return false;
      return (
        !!(m.images && m.images.length) ||
        !!(m.tables && m.tables.length) ||
        !!(m.alerts && m.alerts.length) ||
        !!(m.hmiPlates && m.hmiPlates.length)
      );
    });
    if (has) return true;
  }
  if (draft.cover && typeof draft.cover === 'object') {
    const c = draft.cover;
    if (String(c.projectTitle || '').trim()) return true;
    if (String(c.systemSpecs || '').trim()) return true;
    if (String(c.systemImageDataUrl || '').trim()) return true;
    if (String(c.logoDataUrl || '').trim()) return true;
    const banner = String(c.bannerTitle || '').trim();
    if (banner && banner.toUpperCase() !== 'TITLE') return true;
  }
  return false;
}

export function normalizeContext(raw: Record<string, unknown>): OmBuilderContext | null {
  const documentNumber = String(raw.documentNumber || raw.num || '');
  if (!documentNumber) return null;
  // Division, kind and template ids: the shared reading every builder and the save guard use.
  const { identity, kind, isWsp } = bookIdentityDetail(raw, documentNumber);
  return {
    documentNumber,
    projectType: identity.projectType,
    projectNumber: String(raw.projectNumber || raw.projNum || ''),
    client: String(raw.client || ''),
    description: String(raw.description || raw.desc || ''),
    docType: identity.docType,
    docTypeName: kind === 'PCN'
      ? 'Project Change Notification'
      : isWsp
        ? 'Written Specs'
        : docTypeNameFor(kind || String(raw.docType || '')) || String(raw.docTypeName || raw.typeName || ''),
    revision: String(raw.revision || raw.rev || ''),
    revisionLabel: String(raw.revisionLabel || ''),
    wetTemplateId: identity.wetTemplateId,
    psTemplateId: identity.psTemplateId,
    wspTemplateId: identity.wspTemplateId,
    blankDocument: identity.blankDocument,
    // Label only. An unnumbered manual is Master or Working; a numbered book is a Master only on the
    // number it was given, so a context copied from a Master onto a new number is not one.
    ...manualStatusFields(raw, documentNumber),
    // Owner-set Master picker name (publishToMaster / saveCopyAsMaster write ctx.masterName).
    // Must survive normalizeContext so the builder header and NAME field show it after open.
    ...(typeof raw.masterName === 'string' && raw.masterName.trim()
      ? { masterName: raw.masterName.trim() }
      : {}),
    ...(raw.noStockAttachIndex === true ? { noStockAttachIndex: true as const } : {}),
    ...(typeof raw.workingOf === 'string' && raw.workingOf.trim() ? { workingOf: raw.workingOf.trim() } : {}),
    // Persist only a non-default body size; opening never invents the field.
    ...(persistableBodyFontSize(raw.bodyFontSize)
      ? { bodyFontSize: persistableBodyFontSize(raw.bodyFontSize) }
      : {}),
    ...(raw.sourceOutline === true || raw.sourceOutline === 'true' || raw.sourceOutline === 1
      ? { sourceOutline: true as const }
      : {}),
  };
}

/** A stored entry's level: 1 to 4 as saved; anything else from the number's depth (2.2.1 -> 3), 2 to 4. */
export function storedLevel(level: unknown, sectionNum: string): SectionLevel {
  if (level === 1 || level === 2 || level === 3 || level === 4) return level;
  const depth = String(sectionNum || '').split('.').filter((p) => p.trim() !== '').length;
  return Math.min(4, Math.max(2, depth)) as SectionLevel;
}

export function migrateCustoms(raw: unknown): Record<number, CustomSection[]> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<number, CustomSection[]> = {};
  Object.entries(raw as Record<string, unknown[]>).forEach(([k, list]) => {
    const major = parseInt(k, 10);
    if (!Array.isArray(list)) return;
    out[major] = list.map((raw, i: number) => {
      const item = raw as StoredCustomSection;
      const sectionNum = String(item.sectionNum || `${major}.${10 + i}`);
      const lvl = storedLevel(item.level, sectionNum);
      const storedTitle = String(item.title || '');
      const anchor = item.insertAfter ? String(item.insertAfter) : '';
      const isBox =
        item.box === true ||
        (lvl !== 1 && !!anchor && anchor === sectionNum && (storedTitle === '' || storedTitle === 'Custom'));
      const solo = isSoloPage(item);
      // A page before a section stores that section's number (or a custom section's id); anything else loads as a front page.
      const rawBefore: unknown = (item as { insertBefore?: unknown }).insertBefore;
      const beforeText = typeof rawBefore === 'string' || typeof rawBefore === 'number' ? String(rawBefore).trim() : '';
      // An unknown number or id is kept as it is (the page shows in the Standalone list and prints at the end).
      const before = solo && (/^\d+(\.\d+)*$/.test(beforeText) || (/^[A-Za-z][\w-]*$/.test(beforeText) && beforeText !== 'front')) ? beforeText : '';
      const badBefore = solo && !before && rawBefore !== undefined && rawBefore !== null && rawBefore !== '';
      const align = textAlignOf(item.align);
      return {
        id: String(item.id || 'c' + Date.now() + i),
        sectionNum: solo ? '0' : sectionNum,
        title: isBox || solo ? (storedTitle === 'Custom' ? '' : storedTitle) : storedTitle || 'Custom',
        content: String(item.content || ''),
        level: lvl,
        insertAfter: before ? undefined : badBefore ? 'front' : anchor || (solo ? 'front' : undefined),
        ...(before ? { insertBefore: before } : {}),
        ...(isBox ? { box: true as const, align, border: item.border !== false } : {}),
        ...(solo ? { page: true as const } : {}),
        ...(solo && typeof item.titleRich === 'string' ? { titleRich: item.titleRich } : {}),
        ...(solo && typeof item.titleRich === 'string' && item.titleBoldMarks === true ? { titleBoldMarks: true } : {}),
        ...(!solo && !isBox && typeof item.unlockedFrom === 'string' && item.unlockedFrom ? { unlockedFrom: item.unlockedFrom } : {}),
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
  docType?: string,
  documentNumber?: string,
  wspTemplateId?: string,
  sourceOutline?: unknown
) {
  return {
    wetTemplateId,
    psTemplateId,
    blankDocument: !!blank || wetTemplateId === 'blank' || psTemplateId === 'blank' || wspTemplateId === 'wsp-blank',
    docType,
    documentNumber,
    wspTemplateId,
    sourceOutline,
  };
}

export function defaultOpenMajors(
  projectType?: string,
  wetTemplateId?: string,
  psTemplateId?: string,
  blank?: boolean,
  docType?: string,
  documentNumber?: string,
  wspTemplateId?: string,
  sourceOutline?: unknown
): Record<number, boolean> {
  const o: Record<number, boolean> = {};
  selectOmTemplate(
    projectType,
    tplOpts(projectType, wetTemplateId, psTemplateId, blank, docType, documentNumber, wspTemplateId, sourceOutline)
  ).sectionGroups.forEach((g) => {
    o[g.major] = true;
  });
  return o;
}

export function defaultOpenSubs(
  projectType?: string,
  wetTemplateId?: string,
  psTemplateId?: string,
  blank?: boolean,
  docType?: string,
  documentNumber?: string,
  wspTemplateId?: string,
  sourceOutline?: unknown
): Record<string, boolean> {
  const o: Record<string, boolean> = {};
  selectOmTemplate(
    projectType,
    tplOpts(projectType, wetTemplateId, psTemplateId, blank, docType, documentNumber, wspTemplateId, sourceOutline)
  ).sectionGroups.forEach((g) => {
    g.subs.forEach((s) => {
      o[s.key] = true;
    });
  });
  return o;
}

export function extractOverrides(draft: LoadedDraft | null): SectionOverrides {
  if (!draft) return emptySectionOverrides();
  if (draft.sectionOverrides) return normalizeSectionOverrides(draft.sectionOverrides);
  if (draft.ctx && typeof draft.ctx === 'object' && draft.ctx.sectionOverrides) {
    return normalizeSectionOverrides(draft.ctx.sectionOverrides);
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
): PersistableDraftSlice {
  const incomingWsp = looksLikeWrittenSpec({
    docType: parsed.docType,
    documentNumber: parsed.documentNumber,
    blankDocument: parsed.blankDocument,
  });
  const kind = coverDocTypeCode(parsed.documentNumber, parsed.docType);
  const hasWork = draftHasPayload(draft);
  // A Blank document stays blank: a CP O&M started blank is never turned back into the CP VMS outline.
  const parsedBlank = !!parsed.blankDocument;
  const vms =
    !parsedBlank &&
    (isCpVmsTemplate(parsed.psTemplateId) ||
      ((parsed.projectType || '').toUpperCase() === 'CP' && kind === 'OMM' && parsed.psTemplateId !== 'blank'));
  const firstOpenBlank =
    !hasWork && !incomingWsp && !vms && !!parsed.blankDocument;
  let ctx = parsed;

  // A blank launcher context is still a WSP book when its number or docType says so; the saved
  // book's identity must win there too (looksLikeWrittenSpec is false for any blank).
  const wspBook = incomingWsp || (parsedBlank && looksLikeWrittenSpec({ docType: parsed.docType, documentNumber: parsed.documentNumber }));
  if (!firstOpenBlank && wspBook && draft?.ctx && typeof draft.ctx === 'object') {
    const fromServer = normalizeContext({ ...draft.ctx, documentNumber: parsed.documentNumber });
    if (fromServer) {
      ctx = {
        ...fromServer,
        documentNumber: parsed.documentNumber || fromServer.documentNumber,
        docType: 'WSP',
        // The saved book's identity wins over a stale launcher context.
        wetTemplateId: fromServer.wetTemplateId || parsed.wetTemplateId,
        psTemplateId: fromServer.psTemplateId || parsed.psTemplateId,
        wspTemplateId: fromServer.wspTemplateId || parsed.wspTemplateId,
        blankDocument: !!(fromServer.blankDocument ?? parsed.blankDocument),
      };
    }
  }

  if (firstOpenBlank) {
    ctx = {
      ...parsed,
      docType: kind || parsed.docType,
      docTypeName: docTypeNameFor(kind || parsed.docType),
      blankDocument: true,
      wspTemplateId: undefined,
    };
  } else if (hasWork || vms) {
    // Keep the saved WSP identity merged above: spread the merged ctx, not the launcher's parsed.
    ctx = {
      ...ctx,
      blankDocument: vms ? false : ctx.blankDocument,
      psTemplateId: vms ? ctx.psTemplateId || DEFAULT_CP_TEMPLATE_ID : ctx.psTemplateId,
    };
  }

  // Opened by key only: keep the saved label (Master or Working unnumbered; numbered, only the
  // Master saved on this very number, never one seeded from another book).
  if (!ctx.manualStatus) {
    const saved = manualStatusFields(draft?.ctx as Record<string, unknown> | undefined, ctx.documentNumber);
    if (saved.manualStatus) ctx = { ...ctx, ...saved };
  }
  // Same for the Master picker name: boot/normalize can omit it when the launcher only had the key.
  // draft.ctx.masterName is what publishToMaster / saveCopyAsMaster persist.
  if (!String(ctx.masterName || '').trim()) {
    const fromDraft = String((draft?.ctx as { masterName?: unknown } | undefined)?.masterName || '').trim();
    if (fromDraft) ctx = { ...ctx, masterName: fromDraft };
  }
  // New-book marker lives on the stored book (draft.ctx); the launch context may not carry it.
  if ((draft?.ctx as { noStockAttachIndex?: unknown } | undefined)?.noStockAttachIndex === true && !ctx.noStockAttachIndex) {
    ctx = { ...ctx, noStockAttachIndex: true };
  }
  // Non-owner Master public view strips manualStatus; keep role so bookRole stays master.
  const draftRole =
    (draft as { role?: unknown } | null)?.role ??
    (draft?.ctx as { role?: unknown } | undefined)?.role;
  if (draftRole === 'master' && ctx.role !== 'master') {
    ctx = { ...ctx, role: 'master' };
  }

  setters.setCtx(ctx);
  const rawOverrides = firstOpenBlank ? emptySectionOverrides() : extractOverrides(draft);
  const savedOverrides = !!(
    draft &&
    (draft.sectionOverrides ||
      (draft.ctx &&
        typeof draft.ctx === 'object' &&
        (draft.ctx as { sectionOverrides?: unknown }).sectionOverrides))
  );
  if (!firstOpenBlank && isPsWtp(ctx.psTemplateId) && !savedOverrides) {
    rawOverrides.hidden = [...WTP_HIDDEN];
    rawOverrides.titles = { ...rawOverrides.titles, ...WTP_TITLES };
  }
  const openedCustoms =
    !firstOpenBlank && draft?.customSections ? migrateCustoms(draft.customSections) : {};
  const tplForNumbers = selectOmTemplate(ctx.projectType, {
    wetTemplateId: ctx.wetTemplateId,
    psTemplateId: ctx.psTemplateId,
    blankDocument: !!ctx.blankDocument,
    docType: ctx.docType,
    documentNumber: ctx.documentNumber,
    wspTemplateId: ctx.wspTemplateId,
    sourceOutline: ctx.sourceOutline,
  });
  // Load is pure: persisted numbers stay byte-identical to the stored draft.
  // Reflow densify is never written on open — only user actions (insert/delete/move/
  // renumber/level) persist reflowed numbers as that action's result. Display
  // consumers read stored maps as-is (gapped or not).
  const nextOverrides: SectionOverrides = firstOpenBlank
    ? emptySectionOverrides()
    : { ...rawOverrides, numbers: { ...(rawOverrides.numbers || {}) } };
  setters.setSectionOverrides(nextOverrides);
  const fieldPatches: Record<string, string> = {};
  const mediaMoves: { from: string; to: string }[] = [];
  const boxMoves: { pid: string; content: string; align: 'left' | 'center' | 'right' | 'justify'; border: boolean }[] = [];
  const keptCustoms: Record<number, CustomSection[]> = {};
  Object.entries(openedCustoms).forEach(([k, list]) => {
    const bucket = parseInt(k, 10) || 0;
    (list || []).forEach((s) => {
      if (isSoloPage(s)) {
        if (!keptCustoms[0]) keptCustoms[0] = [];
        keptCustoms[0].push({ ...s, page: true, sectionNum: '0', level: 1 });
        return;
      }
      if (s.box) {
        const anchor = String(s.insertAfter || s.sectionNum || '').replace(/\.0$/, '');
        const majorN = parseInt(anchor.split('.')[0], 10) || 0;
        const pid = !anchor || !anchor.includes('.') ? majorBodyFieldId(majorN) : fieldIdFromSectionNum(anchor);
        if (pid) {
          boxMoves.push({
            pid,
            content: s.content || '',
            align: textAlignOf(s.align),
            border: s.border !== false,
          });
        }
        return;
      }
      if (isParentBodyDuplicate(s, tplForNumbers.parentHeadings, shownParentByTemplate(tplForNumbers.parentHeadings, nextOverrides.numbers))) {
        const parentNum = parentNumForTitle(s.title || '', tplForNumbers.parentHeadings);
        const pid = parentNum ? fieldIdFromSectionNum(parentNum) : '';
        if (pid && (s.content || '').trim()) fieldPatches[pid] = s.content;
        if (pid) mediaMoves.push({ from: s.id, to: pid });
        return;
      }
      if (!keptCustoms[bucket]) keptCustoms[bucket] = [];
      keptCustoms[bucket].push(s);
    });
  });
  const openedFields = initialOmFields(
    {
      projectType: ctx.projectType,
      description: ctx.description,
      client: ctx.client,
      wetTemplateId: ctx.wetTemplateId,
      psTemplateId: ctx.psTemplateId,
      wspTemplateId: ctx.wspTemplateId,
      blankDocument: !!ctx.blankDocument,
      docType: ctx.docType,
      documentNumber: ctx.documentNumber,
      sourceOutline: ctx.sourceOutline,
    },
    firstOpenBlank ? null : draft?.fields || null
  );
  Object.entries(fieldPatches).forEach(([id, text]) => {
    if (!(openedFields[id] || '').trim()) openedFields[id] = text;
  });
  setters.setFields(openedFields);
  const mergedMedia = firstOpenBlank
    ? {}
    : applyLocalMediaMirror(ctx.documentNumber, draft?.mediaMap || {});
  mediaMoves.forEach(({ from, to }) => {
    const src = mergedMedia[from];
    if (!src) return;
    const dest = mergedMedia[to] || { images: [], tables: [], alerts: [], pdfs: [], hmiPlates: [] };
    mergedMedia[to] = {
      images: [...(dest.images || []), ...(src.images || [])],
      tables: [...(dest.tables || []), ...(src.tables || [])],
      alerts: [...(dest.alerts || []), ...(src.alerts || [])],
      pdfs: [...(dest.pdfs || []), ...(src.pdfs || [])],
      hmiPlates: [...(dest.hmiPlates || []), ...(src.hmiPlates || [])],
      ...(sectionTextBoxes(dest).length ? { textBoxes: sectionTextBoxes(dest) } : {}),
      ...(dest.bodyAlign ? { bodyAlign: dest.bodyAlign } : {}),
    };
    delete mergedMedia[from];
  });
  boxMoves.forEach((box) => {
    const dest = mergedMedia[box.pid] || { images: [], tables: [], alerts: [], pdfs: [], hmiPlates: [] };
    const boxes = sectionTextBoxes(dest);
    if (boxes.some((row) => row.content === box.content && (box.content || '').trim())) return;
    const rest = { ...dest };
    delete rest.textBox;
    mergedMedia[box.pid] = {
      ...rest,
      textBoxes: [
        ...boxes,
        { id: 'tb' + box.pid + boxes.length, content: box.content, align: box.align, border: box.border },
      ],
    };
  });
  const nextMediaEarly = initialOmMedia(
    ctx.projectType,
    mergedMedia,
    !!ctx.blankDocument,
    ctx.psTemplateId,
    ctx.wetTemplateId,
    ctx.docType,
    ctx.documentNumber,
    { stockAttachIndex: !ctx.noStockAttachIndex, sourceOutline: ctx.sourceOutline, wspTemplateId: ctx.wspTemplateId }
  );
  setters.setMediaMap(nextMediaEarly);
  const nextCustoms: Record<number, CustomSection[]> =
    !firstOpenBlank && draft?.customSections
      ? refileCustomBuckets(rebucketCustomSections(keptCustoms), {
          fixed: tplForNumbers.fixed,
          numberOverrides: rawOverrides.numbers || {},
          hiddenIds: rawOverrides.hidden,
        })
      : {};
  setters.setCustomSections(nextCustoms);
  const nextCover: OmCoverData =
    !firstOpenBlank && draft?.cover && typeof draft.cover === 'object' && Object.keys(draft.cover).length
      ? { ...emptyCover(), ...draft.cover }
      : newCover();
  setters.setCover(nextCover);
  const nextRevisions: RevisionRow[] =
    !firstOpenBlank && Array.isArray(draft?.revisionRows) && draft.revisionRows.length
      ? draft.revisionRows
      : defaultRevisionRows(ctx, firstOpenBlank ? undefined : draft?.createdAt);
  setters.setRevisionRows(nextRevisions);
  // openedFields + nextMediaEarly already set above; return the persistable open snapshot for AutoSave baseline.
  return {
    fields: openedFields,
    customSections: nextCustoms,
    sectionOverrides: nextOverrides,
    cover: nextCover,
    revisionRows: nextRevisions,
    mediaMap: nextMediaEarly,
    ctxPersist: {
      documentNumber: ctx.documentNumber,
      projectType: ctx.projectType,
      docType: ctx.docType,
      wetTemplateId: ctx.wetTemplateId,
      psTemplateId: ctx.psTemplateId,
      wspTemplateId: ctx.wspTemplateId,
      blankDocument: ctx.blankDocument,
      ...(ctx.sourceOutline ? { sourceOutline: true as const } : {}),
      ...(persistableBodyFontSize(ctx.bodyFontSize)
        ? { bodyFontSize: persistableBodyFontSize(ctx.bodyFontSize) }
        : {}),
    },
  };
}
