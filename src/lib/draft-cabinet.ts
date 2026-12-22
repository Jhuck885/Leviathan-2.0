
import { DRIVE_DRAFTS_FOLDER_URL } from './drive-cabinet';
import {
  driveDraftsConfigured,
  deleteDraftFromDrive,
  findDraftFileId,
  listDraftsFromDrive,
  loadDraftFromDrive,
  saveDraftToDrive,
  type DriveDraftSummary,
} from './drive-drafts';
import { isDatabaseConfigured } from './prisma';
import {
  BookExistsError,
  CurrentNumberError,
  DriveCheckError,
  NoSavedBookError,
  RegisterCheckError,
  SupersededBookError,
  UnregisteredBookError,
} from './draft-number-guard';
import { bareRevision, parseDocumentNumber } from '@/domain/document-number';
import type { DocumentRegisterEntry } from '@/domain/types';
import {
  checkNumberTarget,
  manualDivision,
  NO_STORED_NUMBER_MESSAGE,
  NumberTargetError,
  sameStoredNumber,
  SOURCE_MISMATCH_MESSAGE,
} from './om-number-target';
import { exactCopyContext, resetJobDetailsForCopy } from './om-copy-reset';
import { appendRevisionRows, revisionHistoryTable, withRevisionTable, type OmCoverData, type RevisionRow } from './om-front-matter';
import { isPlaceholderDocNumber, LINK_CTX_KEYS_COPY, MASTER_NUMBER_KEY, renumberManualStatus, withoutManualStatus, unnumberedDisplayName } from './om-unnumbered';
import { isOwner } from './owner';
import { assertBookAccess, bookAccess, MasterKeepsKeyError, MasterStaleError } from './book-access';
import { bookRole, looksPlaceholder } from './om-book-role';
import { savedTemplateDivision } from './om-unnumbered-start';
import { documentNumberJobFields, getRevisionLabel } from '@/domain/document-number';
import { NUMBER_EDITS_KEY } from './admin-number-edit';
import {
  getPrismaOmManualRepository,
  type OmDraftPayload,
  type OmDraftRecord,
} from '@/repositories/implementations/prisma-om-manual-repository';
import { getPrismaDocumentRegisterRepository } from '@/repositories/implementations/prisma-document-register-repository';
import { RegisterGateError, REGISTER_UNAVAILABLE_MESSAGE, storeWithRegisterRow } from './register-new-book';
import { preserveLinkCtx, masterLockLabel, withoutLinkCtx, WORKING_OF_KEY, MASTER_NAME_KEY, masterNameOf, publishedAtOf, masterDivisionOf } from './om-master-link';
import { masterPublicSummary, publishedOnYmd } from './master-public-view';
import { isWetBrandedMaster } from './om-brand-resolve';
import { activeTemplateId, resolveBookOutline, type DocKind } from './om-division-lock';
import { prisma } from './prisma';
import { applyBodyFontSizeOnBookPayload } from './om-body-typo';
import { sanitizeBookImages } from './om-media';
import { PublicError } from './public-error';
import { assertSameBookIdentity, IDENTITY_CHANGE_KEY, withOwnDivision, withoutIdentity } from './om-book-identity';

export type BookSummary = DriveDraftSummary;

