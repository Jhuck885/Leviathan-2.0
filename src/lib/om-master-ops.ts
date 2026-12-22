/**
 * Owner-only Publish to Master, Make Working copy, and Save copy as Master.
 * Publish / Working copy run in one interactive transaction: advisory lock on the Master key,
 * then FOR UPDATE on the rows touched. Drive mirror follows commit.
 * Save copy as Master snapshots a NUMBERED document into a new independent UNNUMBERED Master
 * (no masterOf / workingOf link to the source; source draft and register row untouched).
 */
import { Prisma } from '@prisma/client';
import { prisma, isDatabaseConfigured } from './prisma';
import { isOwner } from './owner';
import { newPlaceholderDocNumber, isPlaceholderDocNumber } from './om-unnumbered';
import { driveDraftsConfigured, saveDraftToDrive } from './drive-drafts';
import {
  bestEffortDeletePdfBlobs,
  duplicateReferencedPdfBlobs,
  PdfBlobDuplicateError,
  type BlobCopyDeps,
} from './pdf-blob-duplicate';
import {
  LINK_CTX_KEYS,
  MASTER_DIVISION_KEY,
  MASTER_DIVISIONS,
  MASTER_HAS_WORKING_CODE,
  MASTER_HAS_WORKING_MESSAGE,
  MASTER_NAME_KEY,
  MASTER_OF_KEY,
  MasterLinkError,
  PUBLISH_NAME_REQUIRED_CODE,
  PUBLISH_NAME_REQUIRED_MESSAGE,
  PUBLISH_SAVE_FIRST_CODE,
  PUBLISH_SAVE_FIRST_MESSAGE,
  PUBLISHED_AT_KEY,
  WORKING_DUPLICATE_CODE,
  WORKING_DUPLICATE_MESSAGE,
  WORKING_OF_KEY,
  isMasterStatus,
  linkValid,
  masterDivisionOf,
  masterLockLabel,
  masterNameOf,
  masterHasDirectEdits,
  masterOf,
  publishedAtOf,
  resolveWorkingLink,
  workingOf,
  type BookRowLike,
  type MasterDivision,
} from './om-master-link';

type DraftRow = {
  id: string;
  documentNumber: string;
  templateId: string;
  ctx: unknown;
  fields: unknown;
  customSections: unknown;
  mediaMap: unknown;
  cover: unknown;
  revisionRows: unknown;
  status: string;
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: Date;
  updatedAt: Date;
};

type Tx = Prisma.TransactionClient;

