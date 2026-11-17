

import type { DocumentRegisterEntry, DocumentCategory, DocumentStatus, ProjectTypeCode, RevisionType } from '@/domain/types';
import { PublicError } from '@/lib/public-error';
import type { DocumentRegisterRepository } from '../document-register-repository';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { LOOSE_DASHES, LOOSE_HYPHENS, looseNumberKey } from '@/lib/loose-number';
import { RegisterRevisionError, REVISION_FROM_AMBIGUOUS_CODE, REVISION_FROM_MISSING_CODE } from '@/lib/draft-number-guard';

export { looseNumberKey };
export { RegisterRevisionError, REVISION_FROM_AMBIGUOUS_CODE, REVISION_FROM_MISSING_CODE };


type Db = Prisma.TransactionClient | typeof prisma;

/** Rows whose number matches ignoring case and the kind of dash. */
export async function looseRegisterRows(db: Db, documentNumber: string): Promise<{ id: string; documentNumber: string; status: string }[]> {
  const key = looseNumberKey(documentNumber);
  if (!key) return [];
  return db.$queryRaw<{ id: string; documentNumber: string; status: string }[]>`
    SELECT "id", "documentNumber", "status" FROM "DocumentRegisterEntry"
    WHERE upper(translate("documentNumber", ${LOOSE_DASHES}, ${LOOSE_HYPHENS})) = ${key}
    ORDER BY ("status" = 'Current') DESC, "updatedAt" DESC`;
}

/**
 * The row a revision supersedes: exact number first, then a loose match. Several loose matches
 * resolve to the single Current one; two or more Current, or several with none Current, is ambiguous.
 */
type FromRow = Awaited<ReturnType<typeof prisma.documentRegisterEntry.findUnique>>;

async function resolveFromRow(
  db: Db,
  fromNumber: string
): Promise<{ kind: 'row'; row: FromRow } | { kind: 'ambiguous'; numbers: string[] }> {
  const exact = await db.documentRegisterEntry.findUnique({ where: { documentNumber: fromNumber } });
  if (exact) return { kind: 'row', row: exact };
  const hits = await looseRegisterRows(db, fromNumber);
  if (!hits.length) return { kind: 'row', row: null };
  const current = hits.filter((h) => h.status === 'Current');
  const pick = current.length === 1 ? current[0] : current.length === 0 && hits.length === 1 ? hits[0] : null;
  if (!pick) return { kind: 'ambiguous', numbers: hits.map((h) => h.documentNumber) };
  const row = await db.documentRegisterEntry.findUnique({ where: { id: pick.id } });
  return { kind: 'row', row };
}