function keyOf(s: string): string {
  return String(s || '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^A-Za-z0-9]+/g, '')
    .toUpperCase();
}

function stampOf(raw: Record<string, unknown> | null | undefined): number {
  if (!raw) return 0;
  const t = Date.parse(String(raw.savedAt || raw.updatedAt || ''));
  return Number.isFinite(t) ? t : 0;
}

export function isTemplateNumber(documentNumber: string): boolean {
  return String(documentNumber || '').startsWith('TEMPLATE::');
}

function asBook(raw: Record<string, unknown> | null) {
  if (!raw) return null;
  const ctx =
    raw.ctx && typeof raw.ctx === 'object' ? (raw.ctx as Record<string, unknown>) : {};
  return {
    fields: raw.fields || {},
    customSections: raw.customSections || {},
    mediaMap: raw.mediaMap || {},
    cover: raw.cover || {},
    revisionRows: raw.revisionRows || [],
    ctx,
    sectionOverrides: raw.sectionOverrides || ctx.sectionOverrides,
    savedAt: raw.savedAt || raw.updatedAt,
    updatedAt: raw.updatedAt || raw.savedAt,
    createdAt: raw.createdAt,
    documentNumber: raw.documentNumber,
    status: raw.status || 'draft',
  };
}

function fromRecord(row: OmDraftRecord): Record<string, unknown> {
  const ctx = row.ctx || {};
  return {
    documentNumber: row.documentNumber,
    ctx,
    fields: row.fields,
    customSections: row.customSections,
    mediaMap: row.mediaMap,
    cover: row.cover,
    revisionRows: row.revisionRows,
    sectionOverrides: ctx.sectionOverrides,
    savedAt: row.updatedAt,
    updatedAt: row.updatedAt,
    createdAt: row.createdAt,
    status: row.status,
    savedBy: row.updatedBy || row.createdBy,
  };
}

function summaryFromRecord(row: {
  id: string;
  documentNumber: string;
  client: string;
  description: string;
  projectType: string;
  revision: string;
  status: string;
  updatedAt: string;
  createdBy: string | null;
  updatedBy: string | null;
  sizeBytes: number;
  manualStatus?: string;
  masterName?: string;
  workingOf?: string;
}): BookSummary {
  return row;
}

async function readServer(documentNumber: string): Promise<Record<string, unknown> | null> {
  if (!isDatabaseConfigured()) return null;
  const row = await getPrismaOmManualRepository().getFull(documentNumber);
  return row ? fromRecord(row) : null;
}

function serverPayload(
  documentNumber: string,
  body: Record<string, unknown>,
  email: string,
  status: 'draft' | 'template'
): OmDraftPayload {
  const ctxIn =
    body.ctx && typeof body.ctx === 'object' ? (body.ctx as Record<string, unknown>) : {};
  const ctx: Record<string, unknown> = {
    ...ctxIn,
    documentNumber,
    sectionOverrides: body.sectionOverrides || ctxIn.sectionOverrides || { hidden: [], titles: {}, numbers: {} },
  };
  return {
    documentNumber,
    templateId: activeTemplateId(resolveBookOutline(ctx, documentNumber)),
    ctx,
    fields: (body.fields as Record<string, string>) || {},
    customSections: (body.customSections as Record<string, unknown>) || {},
    mediaMap: (body.mediaMap as Record<string, unknown>) || {},
    cover: (body.cover as Record<string, unknown>) || {},
    revisionRows: Array.isArray(body.revisionRows) ? body.revisionRows : [],
    status,
    createdBy: email,
    updatedBy: email,
  };
}


async function writeMasterLocked(
  documentNumber: string,
  body: Record<string, unknown>,
  email: string,
  baseUpdatedAt: string
): Promise<OmDraftRecord | null> {
  if (!isDatabaseConfigured()) return null;
  const payload = serverPayload(documentNumber, body, email, 'draft');
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${masterLockLabel(documentNumber)}))`;
    const rows = await tx.$queryRaw<{ id: string; updatedAt: Date; ctx: unknown }[]>`
      SELECT "id", "updatedAt", "ctx" FROM "OmManualDraft" WHERE "documentNumber" = ${documentNumber} FOR UPDATE`;
    const row = rows[0];
    if (!row) {
      const created = await tx.omManualDraft.create({
        data: {
          documentNumber: payload.documentNumber,
          templateId: payload.templateId,
          ctx: payload.ctx as object,
          fields: payload.fields as object,
          customSections: payload.customSections as object,
          mediaMap: payload.mediaMap as object,
          cover: payload.cover as object,
          revisionRows: payload.revisionRows as object,
          status: 'draft',
          createdBy: email,
          updatedBy: email,
        },
      });
      return {
        ...payload,
        id: created.id,
        createdAt: created.createdAt.toISOString(),
        updatedAt: created.updatedAt.toISOString(),
        createdBy: created.createdBy,
        updatedBy: created.updatedBy,
        status: 'draft' as const,
      };
    }
    if (baseUpdatedAt && row.updatedAt.toISOString() !== baseUpdatedAt) throw new MasterStaleError();
    const updated = await tx.omManualDraft.update({
      where: { id: row.id },
      data: {
        templateId: payload.templateId,
        ctx: payload.ctx as object,
        fields: payload.fields as object,
        customSections: payload.customSections as object,
        mediaMap: payload.mediaMap as object,
        cover: payload.cover as object,
        revisionRows: payload.revisionRows as object,
        status: 'draft',
        updatedBy: email,
      },
    });
    return {
      ...payload,
      id: updated.id,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
      createdBy: updated.createdBy,
      updatedBy: updated.updatedBy,
      status: 'draft' as const,
    };
  });
}

async function writeServer(
  documentNumber: string,
  body: Record<string, unknown>,
  email: string,
  status: 'draft' | 'template',
  baseVersion = ''
): Promise<OmDraftRecord | null> {
  if (!isDatabaseConfigured()) return null;
  return getPrismaOmManualRepository().saveFull(serverPayload(documentNumber, body, email, status), { baseVersion });
}

/**
 * The stored row's version stamp (its updatedAt as an ISO string), which a save sends back as
 * `baseVersion` so the server can refuse it when another tab or computer saved since ('' when none).
 */
export function versionOf(raw: unknown): string {
  if (raw == null || raw === '') return '';
  const t = raw instanceof Date ? raw.getTime() : Date.parse(String(raw));
  return Number.isFinite(t) ? new Date(t).toISOString() : '';
}

/**
 * The revision that replaced a Superseded register row: the document's Current row, else the
 * number the row says superseded it. Empty when neither is known.
 */
export async function revisionAfter(entry: DocumentRegisterEntry): Promise<string> {
  const repo = getPrismaDocumentRegisterRepository();
  // Follow the superseded-by chain to the revision that is Current now (0.1 → A → B names B).
  let row: DocumentRegisterEntry | null = entry;
  for (let hops = 0; row?.status === 'Superseded' && row.supersededBy && hops < 20; hops += 1) {
    row = await repo.getByDocumentNumber(row.supersededBy);
  }
  if (row && row !== entry && row.status === 'Current') return bareRevision(row.revision);
  const current = entry.baseKey ? await repo.getCurrentByBaseKey(entry.baseKey) : null;
  const pointed = parseDocumentNumber(entry.supersededBy || '')?.revision || '';
  return bareRevision(current?.revision || pointed);
}

/**
 * Refuses a save to a book whose register row is Superseded, and returns what the register said:
 * `checked` is false for unnumbered manuals and templates (they have no register row), with no
 * database, and when the register cannot be read (`failed`; that alone does not block the save).
 */
async function refuseSupersededSave(
  documentNumber: string
): Promise<{ checked: boolean; failed: boolean; entry: DocumentRegisterEntry | null }> {
  if (!isDatabaseConfigured() || isPlaceholderDocNumber(documentNumber) || isTemplateNumber(documentNumber)) {
    return { checked: false, failed: false, entry: null };
  }
  let entry: DocumentRegisterEntry | null;
  try {
    entry = await getPrismaDocumentRegisterRepository().getByDocumentNumber(documentNumber);
    if (entry?.status !== 'Superseded') return { checked: true, failed: false, entry };
    const current = await revisionAfter(entry);
    throw new SupersededBookError(current);
  } catch (err) {
    if (err instanceof SupersededBookError) throw err;
    console.error('register check before save', err);
    return { checked: false, failed: true, entry: null };
  }
}

/**
 * Save Draft's register rules for a write that skips saveBook (the Drive-only save): a Superseded
 * row refuses, and a numbered book not stored yet needs its register row.
 */
export async function checkRegisterBeforeStore(documentNumber: string): Promise<void> {
  const register = await refuseSupersededSave(documentNumber);
  if ((register.checked || register.failed) && !register.entry && !(await loadBook(documentNumber))) {
    if (register.failed) throw new RegisterGateError(REGISTER_UNAVAILABLE_MESSAGE, 503);
    throw new UnregisteredBookError(documentNumber);
  }
}

const LABEL_KEYS = ['manualStatus', MASTER_NUMBER_KEY, ...LINK_CTX_KEYS_COPY] as const;

/**
 * Master is the owner's label. For anyone else the saved label stays what is stored: it cannot be
 * set or cleared. A new book from anyone else cannot start as a Master (an unnumbered one is
 * Working). Returns ctx itself when nothing changes.
 */
export function ownerOnlyLabel(
  documentNumber: string,
  ctx: Record<string, unknown>,
  storedCtx: Record<string, unknown> | null
): Record<string, unknown> {
  if (storedCtx) {
    if (LABEL_KEYS.every((k) => ctx[k] === storedCtx[k])) return ctx;
    const out = { ...ctx };
    for (const k of LABEL_KEYS) {
      if (k in storedCtx) out[k] = storedCtx[k];
      else delete out[k];
    }
    return out;
  }
  if (ctx.manualStatus !== 'Master') return ctx;
  const out = { ...ctx };
  delete out[MASTER_NUMBER_KEY];
  if (isPlaceholderDocNumber(documentNumber)) out.manualStatus = 'Working';
  else delete out.manualStatus;
  return out;
}

function ctxOf(raw: unknown): Record<string, unknown> | null {
  return raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
}

/**
 * The ctx another account's save may store, given the stored book (null when there is none).
 * A ctx object goes through ownerOnlyLabel. A missing or non-object ctx is read as {} when the
 * stored book has a label, so leaving ctx out cannot clear that label. Otherwise it is returned as sent.
 */
export function nonOwnerCtx(
  documentNumber: string,
  raw: unknown,
  stored: Record<string, unknown> | null
): unknown {
  const storedCtx = ctxOf(stored?.ctx);
  const ctxIn = ctxOf(raw) && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  if (ctxIn) return ownerOnlyLabel(documentNumber, ctxIn, storedCtx ?? (stored ? {} : null));
  if (storedCtx && LABEL_KEYS.some((k) => k in storedCtx)) return ownerOnlyLabel(documentNumber, {}, storedCtx);
  return raw;
}

export type SaveBookOptions = {
  /** Save Draft (POST /api/drafts): a new numbered book needs its register row first. */
  requireRegisterRow?: boolean;
  /**
   * A new book (Register & Open): the database row is created before Drive is written, and a
   * number that already has a row is refused with BookExistsError before anything is written.
   */
  createOnly?: boolean;
  /**
   * An exact copy (create-from-master, copy to a new number). The source outline stays: do not
   * replace projectType or drop a template id because the new number is another division.
   */
  keepSourceOutline?: boolean;
  /** Issue next revision: the new number is the same book, so its division and template ids stay the parent's. */
  revisionOfStoredBook?: boolean;
};

export async function saveBook(email: string, body: Record<string, unknown>, opts: SaveBookOptions = {}) {
  const documentNumber = String(body.documentNumber || '').trim();
  if (!documentNumber) throw new PublicError('documentNumber required');
  // Templates are written only through the templates API, which checks who made them.
  if (isTemplateKey(documentNumber)) throw new PublicError(TEMPLATE_SAVE_MESSAGE, 400);
  // The stored book, read at most once and only when a rule below needs it.
  let stored: Record<string, unknown> | null | undefined;
  const storedBook = async () => (stored === undefined ? (stored = await loadBook(documentNumber)) : stored);
  // Working books are the owner's; Masters are read-only and new unnumbered keys owner-only.
  // Checked before the register, as the Drive route does, so every spelling gets the same answer.
  if (!isOwner(email) && looksPlaceholder(documentNumber)) {
    assertBookAccess(email, documentNumber, await storedBook(), 'write');
  }
  const register = await refuseSupersededSave(documentNumber);
  // A new numbered book needs its row; when the register cannot be read, a new book is not stored either.
  if (opts.requireRegisterRow && (register.checked || register.failed) && !register.entry && !(await storedBook())) {
    if (register.failed) throw new RegisterGateError(REGISTER_UNAVAILABLE_MESSAGE, 503);
    throw new UnregisteredBookError(documentNumber);
  }
  if (!isOwner(email)) {
    const ctx = nonOwnerCtx(documentNumber, body.ctx, await storedBook());
    if (ctx !== body.ctx) body = { ...body, ctx };
  } else if (looksPlaceholder(documentNumber)) {
    // Owner: link keys are server-owned (Publish / Make Working copy). Keep stored values.
    // An existing Master stays Master even if the tab omitted the label.
    const prev = await storedBook();
    const role = bookRole(documentNumber, prev);
    const rawCtx =
      body.ctx && typeof body.ctx === 'object' && !Array.isArray(body.ctx)
        ? { ...(body.ctx as Record<string, unknown>) }
        : {};
    const storedCtx =
      prev?.ctx && typeof prev.ctx === 'object' ? (prev.ctx as Record<string, unknown>) : null;
    const nextCtx = preserveLinkCtx(rawCtx, storedCtx);
    if (role === 'master' || storedCtx?.manualStatus === 'Master') {
      nextCtx.manualStatus = 'Master';
      delete nextCtx[WORKING_OF_KEY];
      // Owner Name field: masterName is a normal direct save (not a key rename). Link keys stay
      // server-owned via preserveLinkCtx; the picker name is the one exception.
      const incomingName = String(rawCtx[MASTER_NAME_KEY] ?? '').trim();
      if (incomingName) nextCtx[MASTER_NAME_KEY] = incomingName;
      else delete nextCtx[MASTER_NAME_KEY];
      // Stale-tab guard: a Master save must carry the updatedAt it was loaded at.
      const base = String(body.baseUpdatedAt ?? '').trim();
      const serverAt = prev?.updatedAt != null ? new Date(String(prev.updatedAt)).toISOString() : '';
      if (prev && serverAt && base && base !== serverAt) throw new MasterStaleError();
      if (prev && serverAt && !base) throw new MasterStaleError();
    }
    body = { ...body, ctx: nextCtx };
  }
  // A new book takes its division from its own number or register row, never from the context the
  // browser had last (new book, Register & Open, Save As, import). A revision keeps its parent's
  // division and template ids as stored (FLOBOY-CORTEX REV0.4 lost its WET outline, 2026-12-15).
  // An exact copy is the exception: its outline is the source book's, including when the new
  // number is another division.
  if (!opts.revisionOfStoredBook && (opts.createOnly || !(await storedBook()))) {
    const ctx = body.ctx && typeof body.ctx === 'object' && !Array.isArray(body.ctx) ? (body.ctx as Record<string, unknown>) : {};
    const own = withOwnDivision(ctx, documentNumber, register.entry?.projectType, opts.keepSourceOutline === true);
    if (own !== ctx) body = { ...body, ctx: own };
  }
  // The stored book's template identity (division, kind, template ids, blank) is the book's: a save
  // that would change it, and with it which sections and stock text the book has, is refused before
  // anything is written (Drive included), unless it names the identity it changes on purpose (Blank
  // Doc). Covers AutoSave, Save Draft, the Leave dialog, the sync on open and same-number renames.
  const identityChange = body[IDENTITY_CHANGE_KEY];
  if (!opts.createOnly) {
    const prev = await storedBook();
    if (prev) {
      const prevCtx = prev.ctx && typeof prev.ctx === 'object' ? (prev.ctx as Record<string, unknown>) : null;
      const nextCtx = body.ctx && typeof body.ctx === 'object' ? (body.ctx as Record<string, unknown>) : null;
      assertSameBookIdentity(documentNumber, prevCtx, nextCtx, identityChange);
    }
  }
  if (IDENTITY_CHANGE_KEY in body) {
    body = { ...body };
    delete body[IDENTITY_CHANGE_KEY];
  }
  applyBodyFontSizeOnBookPayload(body);
  body = sanitizeBookImages(body);
  // The version of the stored book this save was based on (drafts; Masters use baseUpdatedAt above).
  const baseVersion = String(body.baseVersion ?? '').trim();

  const payload: Record<string, unknown> = {
    ...body,
    documentNumber,
    savedAt: new Date().toISOString(),
    savedBy: email,
    status: 'draft',
  };
  delete payload.baseVersion;
  delete payload.serverVersion;

  let database = false;
  // The server copy's stamp, so the reply can name the copy loadBook will open (see savedAt below).
  let serverStamp: unknown = null;
  const ownerMasterSave =
    isOwner(email) &&
    looksPlaceholder(documentNumber) &&
    bookRole(documentNumber, await storedBook()) === 'master' &&
    isDatabaseConfigured() &&
    !opts.createOnly;

  if (opts.createOnly && isDatabaseConfigured()) {
    serverStamp = (await getPrismaOmManualRepository().createFull(serverPayload(documentNumber, payload, email, 'draft')))?.updatedAt ?? null;
    database = true;
  }

  let drive: { fileId: string; name: string; folderId: string } | null = null;
  let driveError = '';
  // Master direct saves: database first under the advisory lock, then Drive (same order as publish).
  if (ownerMasterSave) {
    serverStamp = (await writeMasterLocked(documentNumber, payload, email, String(body.baseUpdatedAt || '')))?.updatedAt ?? null;
    database = true;
    if (driveDraftsConfigured()) {
      try {
        drive = await saveDraftToDrive({ documentNumber, body: payload });
      } catch (err) {
        driveError = err instanceof Error ? err.message : 'Drive save failed';
      }
    }
  } else {
    // A save that names the version it was based on: the database checks and writes it first (409
    // when another tab or computer saved since), so a stale save writes nothing, Drive included.
    if (baseVersion && !database && isDatabaseConfigured()) {
      serverStamp = (await writeServer(documentNumber, payload, email, 'draft', baseVersion))?.updatedAt ?? null;
      database = true;
    }
    if (driveDraftsConfigured()) {
      try {
        drive = await saveDraftToDrive({ documentNumber, body: payload });
      } catch (err) {
        driveError = err instanceof Error ? err.message : 'Drive save failed';
      }
    }

    if (!database && isDatabaseConfigured()) {
      serverStamp = (await writeServer(documentNumber, payload, email, 'draft'))?.updatedAt ?? null;
      database = true;
    }
  }

  if (!drive && !database) {
    if (driveError) console.error('Drive save failed', driveError);
    throw new PublicError('This book was not stored. Sign in and try Save Draft again.');
  }

  const source = drive && database ? 'both' : drive ? 'drive' : 'server';
  // When Postgres is configured, Postgres is authoritative for loadBook, so report serverStamp.
  const driveStamp = drive ? payload.savedAt : null;
  const savedAt = database && serverStamp ? serverStamp : driveStamp || serverStamp;
  return {
    ok: true,
    source,
    savedAt,
    updatedAt: serverStamp || savedAt,
    // The stored row's new version: the next save sends it back as baseVersion.
    serverVersion: versionOf(serverStamp),
    ctx: (payload.ctx && typeof payload.ctx === 'object' ? (payload.ctx as Record<string, unknown>) : undefined),
    drive,
    database,
    driveConfigured: driveDraftsConfigured(),
    driveError,
    driveFolderUrl: DRIVE_DRAFTS_FOLDER_URL,
    documentNumber,
  };
}

/** Most books the Drafts list loads in one go; past this it says "showing N of M". */
export const BOOK_LIST_LIMIT = 500;

/** `email`: the signed-in account; Working books are listed for the owner only. */
export async function listBooks(email?: string): Promise<{
  drafts: BookSummary[];
  /** Books on the server; more than drafts.length only when the list hit BOOK_LIST_LIMIT. */
  total?: number;
  source: 'drive' | 'server' | 'both' | 'none';
  database: boolean;
  driveConfigured: boolean;
}> {
  const byKey = new Map<string, BookSummary>();
  let sawServer = false;
  let sawDrive = false;
  let serverTotal = 0;

  if (isDatabaseConfigured()) {
    const repo = getPrismaOmManualRepository();
    const rows = await repo.listSummaries(BOOK_LIST_LIMIT, 'books');
    serverTotal = rows.length < BOOK_LIST_LIMIT ? rows.length : await repo.countSummaries('books');
    sawServer = true;
    rows.forEach((row) => {
      if (isTemplateNumber(row.documentNumber) || row.status === 'template') return;
      byKey.set(keyOf(row.documentNumber) || row.id, summaryFromRecord(row));
    });
  }

  if (driveDraftsConfigured()) {
    try {
      const files = await listDraftsFromDrive();
      sawDrive = true;
      files.forEach((row) => {
        if (isTemplateNumber(row.documentNumber)) return;
        const key = keyOf(row.documentNumber) || row.id;
        const prev = byKey.get(key);
        if (!prev || String(row.updatedAt) > String(prev.updatedAt)) byKey.set(key, row);
      });
    } catch (err) {
      console.error('list Drive drafts', err);
    }
  }

  const owner = isOwner(email);
  const drafts = [...byKey.values()]
    .filter((d) => {
      const role = bookRole(d.documentNumber, d);
      if (owner) return true;
      // Non-owners never see Working books.
      if (role === 'working') return false;
      // Unnamed Masters stay out of the drafts View/Create list (spec-rev3).
      if (role === 'master') {
        return !!String(d.masterName || '').trim();
      }
      return true;
    })
    .map((d) =>
      !owner && bookRole(d.documentNumber, d) === 'master'
        ? (masterPublicSummary(d) as BookSummary)
        : d
    )
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  const source = sawDrive && sawServer ? 'both' : sawDrive ? 'drive' : sawServer ? 'server' : 'none';
  // Drive-only books are always all listed, so only server rows past the cap are missing.
  const hidden = Math.max(0, serverTotal - BOOK_LIST_LIMIT);
  return {
    drafts,
    ...(hidden ? { total: drafts.length + hidden } : {}),
    source,
    database: sawServer || sawDrive,
    driveConfigured: driveDraftsConfigured(),
  };
}

/** Exact keys returned by GET /api/masters (picker). No person identity, no time-of-day. */
export const MASTER_PICKER_KEYS = ['masterNumber', 'name', 'division', 'kind', 'publishedOn'] as const;

export type MasterPickerRow = {
  masterNumber: string;
  name: string;
  division: string;
  kind: string;
  publishedOn: string;
};

/**
 * Named Masters for the unified template picker. Unnamed Masters (no masterName and no fixed
 * display name) stay out. Never returns Working. Shape is the same for owner and non-owner:
 * date-only publishedOn, never a person name or a time.
 */
export async function listMasters(_email: string): Promise<{ masters: MasterPickerRow[]; database: boolean }> {
  const byKey = new Map<string, BookSummary>();
  let sawServer = false;

  if (isDatabaseConfigured()) {
    const rows = await getPrismaOmManualRepository().listSummaries(BOOK_LIST_LIMIT, 'books');
    sawServer = true;
    rows.forEach((row) => {
      if (isTemplateNumber(row.documentNumber) || row.status === 'template') return;
      byKey.set(keyOf(row.documentNumber) || row.id, summaryFromRecord(row));
    });
  }

  if (driveDraftsConfigured()) {
    try {
      const files = await listDraftsFromDrive();
      files.forEach((row) => {
        if (isTemplateNumber(row.documentNumber)) return;
        const key = keyOf(row.documentNumber) || row.id;
        const prev = byKey.get(key);
        if (!prev || String(row.updatedAt) > String(prev.updatedAt)) byKey.set(key, row);
      });
    } catch (err) {
      console.error('list Drive masters', err);
    }
  }

  const masters: MasterPickerRow[] = [];
  for (const d of byKey.values()) {
    if (bookRole(d.documentNumber, d) !== 'master') continue;
    const rawCtx = (d as { ctx?: unknown }).ctx;
    const ctx: Record<string, unknown> =
      rawCtx && typeof rawCtx === 'object' && !Array.isArray(rawCtx)
        ? { ...(rawCtx as Record<string, unknown>) }
        : {
            projectType: d.projectType,
            masterName: d.masterName,
            manualStatus: d.manualStatus,
          };
    if (d.masterName && !ctx.masterName) ctx.masterName = d.masterName;
    if (d.manualStatus && !ctx.manualStatus) ctx.manualStatus = d.manualStatus;
    if (d.projectType && !ctx.projectType) ctx.projectType = d.projectType;
    const named = masterNameOf(ctx) || String(d.masterName || '').trim();
    const fixed = unnumberedDisplayName(d.documentNumber);
    // Unnamed Masters stay out of the picker (no "(unnamed)" fallback).
    if (!named && !fixed) continue;
    const name = named || String(fixed);
    const division =
      masterDivisionOf(ctx) ||
      (isWetBrandedMaster(d.documentNumber) ? 'TRT' : '') ||
      String(ctx.projectType || d.projectType || 'PS').trim().toUpperCase() ||
      'PS';
    const kind = String(ctx.docType || 'OMM').trim().toUpperCase() || 'OMM';
    const publishedOn =
      publishedOnYmd(publishedAtOf(ctx)) || publishedOnYmd(d.updatedAt) || '';
    masters.push({
      masterNumber: d.documentNumber,
      name,
      division,
      kind,
      publishedOn,
    });
  }

  masters.sort((a, b) => a.name.localeCompare(b.name) || a.masterNumber.localeCompare(b.masterNumber));
  return { masters, database: sawServer || driveDraftsConfigured() };
}

/** `failOnDriveError`: a Drive read that fails throws instead of reading as no Drive copy. */
export async function loadBook(documentNumber: string, opts: { failOnDriveError?: boolean } = {}) {
  const serverRaw = await readServer(documentNumber);
  if (isDatabaseConfigured() && serverRaw) {
    // Postgres is authoritative when configured; Drive is a write-through mirror only.
    const book = asBook(serverRaw);
    return book && { ...book, serverVersion: versionOf(serverRaw.updatedAt) };
  }
  let driveRaw: Record<string, unknown> | null = null;
  if (driveDraftsConfigured()) {
    try {
      driveRaw = await loadDraftFromDrive(documentNumber);
    } catch (err) {
      if (opts.failOnDriveError) throw err;
      console.error('load Drive draft', err);
    }
  }
  const pick = serverRaw || driveRaw;
  const book = asBook(pick && serverRaw ? { ...pick, createdAt: serverRaw.createdAt } : pick);
  // The database row's version, whichever copy is shown: a save sends it back as baseVersion.
  return book && { ...book, serverVersion: versionOf(serverRaw?.updatedAt) };
}

export type DeleteBookOptions = {
  /**
   * Rollback of a book this request just wrote (copy, revise): the register row is the caller's
   * to manage, so it is left alone here.
   */
  keepRegisterRow?: boolean;
  /** A register row deleted along with the book (Delete on a register row). */
  rowId?: string;
};

/**
 * Deleting a book removes it for good. A number that matches two books only loosely is refused
 * before anything is touched. The Drive copy goes first; if that fails nothing else is
 * touched. Then the book and every register row for its number (ignoring case and dash kind) go
 * in one transaction, so the number is free again, and a revision it had superseded is made
 * Current again. With the book already gone, its leftover rows still go, so trying again finishes
 * an earlier attempt. Who may delete is checked by the caller.
 */
export async function deleteBook(documentNumber: string, opts: DeleteBookOptions = {}): Promise<boolean> {
  if (opts.keepRegisterRow) return deleteBookKeepingRow(documentNumber);
  // Two books matching only loosely: refuse before Drive is touched, so the 409 is true.
  if (isDatabaseConfigured()) await getPrismaOmManualRepository().assertSingleLooseBook(documentNumber);
  let inDrive = false;
  if (driveDraftsConfigured()) {
    inDrive = await deleteDraftFromDrive(documentNumber);
  }
  let out: { book: string | null; rowIds: string[]; restored: string[] } = { book: null, rowIds: [], restored: [] };
  if (isDatabaseConfigured()) {
    out = await getPrismaOmManualRepository().deleteWithRegisterRows(documentNumber, { rowId: opts.rowId });
  }
  const removed = inDrive || !!out.book || out.rowIds.length > 0;
  if (removed) {
    console.info(
      `book deleted: ${documentNumber}; register rows removed: ${out.rowIds.length}; revisions made current: ${out.restored.length}`
    );
  }
  return removed;
}

/** Rollback of a just-written book: the book only, as before; the caller manages the register row. */
async function deleteBookKeepingRow(documentNumber: string): Promise<boolean> {
  let removed = false;
  if (isDatabaseConfigured()) {
    const existing = await readServer(documentNumber);
    if (existing) {
      await getPrismaOmManualRepository().delete(documentNumber);
      removed = true;
    }
  }
  if (driveDraftsConfigured()) {
    try {
      if (await deleteDraftFromDrive(documentNumber)) removed = true;
    } catch (err) {
      if (!removed) throw err;
      console.error('delete Drive draft', err);
    }
  }
  return removed;
}

/**
 * Job details for a book moved to a new number. A blank field in the dialog never wipes a value:
 * a typed value wins, then what the new number says, then what the book had. The revision is the
 * new number's REV segment.
 */
function jobFieldsForMove(
  prevCtx: Record<string, unknown>,
  patch: Record<string, unknown>,
  dest: string
): Record<string, unknown> {
  const fromNumber = documentNumberJobFields(dest);
  const out: Record<string, unknown> = {};
  for (const key of ['projectNumber', 'client', 'description'] as const) {
    const typed = String(patch[key] ?? '').trim();
    const derived = fromNumber?.[key] || '';
    const had = String(prevCtx[key] ?? '').trim();
    out[key] = typed || derived || had;
  }
  if (fromNumber?.revision) {
    out.revision = fromNumber.revision;
    out.revisionLabel = getRevisionLabel(fromNumber.revision);
  }
  return out;
}

export async function renameBook(opts: {
  from: string;
  to: string;
  ctxPatch?: Record<string, unknown>;
  email: string;
}) {
  const from = opts.from.trim();
  const to = opts.to.trim();
  // Templates are changed only through the templates API, which checks who made them.
  if (isTemplateKey(from) || isTemplateKey(to)) throw new PublicError(TEMPLATE_RENAME_MESSAGE, 400);
  let current = await loadBook(from);
  if (!current && isDatabaseConfigured()) {
    // The exact number has no book; a differently spelled one ('mci-ps-…', en dashes) may.
    const spelled = await getPrismaOmManualRepository().findStoredNumber(from);
    if (spelled && spelled !== from) current = await loadBook(spelled);
  }
  if (!current) throw new NoSavedBookError(from);
  const prevCtx =
    current.ctx && typeof current.ctx === 'object' ? (current.ctx as Record<string, unknown>) : {};
  // Drive finds a book by a loose name match, so the book loaded for "PCN 12" can be PCN-12. Judge
  // the move by the number the book is stored under, and refuse when the caller named another one.
  const stored = String(current.documentNumber ?? '').trim() || String(prevCtx.documentNumber ?? '').trim();
  if (!stored) throw new NumberTargetError(NO_STORED_NUMBER_MESSAGE);
  // A Working book is the owner's: for anyone else it is not there.
  if (!bookAccess(opts.email, from, current, 'read').ok) throw new NoSavedBookError(from);
  if (!sameStoredNumber(stored, from)) throw new NumberTargetError(SOURCE_MISMATCH_MESSAGE);
  // From here on only the stored number is used: database deletes match it exactly, so the
  // caller's spelling ('pcn-12' for PCN-12) would leave the old row behind.
  const src = stored;
  if (isTemplateKey(src)) throw new PublicError(TEMPLATE_RENAME_MESSAGE, 400);
  // A same-number save (caller sent from === to) keeps the stored number as it is.
  const dest = from === to ? src : to;
  // A Master keeps its key, for everyone (a same-number save is a save, checked by saveBook).
  // Anyone but the owner is told it is read-only first.
  if (src !== dest && bookRole(src, current) === 'master') {
    assertBookAccess(opts.email, src, current, 'write');
    throw new MasterKeepsKeyError();
  }
  // The stored manual's division decides; the caller's patch cannot change it.
  const target = checkNumberTarget(src, dest, { division: manualDivision(prevCtx.projectType, src) });
  if (!target.ok) throw new NumberTargetError(target.error);
  // The route checks the register for the caller's spelling (an exact lookup). When the stored
  // number is spelled differently ('mci-ps-…' or en dashes), check it too before moving.
  if (src !== dest && src !== from) {
    let row: { status?: string } | null;
    try {
      row = await getPrismaDocumentRegisterRepository().getByDocumentNumber(src);
    } catch (err) {
      console.error('rename register check (stored number)', err);
      throw new RegisterCheckError(err);
    }
    if (row?.status === 'Current') throw new CurrentNumberError(src);
  }
  // The division and template are never taken from the patch, so a same-number save cannot rewrite them.
  const ctxPatch: Record<string, unknown> = withoutIdentity({ ...(opts.ctxPatch || {}) });
  // The owner's number edit history is written only by the number edit itself.
  delete ctxPatch[NUMBER_EDITS_KEY];
  // Master is the owner's label: anyone else's patch keeps the stored label (see ownerOnlyLabel).
  if (!isOwner(opts.email)) for (const k of LABEL_KEYS) delete ctxPatch[k];
  const nextCtx: Record<string, unknown> = {
    ...prevCtx,
    ...ctxPatch,
    documentNumber: dest,
    num: dest,
  };
  if (src !== dest) Object.assign(nextCtx, jobFieldsForMove(prevCtx, ctxPatch, dest));
  // The same book on a new number: a Master keeps its label (now on dest); Working means nothing numbered.
  renumberManualStatus(nextCtx, src, dest);
  const body: Record<string, unknown> = {
    ...current,
    documentNumber: dest,
    ctx: nextCtx,
    status: 'draft',
  };
  if (src === dest) {
    // Master same-key saves need the stale-tab stamp (PLAN §2b).
    let saveBody = body;
    if (bookRole(src, current) === 'master' && current.updatedAt) {
      const at = current.updatedAt instanceof Date
        ? current.updatedAt.toISOString()
        : new Date(String(current.updatedAt)).toISOString();
      saveBody = { ...body, baseUpdatedAt: at };
    }
    const saved = await saveBook(opts.email, saveBody);
    return { ...saved, ctx: nextCtx };
  }
  if (isPlaceholderDocNumber(dest)) {
    const saved = await moveBook(opts.email, src, body);
    return { ...saved, ctx: nextCtx };
  }
  // A numbered book always has its register row: the number's own row, or a Current one made with the move.
  const { result: saved, entry } = await storeWithRegisterRow({
    documentNumber: dest,
    ctx: nextCtx,
    email: opts.email,
    mode: 'existing-ok',
    store: () => moveBook(opts.email, src, body),
  });
  return { ...saved, ctx: nextCtx, register: entry };
}

/**
 * Moves a saved book to a number that has no saved book yet. Throws BookExistsError when
 * the target is taken; in that case neither the database nor the Drive mirror is written.
 * The database check and write run in one transaction; Drive is written only after it commits.
 */
export async function moveBook(email: string, from: string, body: Record<string, unknown>) {
  const to = String(body.documentNumber || '').trim();
  if (!to) throw new PublicError('documentNumber required');
  applyBodyFontSizeOnBookPayload(body);
  body = sanitizeBookImages(body);
  const payload: Record<string, unknown> = {
    ...body,
    documentNumber: to,
    savedAt: new Date().toISOString(),
    savedBy: email,
    status: 'draft',
  };

  // Not configured (no service account) means there is no mirror to check. Configured but
  // unreadable fails closed: nothing is written. Drive matches names loosely (dashes/case), so
  // the target only counts as taken when it resolves to a different file than the source.
  const drive = driveDraftsConfigured();
  if (drive) {
    let toId: string | null;
    let fromId: string | null;
    try {
      [toId, fromId] = await Promise.all([findDraftFileId(to), findDraftFileId(from)]);
    } catch (err) {
      console.error('check Drive draft before move', err);
      throw new DriveCheckError(err);
    }
    if (toId && toId !== fromId) throw new BookExistsError(to);
  }

  let database = false;
  if (isDatabaseConfigured()) {
    await getPrismaOmManualRepository().moveFull(from, serverPayload(to, payload, email, 'draft'));
    database = true;
  }

  let driveSaved: { fileId: string; name: string; folderId: string } | null = null;
  let driveError = '';
  if (drive) {
    try {
      driveSaved = await saveDraftToDrive({ documentNumber: to, body: payload });
    } catch (err) {
      driveError = err instanceof Error ? err.message : 'Drive save failed';
    }
    if (driveSaved || database) {
      try {
        // A case/dash-only change saves over the same file; never trash the file just written.
        await deleteDraftFromDrive(from, { keepFileId: driveSaved?.fileId });
      } catch (err) {
        console.error('delete Drive draft after move', err);
      }
    }
  }

  if (!driveSaved && !database) {
    if (driveError) console.error('Drive save failed', driveError);
    throw new PublicError('This book was not stored. Sign in and try Save Draft again.');
  }

  const source = driveSaved && database ? 'both' : driveSaved ? 'drive' : 'server';
  return {
    ok: true,
    source,
    drive: driveSaved,
    database,
    driveConfigured: drive,
    driveError,
    driveFolderUrl: DRIVE_DRAFTS_FOLDER_URL,
    documentNumber: to,
  };
}

function issuedOnDate(): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    month: '2-digit',
    day: '2-digit',
    year: 'numeric',
  }).format(new Date());
  return parts.replace(/\//g, '.');
}


export async function copyBookForward(opts: {
  from: string;
  to: string;
  revision: string;
  revisionLabel: string;
  changeDescription?: string;
  email: string;
}) {
  const from = opts.from.trim();
  const to = opts.to.trim();
  if (!from || !to) throw new PublicError('Both document numbers are required.');
  if (from === to) throw new PublicError('The next revision needs a different document number.');

  const current = await loadBook(from);
  if (!current) {
    throw new PublicError(`No saved book for ${from}. Save Draft once, then issue the revision.`);
  }
  const already = await loadBook(to);
  if (already) {
    throw new PublicError(`${to} already has a book. Open that number or pick a different revision.`);
  }

  const prevCtx =
    current.ctx && typeof current.ctx === 'object' ? (current.ctx as Record<string, unknown>) : {};
  const bare = opts.revision.replace(/^REV/i, '').trim();
  // A revision is a new book: it never starts as a Master.
  const nextCtx = {
    ...withoutManualStatus(prevCtx),
    documentNumber: to,
    num: to,
    revision: bare,
    revisionLabel: opts.revisionLabel,
  };
  const rows = Array.isArray(current.revisionRows) ? [...current.revisionRows] : [];
  const issued: RevisionRow = {
    issue: /^[A-E]$/i.test(bare) ? 'IFA' : 'IFR',
    revision: bare,
    date: issuedOnDate(),
    revisedSections: '',
    description: (opts.changeDescription || '').trim() || opts.revisionLabel || 'Issued revision',
  };
  rows.push(issued);

  const body: Record<string, unknown> = {
    ...current,
    documentNumber: to,
    ctx: nextCtx,
    revisionRows: rows,
    status: 'draft',
  };
  // A Revision History table edited in the table editor prints instead of the rows: add the row there too.
  const cover = current.cover && typeof current.cover === 'object' ? (current.cover as OmCoverData) : null;
  const edited = cover?.revisionTable;
  if (edited && Array.isArray(edited.headers) && edited.headers.length && Array.isArray(edited.rows)) {
    // Start from the table as it shows (a copied book's table shows its stored rows).
    const shown = revisionHistoryTable(Array.isArray(current.revisionRows) ? (current.revisionRows as RevisionRow[]) : [], cover);
    body.cover = withRevisionTable(cover, appendRevisionRows(shown, [issued], cover));
  }
  const saved = await saveBook(opts.email, body, { revisionOfStoredBook: true });
  // The number the source book is saved under (Drive can load it from another spelling).
  const sourceNumber = String(current.documentNumber ?? '').trim() || from;
  return { ...saved, ctx: nextCtx, sourceNumber };
}


export async function copyBookToNewNumber(opts: { from: string; to: string; email: string }) {
  const from = opts.from.trim();
  const to = opts.to.trim();
  if (!from || !to) throw new PublicError('Both document numbers are required.');
  if (from === to) throw new PublicError('The new number has to be different from the open book.');

  const current = await loadBook(from);
  // A Working book is the owner's: for anyone else it answers as a number with no book.
  if (!current || !bookAccess(opts.email, from, current, 'read').ok) {
    throw new PublicError(`No saved book for ${from}. Save Draft once, then copy.`);
  }
  const already = await loadBook(to);
  if (already) {
    throw new PublicError(`${to} already has a book. Open that number or pick a different one.`);
  }

  const prevCtx =
    current.ctx && typeof current.ctx === 'object' ? (current.ctx as Record<string, unknown>) : {};
  // Judge the copy by the number the book is stored under (Drive matches names loosely), as rename does.
  const stored = String(current.documentNumber ?? '').trim() || String(prevCtx.documentNumber ?? '').trim();
  if (!stored) throw new NumberTargetError(NO_STORED_NUMBER_MESSAGE);
  if (!sameStoredNumber(stored, from)) throw new NumberTargetError(SOURCE_MISMATCH_MESSAGE);
  // The new number can be another division. The outline copied below stays the source book's;
  // rename still refuses a different division.
  const target = checkNumberTarget(stored, to, { docType: String(prevCtx.docType || '') });
  if (!target.ok) throw new NumberTargetError(target.error);
  // Create document from Master (PLAN §3 / G6): same exact-copy path as any other book.
  if (bookRole(stored, current) === 'master' && !isPlaceholderDocNumber(to)) {
    return storeNewNumberedBook(opts.email, {
      documentNumber: to,
      fromMaster: stored,
      ctx: exactCopyContext(prevCtx, to),
    });
  }
  // A new job: client, description, project number, cover job lines and revision history are reset.
  const nextCtx = exactCopyContext(prevCtx, to);
  // Copying an unnumbered manual to a real number: the Master/Working label stays with the source.
  if (isPlaceholderDocNumber(from) && !isPlaceholderDocNumber(to)) delete nextCtx.manualStatus;
  const body: Record<string, unknown> = {
    ...resetJobDetailsForCopy(current, to, nextCtx),
    status: 'draft',
  };
  if (isPlaceholderDocNumber(to)) {
    const saved = await saveBook(opts.email, body, { keepSourceOutline: true });
    return { ...saved, ctx: saved.ctx ?? nextCtx };
  }
  // Register & Open's gate for the new number; its Current row and the book are stored together.
  const { result: saved, entry } = await storeWithRegisterRow({
    documentNumber: to,
    ctx: nextCtx,
    email: opts.email,
    mode: 'new',
    // saveBook writes Drive before the database: if it fails, nothing of the copy is left behind.
    store: async () => {
      try {
        return await saveBook(opts.email, body, { keepSourceOutline: true });
      } catch (err) {
        try {
          await deleteBook(to, { keepRegisterRow: true });
        } catch (cleanupErr) {
          console.error(`copy to ${to} not stored; removing its partial book failed`, cleanupErr);
        }
        throw err;
      }
    },
  });
  return { ...saved, ctx: saved.ctx ?? nextCtx, register: entry };
}

export const BOOK_CHECK_UNAVAILABLE_MESSAGE = 'Could not check whether this number already has a book, so nothing was stored. Try again.';

/**
 * Register & Open: the new number's Current row and its book are stored together, as Copy to new
 * number does. With `existingRow` (a register row's O&M button) the number's Current row must
 * already be on the register and is kept as it is. A number that already has a book is refused
 * (409), so nothing stored is written over; when that cannot be checked (Drive or the database
 * does not answer) nothing is stored (503). If the book is not stored, a row added here is removed.
 */
export async function storeNewNumberedBook(email: string, body: Record<string, unknown>, opts: { existingRow?: boolean } = {}) {
  const documentNumber = String(body.documentNumber || '').trim();
  if (!documentNumber || looksPlaceholder(documentNumber)) {
    throw new RegisterGateError('A document number from the generator is required.', 400);
  }
  const fromMaster = String(body.fromMaster || '').trim();
  let payload: Record<string, unknown> = { ...body, documentNumber };
  if (fromMaster) {
    // Server loads the Master; the client never sends Master content (PLAN §3).
    const master = await loadBook(fromMaster);
    if (!master || bookRole(fromMaster, master) !== 'master' || !bookAccess(email, fromMaster, master, 'read').ok) {
      throw new RegisterGateError('That Master was not found.', 404);
    }
    const clientCtx =
      body.ctx && typeof body.ctx === 'object' ? (body.ctx as Record<string, unknown>) : {};
    // Same exact copy as Copy to new number. The client's projectType and template ids are the
    // new number's division, not the master's outline, so they are not applied.
    const nextCtx = withoutLinkCtx(exactCopyContext(master.ctx, documentNumber, clientCtx));
    const publishedOn = publishedOnYmd(master.updatedAt);
    nextCtx.fromMaster = publishedOn ? `${fromMaster}@${publishedOn}` : fromMaster;
    nextCtx.documentNumber = documentNumber;
    nextCtx.num = documentNumber;
    payload = {
      ...resetJobDetailsForCopy(master as Record<string, unknown>, documentNumber, nextCtx),
      status: 'draft',
    };
    delete payload.createdAt;
    delete payload.updatedAt;
    delete payload.savedAt;
    delete payload.savedBy;
    delete payload.fromMaster;
  }
  if (!fromMaster) {
    // VERT 2026-11-04: a new book from a template starts with no stock Attachment Index (TOC).
    // Marker on the new book only; books stored before this keep their stock rows at open.
    const raw = payload.ctx && typeof payload.ctx === 'object' ? (payload.ctx as Record<string, unknown>) : {};
    payload = { ...payload, ctx: { ...raw, noStockAttachIndex: true } };
  }
  const ctx = payload.ctx && typeof payload.ctx === 'object' ? (payload.ctx as Record<string, unknown>) : {};
  let existing: unknown;
  try {
    existing = await loadBook(documentNumber, { failOnDriveError: true });
  } catch (err) {
    console.error(`book check before storing ${documentNumber}`, err);
    throw new RegisterGateError(BOOK_CHECK_UNAVAILABLE_MESSAGE, 503, err);
  }
  const hasBook = (cause?: unknown) =>
    new RegisterGateError(`${documentNumber} already has a book. Open it from its register row.`, 409, cause);
  if (existing) throw hasBook();
  const { result: saved, entry } = await storeWithRegisterRow({
    documentNumber,
    ctx,
    email,
    mode: opts.existingRow ? 'existing' : 'new',
    // Create-only: the database row is created first, so a request that fails here has written
    // nothing, and one that lost a race with another open of the same number is refused (409)
    // without touching the book the other stored. There is nothing of this request's to remove.
    store: async () => {
      try {
        return await saveBook(email, { ...payload, documentNumber }, { createOnly: true, keepSourceOutline: !!fromMaster });
      } catch (err) {
        throw err instanceof BookExistsError ? hasBook(err) : err;
      }
    },
  });
  return { ...saved, register: entry };
}

export function templateNumber(id: string): string {
  return 'TEMPLATE::' + String(id || '').trim();
}

export const TEMPLATE_SAVE_MESSAGE = 'Templates are saved from the template menu, not with Save Draft.';
export const TEMPLATE_RENAME_MESSAGE = 'Templates cannot be renamed or given a document number.';

/** A template's storage key (trimmed, any case). */
export function isTemplateKey(key: string): boolean {
  return key.trim().toUpperCase().startsWith('TEMPLATE::');
}

/** A template stored under another account: only the account that made it can replace it. */
export class TemplateOwnerError extends Error {
  readonly status = 403;
  constructor() {
    super('This template belongs to another account.');
    this.name = 'TemplateOwnerError';
  }
}

export async function saveTemplateRecord(email: string, row: Record<string, unknown>) {
  if (!isDatabaseConfigured()) {
    throw new Error('Templates cannot be stored until the server database is available.');
  }
  const id = String(row.id || '').trim();
  if (!id) throw new Error('template id required');
  const caller = String(email || '').trim().toLowerCase();
  const stored = await getPrismaOmManualRepository().getFull(templateNumber(id));
  if (stored) {
    // The account that first stored it; the saved owner field only when that is missing.
    const storedOwner = String(stored.createdBy || stored.ctx?.ownerEmail || '').trim().toLowerCase();
    // A template with no recorded owner can be replaced only by the app owner.
    if (storedOwner ? storedOwner !== caller : !isOwner(email)) throw new TemplateOwnerError();
  }
  const snap =
    row.snapshot && typeof row.snapshot === 'object'
      ? (row.snapshot as Record<string, unknown>)
      : {};
  const payload = sanitizeBookImages({
    documentNumber: templateNumber(id),
    ctx: {
      id,
      name: row.name,
      hint: row.hint,
      division: row.division,
      kind: row.kind,
      baseTemplateId: row.baseTemplateId,
      // Always the signed-in account; a value sent by the browser is ignored.
      ownerEmail: email,
      createdAt: row.createdAt,
    },
    fields: (snap.fields as Record<string, string>) || {},
    customSections: (snap.customSections as Record<string, unknown>) || {},
    mediaMap: (snap.mediaMap as Record<string, unknown>) || {},
    sectionOverrides: snap.sectionOverrides || { hidden: [], titles: {}, numbers: {} },
    cover: {},
    revisionRows: [],
  });
  await writeServer(templateNumber(id), payload, email, 'template');
  return { ok: true, id };
}

export async function listTemplateRecords(): Promise<Record<string, unknown>[]> {
  if (!isDatabaseConfigured()) return [];
  const rows = await getPrismaOmManualRepository().listSummaries(null, 'templates');
  const out: Record<string, unknown>[] = [];
  for (const row of rows) {
    if (row.status !== 'template' && !isTemplateNumber(row.documentNumber)) continue;
    const full = await getPrismaOmManualRepository().getFull(row.documentNumber);
    if (!full) continue;
    const ctx = full.ctx || {};
    out.push({
      id: ctx.id || String(row.documentNumber).replace(/^TEMPLATE::/, ''),
      name: ctx.name || 'Untitled template',
      hint: ctx.hint || '',
      division: savedTemplateDivision(ctx),
      kind: ((): DocKind => {
        const k = String(ctx.kind || '').trim().toUpperCase();
        return k === 'WSP' || k === 'OMM' || k === 'PCN' || k === 'MNT' || k === 'SOP' ? k : 'OMM';
      })(),
      baseTemplateId: ctx.baseTemplateId || '',
      ownerEmail: ctx.ownerEmail || full.createdBy || '',
      createdAt: ctx.createdAt || full.createdAt,
      snapshot: {
        fields: full.fields || {},
        customSections: full.customSections || {},
        sectionOverrides: ctx.sectionOverrides || { hidden: [], titles: {}, numbers: {} },
        mediaMap: full.mediaMap || {},
      },
    });
  }
  return out;
}