async function lockMaster(tx: Tx, masterKey: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${masterLockLabel(masterKey)}))`;
}

async function loadForUpdate(tx: Tx, documentNumber: string): Promise<DraftRow | null> {
  const rows = await tx.$queryRaw<DraftRow[]>`
    SELECT "id", "documentNumber", "templateId", "ctx", "fields", "customSections", "mediaMap",
           "cover", "revisionRows", "status", "createdBy", "updatedBy", "createdAt", "updatedAt"
    FROM "OmManualDraft" WHERE "documentNumber" = ${documentNumber} FOR UPDATE`;
  return rows[0] ?? null;
}

async function workingsOfMaster(tx: Tx, masterKey: string): Promise<DraftRow[]> {
  return tx.$queryRaw<DraftRow[]>`
    SELECT "id", "documentNumber", "templateId", "ctx", "fields", "customSections", "mediaMap",
           "cover", "revisionRows", "status", "createdBy", "updatedBy", "createdAt", "updatedAt"
    FROM "OmManualDraft"
    WHERE ctx->>'workingOf' = ${masterKey}
    ORDER BY "createdAt" ASC
    FOR UPDATE`;
}

function asObject(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? { ...(raw as Record<string, unknown>) } : {};
}

function contentFrom(row: DraftRow) {
  return {
    templateId: row.templateId,
    fields: asObject(row.fields),
    customSections: asObject(row.customSections),
    mediaMap: asObject(row.mediaMap),
    cover: asObject(row.cover),
    revisionRows: Array.isArray(row.revisionRows) ? row.revisionRows : [],
  };
}

function toBookLike(row: DraftRow): BookRowLike {
  return {
    documentNumber: row.documentNumber,
    updatedAt: row.updatedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    ctx: row.ctx,
  };
}

function assertOwner(email: string): void {
  if (!isOwner(email)) {
    throw new MasterLinkError(403, 'OWNER_ONLY', 'Only the owner can do this.');
  }
}

function parseDivision(raw: unknown): MasterDivision | '' {
  const v = String(raw ?? '').trim().toUpperCase();
  return (MASTER_DIVISIONS as readonly string[]).includes(v) ? (v as MasterDivision) : '';
}

async function mirrorDrive(documentNumber: string, row: DraftRow, email: string): Promise<string> {
  if (!driveDraftsConfigured()) return '';
  try {
    const ctx = asObject(row.ctx);
    await saveDraftToDrive({
      documentNumber,
      body: {
        documentNumber,
        ctx,
        fields: row.fields,
        customSections: row.customSections,
        mediaMap: row.mediaMap,
        cover: row.cover,
        revisionRows: row.revisionRows,
        templateId: row.templateId,
        savedAt: new Date().toISOString(),
        savedBy: email,
        status: 'draft',
      },
    });
    return '';
  } catch (err) {
    console.error('Drive mirror after master op', err);
    return err instanceof Error ? err.message : 'Drive mirror failed';
  }
}

export type PublishInput = {
  email: string;
  workingNumber: string;
  expectUpdatedAt: string;
  name?: string;
  division?: string;
};

export type PublishResult = {
  ok: true;
  masterNumber: string;
  workingNumber: string;
  publishedAt: string;
  name: string;
  division: MasterDivision;
  created: boolean;
  overwriteWarning: boolean;
  driveError?: string;
};

export async function publishToMaster(input: PublishInput): Promise<PublishResult> {
  assertOwner(input.email);
  if (!isDatabaseConfigured()) throw new MasterLinkError(503, 'NO_DATABASE', 'Database is not configured.');
  const workingNumber = String(input.workingNumber || '').trim();
  if (!isPlaceholderDocNumber(workingNumber)) {
    throw new MasterLinkError(400, 'NOT_WORKING', 'Publish needs a Working book.');
  }
  const expectUpdatedAt = String(input.expectUpdatedAt || '').trim();
  if (!expectUpdatedAt) {
    throw new MasterLinkError(409, PUBLISH_SAVE_FIRST_CODE, PUBLISH_SAVE_FIRST_MESSAGE);
  }

  const inner = await prisma.$transaction(async (tx) => {
    // Peek Working first (no lock yet) only to learn the Master key for the advisory lock.
    const peek = await tx.omManualDraft.findUnique({ where: { documentNumber: workingNumber } });
    if (!peek) throw new MasterLinkError(404, 'NOT_FOUND', 'Working book not found.');
    const peekCtx = asObject(peek.ctx);
    let masterKey = workingOf(peekCtx);
    const firstPublish = !masterKey;
    if (firstPublish) masterKey = newPlaceholderDocNumber();

    await lockMaster(tx, masterKey);
    const working = await loadForUpdate(tx, workingNumber);
    if (!working) throw new MasterLinkError(404, 'NOT_FOUND', 'Working book not found.');
    if (working.updatedAt.toISOString() !== expectUpdatedAt) {
      throw new MasterLinkError(409, PUBLISH_SAVE_FIRST_CODE, PUBLISH_SAVE_FIRST_MESSAGE);
    }
    const wCtx = asObject(working.ctx);
    if (isMasterStatus(wCtx)) {
      throw new MasterLinkError(400, 'NOT_WORKING', 'Publish needs a Working book.');
    }

    // Resolve link under the lock.
    let linkedMaster: DraftRow | null = null;
    const claimedKey = workingOf(wCtx);
    if (claimedKey) {
      linkedMaster = await loadForUpdate(tx, claimedKey);
      const siblings = await workingsOfMaster(tx, claimedKey);
      const state = resolveWorkingLink(toBookLike(working), linkedMaster ? toBookLike(linkedMaster) : null, siblings.map(toBookLike));
      if (state.kind === 'duplicate') {
        throw new MasterLinkError(409, WORKING_DUPLICATE_CODE, WORKING_DUPLICATE_MESSAGE, {
          workingNumber: state.canonicalWorkingKey,
        });
      }
      if (state.kind === 'unlinked') {
        // Master gone or invalid: treat as first publish into a new key.
        linkedMaster = null;
        masterKey = newPlaceholderDocNumber();
        await lockMaster(tx, masterKey);
      } else {
        masterKey = claimedKey;
      }
    }

    // Existing Master under this key (legacy or linked).
    if (!linkedMaster) {
      linkedMaster = await loadForUpdate(tx, masterKey);
    }

    const overwriteWarning = linkedMaster
      ? !publishedAtOf(asObject(linkedMaster.ctx)) ||
        linkedMaster.updatedAt.getTime() > Date.parse(publishedAtOf(asObject(linkedMaster.ctx)) || '0') + 1
      : false;

    const name = String(input.name ?? '').trim() || masterNameOf(asObject(linkedMaster?.ctx));
    let division = parseDivision(input.division) || masterDivisionOf(asObject(linkedMaster?.ctx));
    const creating = !linkedMaster;
    if (creating || !name || !division) {
      // First publish (or legacy without name/division): both required.
      if (!name || !division) {
        throw new MasterLinkError(400, PUBLISH_NAME_REQUIRED_CODE, PUBLISH_NAME_REQUIRED_MESSAGE);
      }
    }
    if (!division) division = 'PS';

    const T = new Date();
    const publishedAt = T.toISOString();
    const content = contentFrom(working);
    // Master ctx = Working ctx minus workingOf + Master fields.
    const masterCtx: Record<string, unknown> = { ...wCtx };
    delete masterCtx[WORKING_OF_KEY];
    masterCtx.documentNumber = masterKey;
    masterCtx.manualStatus = 'Master';
    masterCtx[MASTER_OF_KEY] = workingNumber;
    masterCtx[MASTER_NAME_KEY] = name;
    masterCtx[MASTER_DIVISION_KEY] = division;
    masterCtx[PUBLISHED_AT_KEY] = publishedAt;
    // masterDivision is catalog/picker metadata only; never overwrite the book's outline projectType.
    if (!String(masterCtx.projectType || '').trim()) masterCtx.projectType = division;

    let masterRow: DraftRow;
    if (creating) {
      masterRow = await tx.omManualDraft.create({
        data: {
          documentNumber: masterKey,
          templateId: content.templateId,
          ctx: masterCtx as Prisma.InputJsonValue,
          fields: content.fields as Prisma.InputJsonValue,
          customSections: content.customSections as Prisma.InputJsonValue,
          mediaMap: content.mediaMap as Prisma.InputJsonValue,
          cover: content.cover as Prisma.InputJsonValue,
          revisionRows: content.revisionRows as Prisma.InputJsonValue,
          status: 'draft',
          createdBy: input.email,
          updatedBy: input.email,
          createdAt: T,
          updatedAt: T,
        },
      });
    } else {
      const updated = await tx.omManualDraft.updateMany({
        where: { id: linkedMaster!.id, documentNumber: masterKey },
        data: {
          templateId: content.templateId,
          ctx: masterCtx as Prisma.InputJsonValue,
          fields: content.fields as Prisma.InputJsonValue,
          customSections: content.customSections as Prisma.InputJsonValue,
          mediaMap: content.mediaMap as Prisma.InputJsonValue,
          cover: content.cover as Prisma.InputJsonValue,
          revisionRows: content.revisionRows as Prisma.InputJsonValue,
          status: 'draft',
          updatedBy: input.email,
          updatedAt: T,
        },
      });
      if (updated.count !== 1) {
        throw new MasterLinkError(409, PUBLISH_SAVE_FIRST_CODE, PUBLISH_SAVE_FIRST_MESSAGE);
      }
      masterRow = (await loadForUpdate(tx, masterKey))!;
    }

    // Working gets workingOf if it lacked it; content otherwise untouched.
    if (workingOf(wCtx) !== masterKey) {
      const nextW = { ...wCtx, [WORKING_OF_KEY]: masterKey, manualStatus: 'Working' };
      await tx.omManualDraft.update({
        where: { id: working.id },
        data: { ctx: nextW as Prisma.InputJsonValue, updatedBy: input.email },
      });
    }

    return {
      ok: true as const,
      masterNumber: masterKey,
      workingNumber,
      publishedAt,
      name,
      division: division as MasterDivision,
      created: creating,
      overwriteWarning,
      masterRow,
    };
  });

  const driveError = await mirrorDrive(inner.masterNumber, inner.masterRow, input.email);
  const result: PublishResult = {
    ok: true,
    masterNumber: inner.masterNumber,
    workingNumber: inner.workingNumber,
    publishedAt: inner.publishedAt,
    name: inner.name,
    division: inner.division,
    created: inner.created,
    overwriteWarning: inner.overwriteWarning,
  };
  return driveError ? { ...result, driveError } : result;
}

export type WorkingCopyInput = { email: string; masterNumber: string };
export type WorkingCopyResult = {
  ok: true;
  workingNumber: string;
  masterNumber: string;
  driveError?: string;
};

export async function makeWorkingCopy(input: WorkingCopyInput): Promise<WorkingCopyResult> {
  assertOwner(input.email);
  if (!isDatabaseConfigured()) throw new MasterLinkError(503, 'NO_DATABASE', 'Database is not configured.');
  const masterNumber = String(input.masterNumber || '').trim();
  if (!isPlaceholderDocNumber(masterNumber)) {
    throw new MasterLinkError(400, 'NOT_MASTER', 'Make Working copy needs a Master.');
  }

  const inner = await prisma.$transaction(async (tx) => {
    await lockMaster(tx, masterNumber);
    const master = await loadForUpdate(tx, masterNumber);
    if (!master || !isMasterStatus(asObject(master.ctx))) {
      throw new MasterLinkError(404, 'NOT_FOUND', 'Master not found.');
    }
    const existing = await workingsOfMaster(tx, masterNumber);
    // Uniqueness: any live Working that validly claims this Master blocks.
    for (const w of existing) {
      if (linkValid(toBookLike(w), toBookLike(master))) {
        throw new MasterLinkError(409, MASTER_HAS_WORKING_CODE, MASTER_HAS_WORKING_MESSAGE, {
          workingNumber: w.documentNumber,
        });
      }
    }
    // Also honour masterOf when it points at a still-present Working.
    const back = masterOf(asObject(master.ctx));
    if (back) {
      const pointed = existing.find((w) => w.documentNumber === back) || (await loadForUpdate(tx, back));
      if (pointed && workingOf(asObject(pointed.ctx)) === masterNumber) {
        throw new MasterLinkError(409, MASTER_HAS_WORKING_CODE, MASTER_HAS_WORKING_MESSAGE, {
          workingNumber: pointed.documentNumber,
        });
      }
    }

    const workingNumber = newPlaceholderDocNumber();
    const mCtx = asObject(master.ctx);
    const wCtx: Record<string, unknown> = { ...mCtx };
    for (const k of LINK_CTX_KEYS) {
      if (k !== WORKING_OF_KEY) delete wCtx[k];
    }
    wCtx.documentNumber = workingNumber;
    wCtx.manualStatus = 'Working';
    wCtx[WORKING_OF_KEY] = masterNumber;
    // Preserve the master's outline projectType; fall back to masterDivision only if missing.
    if (!String(wCtx.projectType || '').trim()) {
      const div = masterDivisionOf(mCtx);
      if (div) wCtx.projectType = div;
    }

    const content = contentFrom(master);
    const workingRow = await tx.omManualDraft.create({
      data: {
        documentNumber: workingNumber,
        templateId: content.templateId,
        ctx: wCtx as Prisma.InputJsonValue,
        fields: content.fields as Prisma.InputJsonValue,
        customSections: content.customSections as Prisma.InputJsonValue,
        mediaMap: content.mediaMap as Prisma.InputJsonValue,
        cover: content.cover as Prisma.InputJsonValue,
        revisionRows: content.revisionRows as Prisma.InputJsonValue,
        status: 'draft',
        createdBy: input.email,
        updatedBy: input.email,
      },
    });

    // Master row must be byte-identical (no write). Re-read for the caller.
    return {
      ok: true as const,
      workingNumber,
      masterNumber,
      workingRow,
    };
  });

  const driveError = await mirrorDrive(inner.workingNumber, inner.workingRow, input.email);
  const result: WorkingCopyResult = {
    ok: true,
    workingNumber: inner.workingNumber,
    masterNumber: inner.masterNumber,
  };
  return driveError ? { ...result, driveError } : result;
}


export type SaveCopyAsMasterInput = {
  email: string;
  sourceNumber: string;
  name: string;
  /** Optional; defaults from the source ctx.projectType when it is a Master division. */
  division?: string;
};

export type SaveCopyAsMasterResult = {
  ok: true;
  masterNumber: string;
  sourceNumber: string;
  publishedAt: string;
  name: string;
  division: MasterDivision;
  driveError?: string;
};

/**
 * Snapshot a NUMBERED document into a brand-new UNNUMBERED Master.
 * The Master is fully independent of the source: no masterOf/workingOf link, no register write,
 * and content (including mediaMap dataUrls) is deep-copied into the new row. Attached PDFs under
 * om-pdfs/ are duplicated to new pathnames (uploads already use a random suffix) so the Master
 * and source share no blobs. Images live as dataUrls inside mediaMap JSON. No schema change.
 * Blob copies run BEFORE the DB transaction so network I/O never holds a connection or hits the
 * interactive ~5s timeout; the short transaction only inserts the Master.
 * `blobDeps` is for tests (mock store); production uses the private Blob store.
 */
export async function saveCopyAsMaster(
  input: SaveCopyAsMasterInput,
  blobDeps?: BlobCopyDeps
): Promise<SaveCopyAsMasterResult> {
  assertOwner(input.email);
  if (!isDatabaseConfigured()) throw new MasterLinkError(503, 'NO_DATABASE', 'Database is not configured.');
  const sourceNumber = String(input.sourceNumber || '').trim();
  if (!sourceNumber) {
    throw new MasterLinkError(400, 'NOT_FOUND', 'Document not found.');
  }
  if (isPlaceholderDocNumber(sourceNumber)) {
    throw new MasterLinkError(
      400,
      'NOT_NUMBERED',
      'Save copy as Master needs a numbered document. Use Publish to Master for a Working book.'
    );
  }
  const name = String(input.name ?? '').trim();
  if (!name) {
    throw new MasterLinkError(400, PUBLISH_NAME_REQUIRED_CODE, PUBLISH_NAME_REQUIRED_MESSAGE);
  }

  // Owner check + source lookup before any blob I/O or transaction.
  const sourceRow = await prisma.omManualDraft.findUnique({ where: { documentNumber: sourceNumber } });
  if (!sourceRow) throw new MasterLinkError(404, 'NOT_FOUND', 'Document not found.');
  const source = sourceRow as DraftRow;
  const sCtx = asObject(source.ctx);
  if (isMasterStatus(sCtx)) {
    throw new MasterLinkError(400, 'NOT_NUMBERED', 'Save copy as Master needs a numbered document.');
  }

  const division = parseDivision(input.division) || parseDivision(sCtx.projectType);
  if (!division) {
    throw new MasterLinkError(400, PUBLISH_NAME_REQUIRED_CODE, PUBLISH_NAME_REQUIRED_MESSAGE);
  }

  // Deep-copy so the Master's JSON is independent of the source row's in-memory objects.
  // mediaMap may hold dataUrl image bytes and om-pdfs/ pathnames; PDFs are duplicated to new
  // pathnames BEFORE the DB transaction so books share no blobs and the txn stays short.
  const rawContent = JSON.parse(JSON.stringify(contentFrom(source))) as ReturnType<typeof contentFrom>;
  let createdBlobs: string[] = [];
  try {
    let content = rawContent;
    try {
      const dup = await duplicateReferencedPdfBlobs(rawContent, blobDeps);
      content = dup.content;
      createdBlobs = dup.created;
    } catch (err) {
      if (err instanceof PdfBlobDuplicateError) {
        throw new MasterLinkError(503, 'PDF_COPY_FAILED', err.message);
      }
      throw err;
    }

    const masterKey = newPlaceholderDocNumber();
    const T = new Date();
    const publishedAt = T.toISOString();
    // Fresh Master ctx: copy source job fields, strip every link key, never set masterOf.
    const masterCtx: Record<string, unknown> = JSON.parse(JSON.stringify(sCtx));
    for (const k of LINK_CTX_KEYS) delete masterCtx[k];
    masterCtx.documentNumber = masterKey;
    masterCtx.manualStatus = 'Master';
    masterCtx[MASTER_NAME_KEY] = name;
    masterCtx[MASTER_DIVISION_KEY] = division;
    masterCtx[PUBLISHED_AT_KEY] = publishedAt;
    // masterDivision is catalog/picker metadata only; never overwrite the source outline's projectType.
    if (!String(masterCtx.projectType || '').trim()) masterCtx.projectType = division;
    // Explicit: no back-pointer to the numbered source (full independence).
    delete masterCtx[MASTER_OF_KEY];
    delete masterCtx[WORKING_OF_KEY];

    // Short transaction: insert the Master only (no blob I/O, no source write).
    const inner = await prisma.$transaction(async (tx) => {
      await lockMaster(tx, masterKey);
      const masterRow = await tx.omManualDraft.create({
        data: {
          documentNumber: masterKey,
          templateId: content.templateId,
          ctx: masterCtx as Prisma.InputJsonValue,
          fields: content.fields as Prisma.InputJsonValue,
          customSections: content.customSections as Prisma.InputJsonValue,
          mediaMap: content.mediaMap as Prisma.InputJsonValue,
          cover: content.cover as Prisma.InputJsonValue,
          revisionRows: content.revisionRows as Prisma.InputJsonValue,
          status: 'draft',
          createdBy: input.email,
          updatedBy: input.email,
          createdAt: T,
          updatedAt: T,
        },
      });

      return {
        ok: true as const,
        masterNumber: masterKey,
        sourceNumber,
        publishedAt,
        name,
        division: division as MasterDivision,
        masterRow,
      };
    });

    const driveError = await mirrorDrive(inner.masterNumber, inner.masterRow, input.email);
    const result: SaveCopyAsMasterResult = {
      ok: true,
      masterNumber: inner.masterNumber,
      sourceNumber: inner.sourceNumber,
      publishedAt: inner.publishedAt,
      name: inner.name,
      division: inner.division,
    };
    return driveError ? { ...result, driveError } : result;
  } catch (err) {
    // Duplication or insert failed: drop only the NEW pathnames we created (never source).
    await bestEffortDeletePdfBlobs(createdBlobs, blobDeps);
    throw err;
  }
}

/** Owner delete of a Master or Working under the Master advisory lock. Returns whether a row went. */
export async function deleteLinkedBook(email: string, documentNumber: string): Promise<boolean> {
  assertOwner(email);
  if (!isDatabaseConfigured() || !isPlaceholderDocNumber(documentNumber)) return false;
  return prisma.$transaction(async (tx) => {
    const row = await tx.omManualDraft.findUnique({ where: { documentNumber } });
    if (!row) return false;
    const ctx = asObject(row.ctx);
    const masterKey = isMasterStatus(ctx) ? documentNumber : workingOf(ctx) || documentNumber;
    await lockMaster(tx, masterKey);
    const locked = await loadForUpdate(tx, documentNumber);
    if (!locked) return false;
    await tx.omManualDraft.delete({ where: { id: locked.id } });
    return true;
  });
}

/** Read helpers for UI (no lock): Working link state and whether Master has direct edits. */
export async function readWorkingLinkState(workingNumber: string): Promise<{
  state: ReturnType<typeof resolveWorkingLink>;
  master: BookRowLike | null;
  masterHasDirectEdits: boolean;
}> {
  if (!isDatabaseConfigured()) {
    return { state: { kind: 'unlinked', reason: 'no-link' }, master: null, masterHasDirectEdits: false };
  }
  const working = await prisma.omManualDraft.findUnique({ where: { documentNumber: workingNumber } });
  if (!working) {
    return { state: { kind: 'unlinked', reason: 'no-link' }, master: null, masterHasDirectEdits: false };
  }
  const masterKey = workingOf(asObject(working.ctx));
  const master = masterKey
    ? await prisma.omManualDraft.findUnique({ where: { documentNumber: masterKey } })
    : null;
  const siblings = masterKey
    ? await prisma.$queryRaw<DraftRow[]>`
        SELECT "id", "documentNumber", "templateId", "ctx", "fields", "customSections", "mediaMap",
               "cover", "revisionRows", "status", "createdBy", "updatedBy", "createdAt", "updatedAt"
        FROM "OmManualDraft" WHERE ctx->>'workingOf' = ${masterKey} ORDER BY "createdAt" ASC`
    : [];
  const state = resolveWorkingLink(
    toBookLike(working as DraftRow),
    master ? toBookLike(master as DraftRow) : null,
    siblings.map(toBookLike)
  );
  const masterLike = master ? toBookLike(master as DraftRow) : null;
  return {
    state,
    master: masterLike,
    masterHasDirectEdits: masterLike ? masterHasDirectEdits(masterLike) : false,
  };
}

export async function readMasterWorkingNumber(masterNumber: string): Promise<string | null> {
  if (!isDatabaseConfigured()) return null;
  const master = await prisma.omManualDraft.findUnique({ where: { documentNumber: masterNumber } });
  if (!master || !isMasterStatus(asObject(master.ctx))) return null;
  const back = masterOf(asObject(master.ctx));
  if (back) {
    const w = await prisma.omManualDraft.findUnique({ where: { documentNumber: back } });
    if (w && workingOf(asObject(w.ctx)) === masterNumber) return back;
  }
  const rows = await prisma.$queryRaw<{ documentNumber: string }[]>`
    SELECT "documentNumber" FROM "OmManualDraft"
    WHERE ctx->>'workingOf' = ${masterNumber}
    ORDER BY "createdAt" ASC LIMIT 1`;
  const n = rows[0]?.documentNumber;
  if (!n) return null;
  const w = await prisma.omManualDraft.findUnique({ where: { documentNumber: n } });
  return w && linkValid(toBookLike(w as DraftRow), toBookLike(master as DraftRow)) ? n : null;
}

// Re-export for callers that only need the flag without a circular import in readWorkingLinkState.
export { masterHasDirectEdits } from './om-master-link';
