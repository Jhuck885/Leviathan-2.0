

import type { DocumentRegisterEntry, DocumentCategory, DocumentStatus, ProjectTypeCode, RevisionType } from '@/domain/types';
import type { DocumentRegisterRepository } from '../document-register-repository';
import { prisma } from '@/lib/prisma';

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

const DASHES = '\u2010\u2011\u2012\u2013\u2014\u2015\u2212';
const HYPHENS = '-------';

/** Upper case with every dash kind as '-'; matches the SQL translate/upper above. */
export function looseNumberKey(documentNumber: string): string {
  return documentNumber.trim().replace(/[\u2010-\u2015\u2212]/g, '-').toUpperCase();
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
      WHERE upper(translate("documentNumber", ${DASHES}, ${HYPHENS})) = ${key}
      ORDER BY ("status" = 'Current') DESC, "updatedAt" DESC
      LIMIT 1`;
    if (!hits.length) return null;
    const loose = await prisma.documentRegisterEntry.findUnique({ where: { id: hits[0].id } });
    return loose ? mapRow(loose) : null;
  }

  async add(
    entry: Omit<DocumentRegisterEntry, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<DocumentRegisterEntry> {
    const existingCurrent = await prisma.documentRegisterEntry.findFirst({
      where: { documentNumber: entry.documentNumber, status: 'Current' },
    });
    if (existingCurrent) {
      throw new Error(`${entry.documentNumber} is already in the register as Current.`);
    }

    
    await prisma.documentRegisterEntry.updateMany({
      where: { baseKey: entry.baseKey, status: 'Current' },
      data: {
        status: 'Superseded',
        supersededBy: entry.documentNumber,
      },
    });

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
  }): Promise<DocumentRegisterEntry> {
    const fromNumber = input.fromNumber.trim();
    const toNumber = input.documentNumber.trim();
    if (!fromNumber || !toNumber) throw new Error('Both document numbers are required.');
    if (fromNumber === toNumber) throw new Error('The next revision needs a different document number.');

    const created = await prisma.$transaction(async (tx) => {
      const toRow = await tx.documentRegisterEntry.findUnique({
        where: { documentNumber: toNumber },
      });
      if (toRow) {
        throw new Error(`${toNumber} is already in the register.`);
      }

      const fromRow = await tx.documentRegisterEntry.findUnique({
        where: { documentNumber: fromNumber },
      });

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

      if (fromRow && fromRow.status === 'Current' && fromRow.baseKey !== input.baseKey) {
        await tx.documentRegisterEntry.update({
          where: { documentNumber: fromNumber },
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

  async clearAll(): Promise<void> {
    await prisma.documentRegisterEntry.deleteMany({});
  }
}

let singleton: PrismaDocumentRegisterRepository | null = null;

export function getPrismaDocumentRegisterRepository(): PrismaDocumentRegisterRepository {
  if (!singleton) singleton = new PrismaDocumentRegisterRepository();
  return singleton;
}
