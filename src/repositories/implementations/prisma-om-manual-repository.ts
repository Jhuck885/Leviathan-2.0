/**
 * Postgres implementation of OmManualRepository.
 * Used on Vercel (Neon) now and on Windows host later — same interface.
 *
 * // SHAREPOINT ADAPTER POINT – swap this class for Graph list ops later if needed.
 */

import type { Prisma } from '@prisma/client';
import type { OmManualRepository } from '../om-manual-repository';
import { prisma, isDatabaseConfigured } from '@/lib/prisma';
import { normalizeEmail, NEON_DRAFT_OWNER_EMAIL } from '@/lib/neon-draft-policy';

/** Full builder payload stored as JSON columns. */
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

/** Prisma Json columns require InputJsonValue — cast at the boundary. */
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
   * Delete every O&M draft row that is NOT owned by the given email
   * (createdBy and updatedBy both fail the match, or are null).
   * Used to keep free Neon under control until Windows host.
   */
  async purgeDraftsNotOwnedBy(ownerEmail: string = NEON_DRAFT_OWNER_EMAIL): Promise<number> {
    if (!isDatabaseConfigured()) return 0;
    const owner = normalizeEmail(ownerEmail);
    const rows = await prisma.omManualDraft.findMany({
      select: { id: true, createdBy: true, updatedBy: true },
    });
    const toDelete = rows
      .filter((r) => {
        const c = normalizeEmail(r.createdBy);
        const u = normalizeEmail(r.updatedBy);
        // Keep only if created or last-updated by owner
        return c !== owner && u !== owner;
      })
      .map((r) => r.id);
    if (!toDelete.length) return 0;
    const result = await prisma.omManualDraft.deleteMany({
      where: { id: { in: toDelete } },
    });
    return result.count;
  }

  async saveFull(payload: OmDraftPayload): Promise<OmDraftRecord> {
    if (!isDatabaseConfigured()) {
      throw new Error('DATABASE_URL is not configured.');
    }
    const row = await prisma.omManualDraft.upsert({
      where: { documentNumber: payload.documentNumber },
      create: {
        documentNumber: payload.documentNumber,
        templateId: payload.templateId || 'flowtronex-ps-standard',
        ctx: asJson(payload.ctx || {}),
        fields: asJson(payload.fields || {}),
        customSections: asJson(payload.customSections || {}),
        mediaMap: asJson(payload.mediaMap || {}),
        cover: asJson(payload.cover || {}),
        revisionRows: asJson(payload.revisionRows || []),
        status: payload.status || 'draft',
        createdBy: payload.createdBy ?? null,
        updatedBy: payload.updatedBy ?? payload.createdBy ?? null,
      },
      update: {
        ctx: asJson(payload.ctx || {}),
        fields: asJson(payload.fields || {}),
        customSections: asJson(payload.customSections || {}),
        mediaMap: asJson(payload.mediaMap || {}),
        cover: asJson(payload.cover || {}),
        revisionRows: asJson(payload.revisionRows || []),
        status: payload.status || 'draft',
        updatedBy: payload.updatedBy ?? null,
      },
    });
    return toRecord(row);
  }

  async getFull(documentNumber: string): Promise<OmDraftRecord | null> {
    if (!isDatabaseConfigured()) return null;
    const row = await prisma.omManualDraft.findUnique({
      where: { documentNumber },
    });
    return row ? toRecord(row) : null;
  }

  async listSummaries(limit = 100): Promise<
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
    }[]
  > {
    if (!isDatabaseConfigured()) return [];
    const rows = await prisma.omManualDraft.findMany({
      orderBy: { updatedAt: 'desc' },
      take: limit,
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

export function getPrismaOmManualRepository(): PrismaOmManualRepository {
  if (!omRepo) omRepo = new PrismaOmManualRepository();
  return omRepo;
}
