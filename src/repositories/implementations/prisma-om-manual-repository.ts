

import type { Prisma } from '@prisma/client';
import { NUMBER_EDITS_KEY } from '@/lib/admin-number-edit';
import type { OmManualRepository } from '../om-manual-repository';
import { prisma, isDatabaseConfigured } from '@/lib/prisma';
import { BookExistsError, isUniqueViolation } from '@/lib/draft-number-guard';
import { BookDeletedError, BookStaleError } from '@/lib/book-access';
import { LOOSE_DASHES, LOOSE_HYPHENS, looseNumberKey } from '@/lib/loose-number';
import { keptManualStatus } from '@/lib/om-unnumbered';
import { revisionRank } from '@/lib/revision-order';
import { looseRegisterRows } from './prisma-document-register-repository';

/** More than one book matches a number once case and dash kind are ignored; nothing is deleted. */
export class BookMatchAmbiguousError extends Error {
  constructor(documentNumber: string, readonly numbers: string[]) {
    super(`More than one saved book matches ${documentNumber} (${numbers.join(', ')}). Nothing was deleted; delete the exact number instead.`);
    this.name = 'BookMatchAmbiguousError';
  }
}

type DeletedRow = { documentNumber: string; supersededBy: string | null };

/** Highest revision first (0, 0.1–0.5, A–E); revisions outside the scheme last, newest first among equals. */
function byRevisionDesc(a: { revision: string; updatedAt: Date }, b: { revision: string; updatedAt: Date }): number {
  const ra = revisionRank(a.revision);
  const rb = revisionRank(b.revision);
  if (ra !== rb) return (rb ?? -1) - (ra ?? -1);
  return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
}

/**
 * Rows still Superseded by a number that is now gone never point at a missing number. Per
 * document, in this order:
 * 1. the deleted row was itself superseded by a number that still has a row (a middle revision):
 *    they point at that number;
 * 2. the document has a Current row: they point at it;
 * 3. otherwise the highest revision among them becomes Current again and the others point at it.
 * Returns the ids made Current.
 */
async function restoreSupersededBy(tx: Prisma.TransactionClient, key: string, deleted: DeletedRow[] = []): Promise<string[]> {
  if (!key) return [];
  const preds = await tx.$queryRaw<{ id: string; baseKey: string; revision: string; updatedAt: Date }[]>`
    SELECT "id", "baseKey", "revision", "updatedAt" FROM "DocumentRegisterEntry"
    WHERE "status" = 'Superseded' AND "supersededBy" IS NOT NULL
      AND upper(translate("supersededBy", ${LOOSE_DASHES}, ${LOOSE_HYPHENS})) = ${key}
    ORDER BY "updatedAt" DESC`;
  if (!preds.length) return [];
  // The deleted row's own successor, when it had one and that number still has a register row.
  const deletedKeys = new Set(deleted.map((d) => looseNumberKey(d.documentNumber)));
  let successor: string | null = null;
  const own = deleted.find((d) => d.supersededBy && looseNumberKey(d.documentNumber) === key) || deleted.find((d) => d.supersededBy);
  if (own?.supersededBy && !deletedKeys.has(looseNumberKey(own.supersededBy))) {
    const hits = await looseRegisterRows(tx, own.supersededBy);
    successor = hits[0]?.documentNumber ?? null;
  }
  const byBase = new Map<string, typeof preds>();
  for (const p of preds) byBase.set(p.baseKey, [...(byBase.get(p.baseKey) || []), p]);
  const restored: string[] = [];
  for (const [baseKey, group] of byBase) {
    let target = successor;
    if (!target) {
      const current = await tx.documentRegisterEntry.findFirst({
        where: { baseKey, status: 'Current' },
        orderBy: { updatedAt: 'desc' },
        select: { documentNumber: true },
      });
      target = current?.documentNumber ?? null;
    }
    let rest = group;
    if (!target) {
      const [pick, ...others] = [...group].sort(byRevisionDesc);
      await tx.documentRegisterEntry.update({ where: { id: pick.id }, data: { status: 'Current', supersededBy: null } });
      restored.push(pick.id);
      const made = await tx.documentRegisterEntry.findUnique({ where: { id: pick.id }, select: { documentNumber: true } });
      target = made?.documentNumber ?? null;
      rest = others;
    }
    for (const p of rest) {
      if (target) await tx.documentRegisterEntry.update({ where: { id: p.id }, data: { supersededBy: target } });
    }
  }
  return restored;
}

