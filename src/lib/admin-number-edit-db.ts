import { Prisma } from '@prisma/client';
import { prisma, isDatabaseConfigured } from './prisma';
import { looseNumberKey } from './loose-number';
import { looseNumberSql } from './loose-number-sql';
import { DriveCheckError, isUniqueViolation } from './draft-number-guard';
import { deleteDraftFromDrive, driveDraftsConfigured, findDraftFileId, saveDraftToDrive } from './drive-drafts';
import {
  checkNumberEdit,
  contextForNumberEdit,
  countNumberMentions,
  NUMBER_EDIT_AMBIGUOUS_CODE,
  NUMBER_EDIT_DUPLICATE_CODE,
  NUMBER_EDIT_PROTECTED_CODE,
  NUMBER_EDIT_PROTECTED_IDS,
  NUMBER_EDIT_PROTECTED_MESSAGE,
  isProtectedNumberEdit,
  NUMBER_EDIT_STALE_CODE,
  NUMBER_EDIT_STALE_MESSAGE,
  NUMBER_EDIT_TEMPLATE_SOURCE_MESSAGE,
  NUMBER_EDITS_KEY,
  numberEditDuplicateMessage,
  readNumberEdits,
  registerFieldsForNumber,
  type NumberEdit,
} from './admin-number-edit';

/** A refused number edit; nothing was written. */
export class NumberEditError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string
  ) {
    super(message);
    this.name = 'NumberEditError';
  }
}

function protectedError(): NumberEditError {
  return new NumberEditError(NUMBER_EDIT_PROTECTED_MESSAGE, 403, NUMBER_EDIT_PROTECTED_CODE);
}

export type NumberEditResult = {
  from: string;
  to: string;
  dryRun: boolean;
  warnings: string[];
  /** Register rows whose number changed (0 or 1). */
  registerRows: number;
  /** Register rows whose "superseded by" pointed at the old number and now point at the new one. */
  supersededLinks: number;
  /** Times the old number appears as typed text in the book; not changed. */
  textMentions: number;
  ctx: Record<string, unknown>;
  edit: NumberEdit;
  driveError?: string;
};

type BookRow = {
  id: string;
  documentNumber: string;
  status: string;
  ctx: unknown;
  fields: unknown;
  customSections: unknown;
  cover: unknown;
  revisionRows: unknown;
};
type RegisterRow = {
  id: string;
  documentNumber: string;
  baseKey: string;
  projectType: string;
  projectTypeName: string;
  projectNumber: string;
  client: string;
  description: string;
  docType: string;
  docTypeName: string;
  revision: string;
  revisionType: string;
  revisionLabel: string;
};

function asObject(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v) ? { ...(v as Record<string, unknown>) } : {};
}

/**
 * Changes a saved book's number in place, with its register row, in one transaction:
 * - the book row (documentNumber column, ctx.documentNumber/num and the ctx parts that still
 *   show the old number's parts) and the legacy cover.documentNumber key when present;
 * - the register row with that number (exact, else the one loose match): its number and the
 *   columns the number spells out;
 * - every register row whose supersededBy points at the old number, so the revision chain stays linked;
 * - an entry in ctx.numberEdits (who, when, old, new).
 * The book is locked and updated only while it still has the old number, so a stale dialog fails.
 * dryRun runs every check and returns the plan without writing.
 */
