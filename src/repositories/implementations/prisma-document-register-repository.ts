/**
 * Postgres (Neon) DocumentRegisterRepository.
 * Shared across all authenticated writers — replaces per-browser localStorage.
 *
 * // SHAREPOINT ADAPTER POINT — same interface, Graph list ops later.
 */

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

  async getByDocumentNumber(documentNumber: string): Promise<DocumentRegisterEntry | null> {
    const row = await prisma.documentRegisterEntry.findUnique({
      where: { documentNumber },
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
      throw new Error(`${entry.documentNumber} is already in the register as Current.`);
    }

    // Supersede previous Current rows that share baseKey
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

  /**
   * Make `to` the Current revision.
   * The previous number stays on the register as Superseded.
   * Any other Current row with the same base key is superseded too.
   */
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
      // already gone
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