export type OmDraftPayload = {
  documentNumber: string;
  templateId?: string;
  ctx: Record<string, unknown>;
  fields: Record<string, string>;
  customSections: Record<string, unknown>;
  mediaMap: Record<string, unknown>;
  cover: Record<string, unknown>;
  revisionRows: unknown[];
  status?: 'draft' | 'final' | 'template';
  createdBy?: string | null;
  updatedBy?: string | null;
};

export type OmDraftRecord = OmDraftPayload & {
  id: string;
  createdAt: string;
  updatedAt: string;
};


function asJson(value: unknown): Prisma.InputJsonValue {
  return (value ?? {}) as Prisma.InputJsonValue;
}

function approxBytes(value: unknown): number {
  try {
    return new TextEncoder().encode(JSON.stringify(value ?? null)).length;
  } catch {
    return 0;
  }
}

/** A stored version stamp as the ISO string the row's updatedAt prints as ('' when none or unreadable). */
function sameVersion(raw: string | undefined): string {
  const t = Date.parse(String(raw || '').trim());
  return Number.isFinite(t) ? new Date(t).toISOString() : '';
}

function toRecord(row: {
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
}): OmDraftRecord {
  return {
    id: row.id,
    documentNumber: row.documentNumber,
    templateId: row.templateId,
    ctx: (row.ctx as Record<string, unknown>) || {},
    fields: (row.fields as Record<string, string>) || {},
    customSections: (row.customSections as Record<string, unknown>) || {},
    mediaMap: (row.mediaMap as Record<string, unknown>) || {},
    cover: (row.cover as Record<string, unknown>) || {},
    revisionRows: Array.isArray(row.revisionRows) ? row.revisionRows : [],
    status: (row.status as 'draft' | 'final' | 'template') || 'draft',
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export type SummaryKind = 'books' | 'templates';

// A template is a row saved with status "template" or under a TEMPLATE:: key (isTemplateNumber).
function summaryWhere(kind: SummaryKind): Prisma.OmManualDraftWhereInput {
  const template = [{ status: 'template' }, { documentNumber: { startsWith: 'TEMPLATE::' } }];
  return kind === 'templates'
    ? { OR: template }
    : { AND: [{ status: { not: 'template' } }, { NOT: { documentNumber: { startsWith: 'TEMPLATE::' } } }] };
}

export class PrismaOmManualRepository implements OmManualRepository {
  async getByDocumentNumber(documentNumber: string) {
    if (!isDatabaseConfigured()) return null;
    const row = await prisma.omManualDraft.findUnique({
      where: { documentNumber },
    });
    if (!row) return null;
    return {
      id: row.id,
      documentNumber: row.documentNumber,
      templateId: row.templateId,
      sections: (row.fields as Record<string, string>) || {},
      customSections: [],
      status: (row.status as 'draft' | 'final') || 'draft',
      createdBy: row.createdBy,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async save(draft: {
    id?: string;
    documentNumber: string;
    templateId: string;
    sections: Record<string, string>;
    customSections: unknown[];
    status: 'draft' | 'final';
    createdBy?: string | null;
  }) {
    const row = await prisma.omManualDraft.upsert({
      where: { documentNumber: draft.documentNumber },
      create: {
        documentNumber: draft.documentNumber,
        templateId: draft.templateId || 'flowtronex-ps-standard',
        ctx: asJson({}),
        fields: asJson(draft.sections || {}),
        customSections: asJson(draft.customSections || {}),
        mediaMap: asJson({}),
        cover: asJson({}),
        revisionRows: asJson([]),
        status: draft.status || 'draft',
        createdBy: draft.createdBy ?? null,
        updatedBy: draft.createdBy ?? null,
      },
      update: {
        fields: asJson(draft.sections || {}),
        status: draft.status || 'draft',
        updatedBy: draft.createdBy ?? null,
      },
    });
    return {
      id: row.id,
      documentNumber: row.documentNumber,
      templateId: row.templateId,
      sections: (row.fields as Record<string, string>) || {},
      customSections: [],
      status: (row.status as 'draft' | 'final') || 'draft',
      createdBy: row.createdBy,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async delete(documentNumber: string): Promise<void> {
    if (!isDatabaseConfigured()) return;
    await prisma.omManualDraft.deleteMany({ where: { documentNumber } });
  }

  /**
   * Throws BookMatchAmbiguousError when no book has this exact number and more than one matches it
   * once case and dash kind are ignored. Run before anything is deleted (Drive included), so a
   * refusal really deleted nothing. deleteWithRegisterRows checks again inside its transaction.
   */
  async assertSingleLooseBook(documentNumber: string): Promise<void> {
    if (!isDatabaseConfigured()) return;
    const exact = await prisma.omManualDraft.findUnique({ where: { documentNumber }, select: { id: true } });
    if (exact) return;
    const key = looseNumberKey(documentNumber);
    if (!key) return;
    const hits = await prisma.$queryRaw<{ id: string; documentNumber: string }[]>`
      SELECT "id", "documentNumber" FROM "OmManualDraft"
      WHERE upper(translate("documentNumber", ${LOOSE_DASHES}, ${LOOSE_HYPHENS})) = ${key}`;
    if (hits.length > 1) throw new BookMatchAmbiguousError(documentNumber, hits.map((h) => h.documentNumber));
  }

  /**
   * Deletes the book and every register row for its number, in one transaction: all go or none
   * does. Book and rows match ignoring case and the kind of dash, like the gate and Drive. With no
   * book here the rows still go (the book was kept only in Drive, or an earlier attempt removed it),
   * and `rowId` is removed with them. Rows the deleted number had superseded never point at a
   * missing number afterwards (see restoreSupersededBy): they move to the deleted row's successor,
   * else the document's Current row, else the highest of them is made Current again.
   */
  async deleteWithRegisterRows(
    documentNumber: string,
    opts: { rowId?: string } = {}
  ): Promise<{ book: string | null; rowIds: string[]; restored: string[] }> {
    if (!isDatabaseConfigured()) return { book: null, rowIds: [], restored: [] };
    const key = looseNumberKey(documentNumber);
    return prisma.$transaction(async (tx) => {
      let book = await tx.omManualDraft.findUnique({
        where: { documentNumber },
        select: { id: true, documentNumber: true },
      });
      if (!book && key) {
        const hits = await tx.$queryRaw<{ id: string; documentNumber: string }[]>`
          SELECT "id", "documentNumber" FROM "OmManualDraft"
          WHERE upper(translate("documentNumber", ${LOOSE_DASHES}, ${LOOSE_HYPHENS})) = ${key}`;
        if (hits.length > 1) throw new BookMatchAmbiguousError(documentNumber, hits.map((h) => h.documentNumber));
        book = hits[0] ?? null;
      }
      const rows = await looseRegisterRows(tx, documentNumber);
      const rowIds = Array.from(new Set([...rows.map((r) => r.id), ...(opts.rowId ? [opts.rowId] : [])]));
      if (book) await tx.omManualDraft.deleteMany({ where: { id: book.id } });
      let removedRows: string[] = [];
      let deletedRows: DeletedRow[] = [];
      if (rowIds.length) {
        const existing = await tx.documentRegisterEntry.findMany({
          where: { id: { in: rowIds } },
          select: { id: true, documentNumber: true, supersededBy: true },
        });
        removedRows = existing.map((r) => r.id);
        deletedRows = existing.map((r) => ({ documentNumber: r.documentNumber, supersededBy: r.supersededBy }));
        if (removedRows.length) await tx.documentRegisterEntry.deleteMany({ where: { id: { in: removedRows } } });
      }
      const restored = book || removedRows.length ? await restoreSupersededBy(tx, key, deletedRows) : [];
      return { book: book?.documentNumber ?? null, rowIds: removedRows, restored };
    });
  }

  /**
   * ctx.numberEdits (the owner's number edit history) is written only by the number edit route.
   * A save sends the whole ctx from the browser, which may not have the latest list, so the
   * stored list is kept and whatever the save sent for it is ignored.
   */
  private async keepNumberEdits(documentNumber: string, ctxIn: Record<string, unknown>): Promise<Record<string, unknown>> {
    const ctx = { ...ctxIn };
    delete ctx[NUMBER_EDITS_KEY];
    const prev = await prisma.omManualDraft.findUnique({ where: { documentNumber }, select: { ctx: true } });
    const stored = prev?.ctx && typeof prev.ctx === 'object' ? (prev.ctx as Record<string, unknown>)[NUMBER_EDITS_KEY] : undefined;
    if (Array.isArray(stored)) ctx[NUMBER_EDITS_KEY] = stored;
    return ctx;
  }

  /**
   * `baseVersion`: the stored row's updatedAt the save was based on. When the row has changed since
   * (another tab or computer saved), BookStaleError and nothing is written. Checked and written in one
   * transaction with the row locked, so two saves from the same version cannot both land.
   */
  async saveFull(payload: OmDraftPayload, opts: { baseVersion?: string } = {}): Promise<OmDraftRecord> {
    if (!isDatabaseConfigured()) {
      throw new Error('DATABASE_URL is not configured.');
    }
    const ctx = await this.keepNumberEdits(payload.documentNumber, payload.ctx || {});
    const args = {
      where: { documentNumber: payload.documentNumber },
      create: createData(payload, ctx),
      update: {
        ctx: asJson(ctx),
        fields: asJson(payload.fields || {}),
        customSections: asJson(payload.customSections || {}),
        mediaMap: asJson(payload.mediaMap || {}),
        cover: asJson(payload.cover || {}),
        revisionRows: asJson(payload.revisionRows || []),
        status: payload.status || 'draft',
        updatedBy: payload.updatedBy ?? null,
      },
    };
    const base = sameVersion(opts.baseVersion);
    if (!base) return toRecord(await prisma.omManualDraft.upsert(args));
    const row = await prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ updatedAt: Date }[]>`
        SELECT "updatedAt" FROM "OmManualDraft" WHERE "documentNumber" = ${payload.documentNumber} FOR UPDATE`;
      // Based on a stored copy that is gone: the book was deleted since, and a deleted book stays deleted.
      if (!rows[0]) throw new BookDeletedError();
      if (rows[0].updatedAt.toISOString() !== base) throw new BookStaleError();
      return tx.omManualDraft.upsert(args);
    });
    return toRecord(row);
  }

  /**
   * Stores a book only when its number has none: BookExistsError when it already has a row (the
   * unique key), and nothing is written then.
   */
  async createFull(payload: OmDraftPayload): Promise<OmDraftRecord> {
    if (!isDatabaseConfigured()) {
      throw new Error('DATABASE_URL is not configured.');
    }
    const ctx = { ...(payload.ctx || {}) };
    delete ctx[NUMBER_EDITS_KEY];
    try {
      return toRecord(await prisma.omManualDraft.create({ data: createData(payload, ctx) }));
    } catch (err) {
      if (isUniqueViolation(err)) throw new BookExistsError(payload.documentNumber);
      throw err;
    }
  }

  /**
   * Moves a book to a new number in one transaction: refuses with BookExistsError when the
   * target already has a row (or the write hits the unique key). The source row is renumbered in
   * place, so its id, createdAt and createdBy stay; a book with no source row is created. Nothing
   * is written when it refuses.
   */
  async moveFull(from: string, payload: OmDraftPayload): Promise<OmDraftRecord> {
    if (!isDatabaseConfigured()) {
      throw new Error('DATABASE_URL is not configured.');
    }
    const to = payload.documentNumber;
    const data = {
      documentNumber: to,
      templateId: payload.templateId || 'flowtronex-ps-standard',
      ctx: asJson(payload.ctx || {}),
      fields: asJson(payload.fields || {}),
      customSections: asJson(payload.customSections || {}),
      mediaMap: asJson(payload.mediaMap || {}),
      cover: asJson(payload.cover || {}),
      revisionRows: asJson(payload.revisionRows || []),
      status: payload.status || 'draft',
    };
    try {
      return await prisma.$transaction(async (tx) => {
        const taken = await tx.omManualDraft.findUnique({ where: { documentNumber: to }, select: { id: true } });
        if (taken) throw new BookExistsError(to);
        const source = await tx.omManualDraft.findUnique({ where: { documentNumber: from }, select: { id: true } });
        const row = source
          ? await tx.omManualDraft.update({
              where: { id: source.id },
              data: { ...data, updatedBy: payload.updatedBy ?? null },
            })
          : await tx.omManualDraft.create({
              data: {
                ...data,
                createdBy: payload.createdBy ?? null,
                updatedBy: payload.updatedBy ?? payload.createdBy ?? null,
              },
            });
        return toRecord(row);
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw new BookExistsError(to);
      throw err;
    }
  }

  /**
   * The stored spelling of a book number, matching case and dash kind loosely, or null. Used when
   * the exact number has no book, so 'mci-ps-…' or an en-dash spelling still finds MCI-PS-….
   */
  async findStoredNumber(documentNumber: string): Promise<string | null> {
    if (!isDatabaseConfigured()) return null;
    const key = looseNumberKey(documentNumber);
    if (!key) return null;
    const hits = await prisma.$queryRaw<{ documentNumber: string }[]>`
      SELECT "documentNumber" FROM "OmManualDraft"
      WHERE upper(translate("documentNumber", ${LOOSE_DASHES}, ${LOOSE_HYPHENS})) = ${key}
      ORDER BY "updatedAt" DESC
      LIMIT 1`;
    return hits[0]?.documentNumber ?? null;
  }

  async getFull(documentNumber: string): Promise<OmDraftRecord | null> {
    if (!isDatabaseConfigured()) return null;
    const row = await prisma.omManualDraft.findUnique({
      where: { documentNumber },
    });
    return row ? toRecord(row) : null;
  }

  /** How many rows of one kind exist, for "showing N of M" when a list is capped. */
  async countSummaries(kind: SummaryKind): Promise<number> {
    if (!isDatabaseConfigured()) return 0;
    return prisma.omManualDraft.count({ where: summaryWhere(kind) });
  }

  /**
   * Newest first. `kind` keeps books and templates apart in the query itself, so a cap on one
   * never hides rows of the other; `limit: null` means no cap.
   */
  async listSummaries(limit: number | null = 100, kind?: SummaryKind): Promise<
    {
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
    }[]
  > {
    if (!isDatabaseConfigured()) return [];
    const rows = await prisma.omManualDraft.findMany({
      ...(kind ? { where: summaryWhere(kind) } : {}),
      orderBy: { updatedAt: 'desc' },
      ...(limit == null ? {} : { take: limit }),
    });
    return rows.map((row) => {
      const ctx = (row.ctx as Record<string, unknown>) || {};
      const sizeBytes =
        approxBytes(row.ctx) +
        approxBytes(row.fields) +
        approxBytes(row.customSections) +
        approxBytes(row.mediaMap) +
        approxBytes(row.cover) +
        approxBytes(row.revisionRows);
      return {
        id: row.id,
        documentNumber: row.documentNumber,
        client: String(ctx.client || ''),
        description: String(ctx.description || ''),
        projectType: String(ctx.projectType || ''),
        revision: String(ctx.revision || ''),
        ...(keptManualStatus(ctx, row.documentNumber) ? { manualStatus: keptManualStatus(ctx, row.documentNumber) } : {}),
        ...(typeof ctx.masterName === 'string' && ctx.masterName.trim()
          ? { masterName: String(ctx.masterName).trim() }
          : {}),
        ...(typeof ctx.workingOf === 'string' && ctx.workingOf.trim()
          ? { workingOf: String(ctx.workingOf).trim() }
          : {}),
        status: row.status,
        updatedAt: row.updatedAt.toISOString(),
        createdBy: row.createdBy,
        updatedBy: row.updatedBy,
        sizeBytes,
      };
    });
  }
}

let omRepo: PrismaOmManualRepository | null = null;

/** The row a new book is created with. */
function createData(payload: OmDraftPayload, ctx: Record<string, unknown>) {
  return {
    documentNumber: payload.documentNumber,
    templateId: payload.templateId || 'flowtronex-ps-standard',
    ctx: asJson(ctx),
    fields: asJson(payload.fields || {}),
    customSections: asJson(payload.customSections || {}),
    mediaMap: asJson(payload.mediaMap || {}),
    cover: asJson(payload.cover || {}),
    revisionRows: asJson(payload.revisionRows || []),
    status: payload.status || 'draft',
    createdBy: payload.createdBy ?? null,
    updatedBy: payload.updatedBy ?? payload.createdBy ?? null,
  };
}

export function getPrismaOmManualRepository(): PrismaOmManualRepository {
  if (!omRepo) omRepo = new PrismaOmManualRepository();
  return omRepo;
}