export async function editBookNumber(opts: { from: string; to: string; email: string; dryRun?: boolean }): Promise<NumberEditResult> {
  const from = String(opts.from ?? '').trim();
  const to = String(opts.to ?? '').trim();
  if (isProtectedNumberEdit(from, to)) throw protectedError();
  const check = checkNumberEdit(from, to);
  if (!check.ok) throw new NumberEditError(check.error, 400);
  if (!isDatabaseConfigured()) throw new NumberEditError('The database is not configured.', 503);

  // Drive matches names loosely, so the target only counts as taken when it is a different file.
  const drive = driveDraftsConfigured();
  if (drive && !opts.dryRun) {
    let toId: string | null;
    let fromId: string | null;
    try {
      [toId, fromId] = await Promise.all([findDraftFileId(to), findDraftFileId(from)]);
    } catch (err) {
      console.error('check Drive draft before number edit', err);
      throw new DriveCheckError(err);
    }
    if (toId && toId !== fromId) throw new NumberEditError(numberEditDuplicateMessage(to, 'book'), 409, NUMBER_EDIT_DUPLICATE_CODE);
  }

  const fromKey = looseNumberKey(from);
  const toKey = looseNumberKey(to);
  let result: NumberEditResult;
  try {
    result = await prisma.$transaction(async (tx) => {
      // Edits whose new numbers differ only by case, dash kind or spacing run one at a time, so
      // both cannot pass the duplicate checks below before either writes.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${toKey}))`;
      const books = await tx.$queryRaw<BookRow[]>`
        SELECT "id", "documentNumber", "status", "ctx", "fields", "customSections", "cover", "revisionRows"
        FROM "OmManualDraft" WHERE "documentNumber" = ${from} FOR UPDATE`;
      const book = books[0];
      if (!book) throw new NumberEditError(NUMBER_EDIT_STALE_MESSAGE, 409, NUMBER_EDIT_STALE_CODE);
      if (book.status === 'template') throw new NumberEditError(NUMBER_EDIT_TEMPLATE_SOURCE_MESSAGE, 400);
      if (NUMBER_EDIT_PROTECTED_IDS.includes(book.id)) throw protectedError();

      const loose = await tx.$queryRaw<RegisterRow[]>`
        SELECT "id", "documentNumber", "baseKey", "projectType", "projectTypeName", "projectNumber", "client",
               "description", "docType", "docTypeName", "revision", "revisionType", "revisionLabel"
        FROM "DocumentRegisterEntry"
        WHERE ${looseNumberSql(Prisma.sql`"documentNumber"`)} = ${fromKey}
        ORDER BY "id" FOR UPDATE`;
      const exact = loose.filter((r) => r.documentNumber === from);
      const reg = exact.length ? exact.slice(0, 1) : loose;
      if (reg.some((r) => NUMBER_EDIT_PROTECTED_IDS.includes(r.id))) throw protectedError();
      if (reg.length > 1) {
        throw new NumberEditError(
          `More than one register entry matches ${from} (${reg.map((r) => r.documentNumber).join(', ')}). Fix the register first.`,
          409,
          NUMBER_EDIT_AMBIGUOUS_CODE
        );
      }

      const takenBook = await tx.$queryRaw<{ documentNumber: string }[]>`
        SELECT "documentNumber" FROM "OmManualDraft"
        WHERE ${looseNumberSql(Prisma.sql`"documentNumber"`)} = ${toKey} AND "id" <> ${book.id}
        LIMIT 1`;
      if (takenBook.length) throw new NumberEditError(numberEditDuplicateMessage(to, 'book'), 409, NUMBER_EDIT_DUPLICATE_CODE);
      const skip = reg.map((r) => r.id);
      const takenRegister = await tx.$queryRaw<{ documentNumber: string }[]>`
        SELECT "documentNumber" FROM "DocumentRegisterEntry"
        WHERE ${looseNumberSql(Prisma.sql`"documentNumber"`)} = ${toKey}
          ${skip.length ? Prisma.sql`AND "id" NOT IN (${Prisma.join(skip)})` : Prisma.empty}
        LIMIT 1`;
      if (takenRegister.length) throw new NumberEditError(numberEditDuplicateMessage(to, 'register'), 409, NUMBER_EDIT_DUPLICATE_CODE);

      const links = await tx.$queryRaw<{ n: bigint }[]>`
        SELECT count(*)::bigint AS n FROM "DocumentRegisterEntry"
        WHERE ${looseNumberSql(Prisma.sql`"supersededBy"`)} = ${fromKey}`;

      const edit: NumberEdit = { at: new Date().toISOString(), by: opts.email, from, to, registerRows: reg.length };
      const ctx = contextForNumberEdit(book.ctx, from, to);
      ctx[NUMBER_EDITS_KEY] = [...readNumberEdits(book.ctx), edit];
      const cover = asObject(book.cover);
      const coverChanged = 'documentNumber' in cover;
      if (coverChanged) cover.documentNumber = to;
      const plan: NumberEditResult = {
        from,
        to,
        dryRun: !!opts.dryRun,
        warnings: check.warnings,
        registerRows: reg.length,
        supersededLinks: Number(links[0]?.n ?? 0),
        textMentions: countNumberMentions(from, book),
        ctx,
        edit,
      };
      if (opts.dryRun) return plan;

      const moved = await tx.omManualDraft.updateMany({
        where: { id: book.id, documentNumber: from },
        data: {
          documentNumber: to,
          ctx: ctx as Prisma.InputJsonValue,
          ...(coverChanged ? { cover: cover as Prisma.InputJsonValue } : {}),
          updatedBy: opts.email,
        },
      });
      if (moved.count !== 1) throw new NumberEditError(NUMBER_EDIT_STALE_MESSAGE, 409, NUMBER_EDIT_STALE_CODE);
      for (const r of reg) {
        await tx.documentRegisterEntry.update({
          where: { id: r.id },
          data: { documentNumber: to, ...registerFieldsForNumber(r, from, to) },
        });
      }
      if (plan.supersededLinks) {
        await tx.$executeRaw`
          UPDATE "DocumentRegisterEntry" SET "supersededBy" = ${to}, "updatedAt" = now()
          WHERE ${looseNumberSql(Prisma.sql`"supersededBy"`)} = ${fromKey}`;
      }
      return plan;
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw new NumberEditError(numberEditDuplicateMessage(to, 'book'), 409, NUMBER_EDIT_DUPLICATE_CODE);
    throw err;
  }

  if (drive && !result.dryRun) {
    // The database is the source of truth; the Drive mirror follows it, best effort.
    try {
      const row = await prisma.omManualDraft.findUnique({ where: { documentNumber: to } });
      if (row) {
        const ctx = asObject(row.ctx);
        const body = {
          documentNumber: to,
          ctx,
          fields: row.fields,
          customSections: row.customSections,
          mediaMap: row.mediaMap,
          cover: row.cover,
          revisionRows: row.revisionRows,
          sectionOverrides: ctx.sectionOverrides,
          savedAt: new Date().toISOString(),
          savedBy: opts.email,
          status: 'draft',
        };
        const saved = await saveDraftToDrive({ documentNumber: to, body });
        await deleteDraftFromDrive(from, { keepFileId: saved?.fileId });
      }
    } catch (err) {
      console.error('mirror number edit to Drive', err);
      result.driveError = err instanceof Error ? err.message : 'Drive update failed';
    }
  }
  return result;
}