function mapRow(row: {
  id: string;
  documentNumber: string;
  baseKey: string;
  projectType: string;
  projectTypeName: string;
  projectNumber: string;
  client: string;
  description: string;
  category: string;
  docType: string;
  docTypeName: string;
  revision: string;
  revisionType: string;
  revisionLabel: string;
  status: string;
  supersededBy: string | null;
  createdBy: string | null;
  createdAt: Date;
  updatedAt: Date;
}): DocumentRegisterEntry {
  return {
    id: row.id,
    documentNumber: row.documentNumber,
    baseKey: row.baseKey,
    projectType: row.projectType as ProjectTypeCode,
    projectTypeName: row.projectTypeName,
    projectNumber: row.projectNumber,
    client: row.client,
    description: row.description,
    category: row.category as DocumentCategory,
    docType: row.docType,
    docTypeName: row.docTypeName,
    revision: row.revision,
    revisionType: row.revisionType as RevisionType,
    revisionLabel: row.revisionLabel,
    status: row.status as DocumentStatus,
    supersededBy: row.supersededBy,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Refusal when a document (baseKey) already has a Current row; the route answers it with 409. */
export function registerCurrentConflictMessage(currentNumber: string): string {
  return `${currentNumber} is already Current in the register. Open it from its register row, or use Revise to issue a new revision.`;
}

export class PrismaDocumentRegisterRepository implements DocumentRegisterRepository {
  async list(): Promise<DocumentRegisterEntry[]> {
    const rows = await prisma.documentRegisterEntry.findMany({
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(mapRow);
  }

  async getById(id: string): Promise<DocumentRegisterEntry | null> {
    const row = await prisma.documentRegisterEntry.findUnique({ where: { id } });
    return row ? mapRow(row) : null;
  }

  /**
   * Exact match first. Otherwise match ignoring case and the kind of dash, so a book and a register
   * row spelled differently ('mci-ps-…', en dashes) still meet; a Current row wins if several match.
   */
  async getByDocumentNumber(documentNumber: string): Promise<DocumentRegisterEntry | null> {
    const row = await prisma.documentRegisterEntry.findUnique({
      where: { documentNumber },
    });
    if (row) return mapRow(row);
    const key = looseNumberKey(documentNumber);
    if (!key) return null;
    const hits = await prisma.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "DocumentRegisterEntry"
      WHERE upper(translate("documentNumber", ${LOOSE_DASHES}, ${LOOSE_HYPHENS})) = ${key}
      ORDER BY ("status" = 'Current') DESC, "updatedAt" DESC
      LIMIT 1`;
    if (!hits.length) return null;
    const loose = await prisma.documentRegisterEntry.findUnique({ where: { id: hits[0].id } });
    return loose ? mapRow(loose) : null;
  }

  /** The Current row for a document (project + type), newest first if the register has several. */
  async getCurrentByBaseKey(baseKey: string): Promise<DocumentRegisterEntry | null> {
    const row = await prisma.documentRegisterEntry.findFirst({
      where: { baseKey, status: 'Current' },
      orderBy: { updatedAt: 'desc' },
    });
    return row ? mapRow(row) : null;
  }

  async add(
    entry: Omit<DocumentRegisterEntry, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<DocumentRegisterEntry> {
    const existingCurrent = await prisma.documentRegisterEntry.findFirst({
      where: { documentNumber: entry.documentNumber, status: 'Current' },
    });
    if (existingCurrent) {
      throw new PublicError(`${entry.documentNumber} is already in the register as Current.`);
    }
    // The same number spelled with other case or dashes counts too.
    const looseCurrent = (await looseRegisterRows(prisma, entry.documentNumber)).find((r) => r.status === 'Current');
    if (looseCurrent) {
      throw new PublicError(`${looseCurrent.documentNumber} is already in the register as Current.`);
    }

    // A document has one Current row. A new revision goes through Revise (issueNextRevision), which
    // supersedes the old row in the same transaction; add never supersedes on its own.
    const currentForDocument = await prisma.documentRegisterEntry.findFirst({
      where: { baseKey: entry.baseKey, status: 'Current' },
    });
    if (currentForDocument) {
      throw new PublicError(registerCurrentConflictMessage(currentForDocument.documentNumber));
    }

    const created = await prisma.documentRegisterEntry.create({
      data: {
        documentNumber: entry.documentNumber,
        baseKey: entry.baseKey,
        projectType: entry.projectType,
        projectTypeName: entry.projectTypeName,
        projectNumber: entry.projectNumber,
        client: entry.client || '',
        description: entry.description || '',
        category: entry.category,
        docType: entry.docType,
        docTypeName: entry.docTypeName,
        revision: entry.revision,
        revisionType: entry.revisionType,
        revisionLabel: entry.revisionLabel,
        status: entry.status || 'Current',
        supersededBy: entry.supersededBy,
        createdBy: entry.createdBy,
      },
    });

    return mapRow(created);
  }

  
  async issueNextRevision(input: {
    fromNumber: string;
    documentNumber: string;
    baseKey: string;
    projectType: string;
    projectTypeName: string;
    projectNumber: string;
    client: string;
    description: string;
    category: string;
    docType: string;
    docTypeName: string;
    revision: string;
    revisionType: string;
    revisionLabel: string;
    fromRevision: string;
    fromRevisionType: string;
    fromRevisionLabel: string;
    createdBy: string | null;
    /**
     * With no register row for fromNumber under any spelling: 'create' records it as Superseded
     * (unregistered drafts, as before); 'refuse' throws. The revise route refuses when the caller's
     * spelling is not the saved book's own number.
     */
    onMissingFrom?: 'create' | 'refuse';
  }): Promise<DocumentRegisterEntry> {
    const fromNumber = input.fromNumber.trim();
    const toNumber = input.documentNumber.trim();
    if (!fromNumber || !toNumber) throw new PublicError('Both document numbers are required.');
    if (fromNumber === toNumber) throw new PublicError('The next revision needs a different document number.');

    const created = await prisma.$transaction(async (tx) => {
      const toRow = await tx.documentRegisterEntry.findUnique({
        where: { documentNumber: toNumber },
      });
      if (toRow) {
        throw new PublicError(`${toNumber} is already in the register.`);
      }
      const toLoose = await looseRegisterRows(tx, toNumber);
      if (toLoose.length) {
        throw new PublicError(`${toLoose[0].documentNumber} is already in the register.`);
      }

      // Exact first, then ignoring case and dashes, so a differently spelled request still
      // supersedes the real row instead of adding a second one and leaving it Current.
      const resolved = await resolveFromRow(tx, fromNumber);
      if (resolved.kind === 'ambiguous') {
        throw new RegisterRevisionError(
          REVISION_FROM_AMBIGUOUS_CODE,
          `More than one register entry matches ${fromNumber} (${resolved.numbers.join(', ')}). Nothing was changed; correct the register first.`
        );
      }
      const fromRow = resolved.row;
      if (!fromRow && input.onMissingFrom === 'refuse') {
        throw new RegisterRevisionError(
          REVISION_FROM_MISSING_CODE,
          `No register entry matches ${fromNumber}. Nothing was changed; issue the revision from the saved book's own number.`
        );
      }

      const shared = {
        baseKey: input.baseKey,
        projectType: input.projectType,
        projectTypeName: input.projectTypeName,
        projectNumber: input.projectNumber,
        client: input.client || '',
        description: input.description || '',
        category: input.category,
        docType: input.docType,
        docTypeName: input.docTypeName,
        createdBy: input.createdBy,
      };

      if (!fromRow) {
        await tx.documentRegisterEntry.create({
          data: {
            ...shared,
            documentNumber: fromNumber,
            revision: input.fromRevision,
            revisionType: input.fromRevisionType,
            revisionLabel: input.fromRevisionLabel,
            status: 'Superseded',
            supersededBy: toNumber,
          },
        });
      }

      await tx.documentRegisterEntry.updateMany({
        where: { baseKey: input.baseKey, status: 'Current' },
        data: { status: 'Superseded', supersededBy: toNumber },
      });

      if (fromRow && fromRow.status === 'Current') {
        // By id: the row may be spelled differently from fromNumber. Already done above when the
        // base keys match; this covers a row whose base key differs.
        await tx.documentRegisterEntry.updateMany({
          where: { id: fromRow.id, status: 'Current' },
          data: { status: 'Superseded', supersededBy: toNumber },
        });
      }

      return tx.documentRegisterEntry.create({
        data: {
          ...shared,
          documentNumber: toNumber,
          revision: input.revision,
          revisionType: input.revisionType,
          revisionLabel: input.revisionLabel,
          status: 'Current',
          supersededBy: null,
        },
      });
    });

    return mapRow(created);
  }

  async remove(id: string): Promise<void> {
    await prisma.documentRegisterEntry.delete({ where: { id } }).catch(() => {
      
    });
  }

}

let singleton: PrismaDocumentRegisterRepository | null = null;

export function getPrismaDocumentRegisterRepository(): PrismaDocumentRegisterRepository {
  if (!singleton) singleton = new PrismaDocumentRegisterRepository();
  return singleton;
}
