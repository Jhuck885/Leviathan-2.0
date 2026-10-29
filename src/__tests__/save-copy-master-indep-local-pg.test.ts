/**
 * LOCAL PG only: Master from Save copy as Master survives real deleteBook of
 * the source draft, its register row, and an older revision. No prod writes.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { saveCopyAsMaster } from '@/lib/om-master-ops';
import { deleteBook } from '@/lib/draft-cabinet';
import { collectReferencedPathnames } from '@/lib/pdf-blob-sweep';

const OWNER = 'jhuckabee@motorcontrols.com';
const SRC = 'MCI-FB-9999997-INDEP-DEL-OMM-REV0.1';
const OLD = 'MCI-FB-9999997-INDEP-DEL-OMM-REV0';
const PDF = 'om-pdfs/9999997/indep-section.pdf';
const MASTER_NAME = 'Indep Del Master';

const run = process.env.DATABASE_URL?.includes('127.0.0.1') || process.env.DATABASE_URL?.includes('localhost');

describe.skipIf(!run)('saveCopyAsMaster independence on local PG', () => {
  const prisma = new PrismaClient();
  let masterNumber = '';

  beforeAll(async () => {
    for (const n of [SRC, OLD]) {
      await prisma.omManualDraft.deleteMany({ where: { documentNumber: n } });
      await prisma.documentRegisterEntry.deleteMany({ where: { documentNumber: n } });
    }
    await prisma.$executeRaw`
      DELETE FROM "OmManualDraft" WHERE ctx->>'masterName' = ${MASTER_NAME}`;

    const mediaMap = {
      photo1: {
        dataUrl:
          'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      },
      sectionPdf: { pathname: PDF, url: 'https://blob.example/' + PDF },
    };
    const ctx = {
      documentNumber: SRC,
      manualStatus: 'Current',
      projectType: 'FB',
      client: 'Indep Del',
      description: 'Independence delete test',
      projectNumber: '9999997',
    };
    await prisma.omManualDraft.create({
      data: {
        documentNumber: SRC,
        templateId: 'floboy-cortex',
        ctx,
        fields: { body: 'indep-body', img: 'see-media' },
        customSections: {},
        mediaMap,
        cover: { projectTitle: 'Indep Del O&M' },
        revisionRows: [{ rev: '0.1', note: 'current' }],
        status: 'draft',
        createdBy: OWNER,
        updatedBy: OWNER,
      },
    });
    await prisma.omManualDraft.create({
      data: {
        documentNumber: OLD,
        templateId: 'floboy-cortex',
        ctx: { ...ctx, documentNumber: OLD, manualStatus: 'Superseded' },
        fields: { old: true },
        customSections: {},
        mediaMap: {},
        cover: {},
        revisionRows: [{ rev: '0', note: 'old' }],
        status: 'draft',
        createdBy: OWNER,
        updatedBy: OWNER,
      },
    });
    await prisma.documentRegisterEntry.create({
      data: {
        documentNumber: SRC,
        baseKey: 'MCI-FB-9999997-INDEP-DEL-OMM',
        projectType: 'FB',
        projectTypeName: 'FloBoy',
        projectNumber: '9999997',
        client: 'Indep Del',
        description: 'Independence delete test',
        category: 'O&M',
        docType: 'OMM',
        docTypeName: 'O&M Manual',
        revision: '0.1',
        revisionType: 'decimal',
        revisionLabel: 'REV0.1',
        status: 'Current',
        createdBy: OWNER,
      },
    });
    await prisma.documentRegisterEntry.create({
      data: {
        documentNumber: OLD,
        baseKey: 'MCI-FB-9999997-INDEP-DEL-OMM',
        projectType: 'FB',
        projectTypeName: 'FloBoy',
        projectNumber: '9999997',
        client: 'Indep Del',
        description: 'Independence delete test',
        category: 'O&M',
        docType: 'OMM',
        docTypeName: 'O&M Manual',
        revision: '0',
        revisionType: 'decimal',
        revisionLabel: 'REV0',
        status: 'Superseded',
        supersededBy: SRC,
        createdBy: OWNER,
      },
    });
  });

  afterAll(async () => {
    // Keep Master for shot evidence; clean only source leftovers if any
    for (const n of [SRC, OLD]) {
      await prisma.omManualDraft.deleteMany({ where: { documentNumber: n } });
      await prisma.documentRegisterEntry.deleteMany({ where: { documentNumber: n } });
    }
    await prisma.$disconnect();
  });

  it('Master survives deleteBook of source, register, and older revision', async () => {
    const result = await saveCopyAsMaster({
      email: OWNER,
      sourceNumber: SRC,
      name: MASTER_NAME,
      division: 'FB',
    });
    masterNumber = result.masterNumber;
    expect(masterNumber.startsWith('UNNUMBERED-')).toBe(true);

    const before = await prisma.omManualDraft.findUniqueOrThrow({
      where: { documentNumber: masterNumber },
    });
    expect((before.ctx as { masterOf?: string }).masterOf).toBeUndefined();
    expect((before.ctx as { workingOf?: string }).workingOf).toBeUndefined();
    const beforeJson = JSON.stringify({
      fields: before.fields,
      mediaMap: before.mediaMap,
      cover: before.cover,
    });

    // Real delete paths (draft-cabinet deleteBook → deleteWithRegisterRows).
    expect(await deleteBook(SRC)).toBe(true);
    expect(await deleteBook(OLD)).toBe(true);

    expect(await prisma.omManualDraft.findUnique({ where: { documentNumber: SRC } })).toBeNull();
    expect(await prisma.omManualDraft.findUnique({ where: { documentNumber: OLD } })).toBeNull();
    expect(
      await prisma.documentRegisterEntry.count({ where: { documentNumber: { in: [SRC, OLD] } } })
    ).toBe(0);

    const after = await prisma.omManualDraft.findUniqueOrThrow({
      where: { documentNumber: masterNumber },
    });
    expect((after.ctx as { manualStatus?: string }).manualStatus).toBe('Master');
    expect((after.ctx as { masterOf?: string }).masterOf).toBeUndefined();
    expect(
      JSON.stringify({ fields: after.fields, mediaMap: after.mediaMap, cover: after.cover })
    ).toBe(beforeJson);

    const media = after.mediaMap as {
      photo1?: { dataUrl?: string };
      sectionPdf?: { pathname?: string };
    };
    expect(media.photo1?.dataUrl?.startsWith('data:image')).toBe(true);
    expect(media.sectionPdf?.pathname).toBe(PDF);

    const drafts = await prisma.omManualDraft.findMany({
      select: {
        ctx: true,
        fields: true,
        customSections: true,
        mediaMap: true,
        cover: true,
        revisionRows: true,
      },
    });
    const refs = collectReferencedPathnames(
      drafts.flatMap((d) => [d.ctx, d.fields, d.customSections, d.mediaMap, d.cover, d.revisionRows])
    );
    // Orphan sweep would not flag the Master's PDF while this row references it
    // (pdf-blob-sweep.ts:62-78 collectReferencedPathnames).
    expect(refs.has(PDF)).toBe(true);
  });
});
