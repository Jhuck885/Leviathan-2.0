import type { CustomSection } from '@/components/OmSectionInsert';
import type { MediaMap } from '@/lib/om-media';
import { sectionTextBoxes, textAlignOf } from '@/lib/om-media';
import { bodyContentCount } from '@/lib/book-body-content';
import { applyLocalMediaMirror } from '@/lib/om-local-media';
import { initialOmFields, initialOmMedia } from '@/lib/om-defaults';
import { selectBookTemplate, type BookTemplateInput } from '@/lib/om-template-select';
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
import { lockSession } from '@/lib/om-division-lock';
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
}

export type FieldMap = Record<string, string>;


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

/**
 * The book holds content: body content by the one rule (bodyContentCount: text, added sections and
 * tables with text, pictures, notes, plates, PDFs, text boxes with text), or a filled cover. Decides
 * stock text and the blank flag only: a blank book without content gets no stock text and stays
 * blank. Whether the stored book is kept on open is draftKeepsWork.
 */
export function draftHasPayload(draft: LoadedDraft | null): boolean {
  if (!draft) return false;
  if (bodyContentCount(draft) > 0) return true;
  return coverHasWork(draft);
}

const hasEntries = (v: unknown) => !!v && typeof v === 'object' && Object.keys(v as object).length > 0;

/** No value: absent, '', an empty list or an empty object. A stored key holding one is what a fresh blank stores. */
function isUnsetValue(v: unknown): boolean {
  if (v === undefined || v === '') return true;
  if (Array.isArray(v)) return v.length === 0;
  return !!v && typeof v === 'object' && Object.keys(v as object).length === 0;
}

/** Keys the File > Blank payload (om-start-blank) stores on its cover; not cover settings. */
const BLANK_PAYLOAD_COVER_KEYS = new Set(['documentNumber', 'systemLine', 'logoScale', 'systemImageScale']);

/**
 * The cover differs from what a fresh blank stores (newCover, or emptyCover for a cover saved
 * without its gaps): a title (or a cleared one, null), specs, pictures, the number lines, gaps,
 * logo or picture size, the banner, revision columns, header labels or widths, the issue legend.
 */
function coverChanged(cover: unknown): boolean {
  if (!cover || typeof cover !== 'object') return false;
  const fresh = newCover() as unknown as Record<string, unknown>;
  const empty = emptyCover() as unknown as Record<string, unknown>;
  return Object.entries(cover as Record<string, unknown>).some(([key, v]) => {
    if (BLANK_PAYLOAD_COVER_KEYS.has(key)) return false;
    if (key in fresh) return v !== fresh[key] && v !== empty[key] && !(v === undefined);
    return !isUnsetValue(v);
  });
}

/**
 * The revision rows differ from the one default row a fresh blank stores (defaultRevisionRows: dated
 * the day the book was created, or the day it was opened before its first save).
 */
function revisionRowsChanged(draft: LoadedDraft): boolean {
  const rows = draft.revisionRows;
  if (!Array.isArray(rows) || rows.length === 0) return false;
  if (rows.length > 1) return true;
  const row = rows[0] as unknown as Record<string, unknown>;
  const dctx = (draft.ctx || {}) as { revision?: unknown; revisionLabel?: unknown };
  const base = { revision: String(dctx.revision || ''), revisionLabel: String(dctx.revisionLabel || '') };
  const days = [draft.createdAt, draft.savedAt, draft.updatedAt, undefined].map((at) => defaultRevisionRows(base, at)[0].date);
  const def = defaultRevisionRows(base)[0] as unknown as Record<string, unknown>;
  return Object.entries(row).some(([key, v]) => {
    if (key === 'date') return !days.includes(String(v));
    if (key in def) return v !== def[key];
    if (key === 'extra') return !!v && typeof v === 'object' && Object.values(v as object).some((x) => String(x ?? '').trim());
    return !isUnsetValue(v);
  });
}

/** A section's media with anything the user made: a list entry, a text box, or a set alignment, page break or legend. */
function mediaHasWork(m: unknown): boolean {
  if (!m || typeof m !== 'object') return false;
  const e = m as Record<string, unknown>;
  const any = (v: unknown) => Array.isArray(v) && v.length > 0;
  return (
    any(e.images) || any(e.tables) || any(e.alerts) || any(e.hmiPlates) || any(e.pdfs) ||
    sectionTextBoxes(e as never).length > 0 ||
    (typeof e.bodyAlign === 'string' && e.bodyAlign !== 'left') ||
    e.startOnNewPage === true ||
    e.safetyLegend === true
  );
}

/**
 * The book holds anything the user made, with text or not, i.e. it differs from what a fresh blank
 * stores: content (draftHasPayload), any added section (a heading with no text yet), any table,
 * picture, note, plate, PDF, text box or section alignment, any section change (a rename, a removed or
 * renumbered section, page numbers, the legend, landscape), a cover or revision row changed from the
 * fresh blank's, or a body text size. A blank-flagged book with any of these is opened as stored,
 * never dropped as a fresh blank.
 */
export function draftKeepsWork(draft: LoadedDraft | null): boolean {
  if (!draft) return false;
  if (draftHasPayload(draft)) return true;
  if (draft.customSections && typeof draft.customSections === 'object') {
    if (Object.values(draft.customSections as Record<string, unknown>).some((list) => Array.isArray(list) && list.length > 0)) return true;
  }
  if (draft.mediaMap && typeof draft.mediaMap === 'object' && Object.values(draft.mediaMap).some(mediaHasWork)) return true;
  if (coverChanged(draft.cover) || revisionRowsChanged(draft)) return true;
  if (persistableBodyFontSize((draft.ctx as { bodyFontSize?: unknown } | undefined)?.bodyFontSize)) return true;
  const o = extractOverrides(draft);
  return (
    hasEntries(o.titles) ||
    o.hidden.length > 0 ||
    hasEntries(o.numbers) ||
    hasEntries(o.pages) ||
    o.omitToc === true ||
    hasEntries(o.safetyLegend) ||
    (Array.isArray(o.landscape) && o.landscape.length > 0)
  );
}

function coverHasWork(draft: LoadedDraft): boolean {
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
  const locked = lockSession({
    projectType: String(raw.projectType || raw.proj || ''),
    documentNumber,
    docType: String(raw.docType || raw.type || ''),
    wetTemplateId: raw.wetTemplateId ? String(raw.wetTemplateId) : undefined,
    psTemplateId: raw.psTemplateId ? String(raw.psTemplateId) : undefined,
    wspTemplateId: raw.wspTemplateId ? String(raw.wspTemplateId) : undefined,
    blankDocument: raw.blankDocument,
  });
  const kind = locked.kind === 'OTHER' ? coverDocTypeCode(documentNumber, String(raw.docType || raw.type || '')) : locked.kind;
  const isWsp = locked.kind === 'WSP';
  return {
    documentNumber,
    projectType: locked.division,
    projectNumber: String(raw.projectNumber || raw.projNum || ''),
    client: String(raw.client || ''),
    description: String(raw.description || raw.desc || ''),
    docType: kind || String(raw.docType || raw.type || ''),
    docTypeName: kind === 'PCN'
      ? 'Project Change Notification'
      : isWsp
        ? 'Written Specs'
        : docTypeNameFor(kind || String(raw.docType || '')) || String(raw.docTypeName || raw.typeName || ''),
    revision: String(raw.revision || raw.rev || ''),
    revisionLabel: String(raw.revisionLabel || ''),
    wetTemplateId: isWsp ? undefined : locked.wetTemplateId,
    psTemplateId: isWsp ? undefined : locked.psTemplateId,
    wspTemplateId: isWsp ? locked.wspTemplateId : undefined,
    blankDocument: locked.blank,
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
      };
    });
  });
  return rebucketCustomSections(out);
}

// Default open state: every section of the template the canvas shows. Pass the book exactly as the
// canvas gets it (the context applyDraftToState sets); the same bookTemplateOpts resolve both, so
// a Written Spec / PCN / MNT book never opens with its own sections collapsed.
export function defaultOpenMajors(book?: BookTemplateInput | null): Record<number, boolean> {
  const o: Record<number, boolean> = {};
  selectBookTemplate(book).sectionGroups.forEach((g) => {
    o[g.major] = true;
  });
  return o;
}

export function defaultOpenSubs(book?: BookTemplateInput | null): Record<string, boolean> {
  const o: Record<string, boolean> = {};
  selectBookTemplate(book).sectionGroups.forEach((g) => {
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
  // Anything the user made keeps the stored book (hasWork). A book flagged blank never gets stock
  // text or stock tables back, whatever it holds.
  const hasWork = draftKeepsWork(draft);
  const vms =
    isCpVmsTemplate(parsed.psTemplateId) ||
    ((parsed.projectType || '').toUpperCase() === 'CP' && kind === 'OMM' && parsed.psTemplateId !== 'blank');
  const firstOpenBlank =
    !hasWork && !incomingWsp && !vms && !!parsed.blankDocument;
  // File > Blank document on a Written Spec (or a WSP book saved blank): no body, flagged blank. It
  // keeps its WSP template and sections but opens with no stock text, as Blank does on every builder.
  const draftCtxBlank =
    !!draft?.ctx && typeof draft.ctx === 'object' && (draft.ctx as { blankDocument?: unknown }).blankDocument === true;
  const wspBlank = incomingWsp && (!!parsed.blankDocument || draftCtxBlank);
  let ctx = parsed;

  if (!firstOpenBlank && incomingWsp && draft?.ctx && typeof draft.ctx === 'object') {
    const fromServer = normalizeContext({ ...draft.ctx, documentNumber: parsed.documentNumber });
    if (fromServer) {
      ctx = {
        ...fromServer,
        documentNumber: parsed.documentNumber || fromServer.documentNumber,
        docType: 'WSP',
        wetTemplateId: parsed.wetTemplateId || fromServer.wetTemplateId,
        psTemplateId: parsed.psTemplateId || fromServer.psTemplateId,
        wspTemplateId: parsed.wspTemplateId || fromServer.wspTemplateId,
        blankDocument: wspBlank,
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
    ctx = {
      ...parsed,
      blankDocument: vms ? false : parsed.blankDocument || wspBlank,
      psTemplateId: vms ? parsed.psTemplateId || DEFAULT_CP_TEMPLATE_ID : parsed.psTemplateId,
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
  // Blank means no stock: a book flagged blank gets none, with content or without.
  const noStockText = firstOpenBlank || wspBlank || (!vms && !!ctx.blankDocument);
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
  const tplForNumbers = selectBookTemplate(ctx, firstOpenBlank);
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
      blankDocument: noStockText,
      docType: ctx.docType,
      documentNumber: ctx.documentNumber,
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
    noStockText,
    ctx.psTemplateId,
    ctx.wetTemplateId,
    ctx.docType,
    ctx.documentNumber,
    { stockAttachIndex: !ctx.noStockAttachIndex }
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
      ...(persistableBodyFontSize(ctx.bodyFontSize)
        ? { bodyFontSize: persistableBodyFontSize(ctx.bodyFontSize) }
        : {}),
    },
  };
}
