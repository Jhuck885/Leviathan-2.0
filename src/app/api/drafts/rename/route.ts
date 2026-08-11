import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { isDatabaseConfigured, prisma } from '@/lib/prisma';

export const runtime = 'nodejs';

/**
 * POST /api/drafts/rename
 * Body: { from: string, to: string, ctx?: Partial<OmBuilderContext> }
 *
 * Moves OmManualDraft to the new document number (same fields/media/cover).
 * If a register row exists for `from`, updates its documentNumber (+ optional meta).
 * Does not delete progress.
 */
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: 'DATABASE_URL not configured — rename requires Neon.' },
      { status: 503 }
    );
  }

  try {
    const body = await req.json();
    const from = String(body.from || '').trim();
    const to = String(body.to || '').trim();
    const ctxPatch =
      body.ctx && typeof body.ctx === 'object'
        ? (body.ctx as Record<string, unknown>)
        : {};

    if (!from || !to) {
      return NextResponse.json(
        { error: 'Both "from" and "to" document numbers are required.' },
        { status: 400 }
      );
    }
    if (from === to && Object.keys(ctxPatch).length === 0) {
      return NextResponse.json(
        { error: 'New document number is the same as the current one.' },
        { status: 400 }
      );
    }

    const existingFrom = await prisma.omManualDraft.findUnique({
      where: { documentNumber: from },
    });
    if (!existingFrom) {
      return NextResponse.json(
        { error: `No draft found for ${from}. Save the draft once, then rename.` },
        { status: 404 }
      );
    }

    if (from !== to) {
      const clash = await prisma.omManualDraft.findUnique({
        where: { documentNumber: to },
      });
      if (clash) {
        return NextResponse.json(
          {
            error: `A draft already exists for ${to}. Delete or open that draft first.`,
          },
          { status: 409 }
        );
      }

      const regClash = await prisma.documentRegisterEntry.findUnique({
        where: { documentNumber: to },
      });
      if (regClash) {
        return NextResponse.json(
          {
            error: `${to} is already in the document register. Use a different number or remove that register entry.`,
          },
          { status: 409 }
        );
      }
    }

    const prevCtx = (existingFrom.ctx as Record<string, unknown>) || {};
    const nextCtx: Record<string, unknown> = {
      ...prevCtx,
      ...ctxPatch,
      documentNumber: to,
      num: to,
    };

    // Keep projectType / projectNumber / client / description in sync when provided
    if (ctxPatch.projectType != null) nextCtx.projectType = String(ctxPatch.projectType);
    if (ctxPatch.projectNumber != null) nextCtx.projectNumber = String(ctxPatch.projectNumber);
    if (ctxPatch.client != null) nextCtx.client = String(ctxPatch.client);
    if (ctxPatch.description != null) nextCtx.description = String(ctxPatch.description);
    if (ctxPatch.revision != null) nextCtx.revision = String(ctxPatch.revision);
    if (ctxPatch.revisionLabel != null) nextCtx.revisionLabel = String(ctxPatch.revisionLabel);
    if (ctxPatch.docType != null) nextCtx.docType = String(ctxPatch.docType);
    if (ctxPatch.docTypeName != null) nextCtx.docTypeName = String(ctxPatch.docTypeName);

    await prisma.$transaction(async (tx) => {
      if (from === to) {
        await tx.omManualDraft.update({
          where: { documentNumber: from },
          data: {
            ctx: nextCtx as object,
            updatedBy: session.user!.email,
          },
        });
      } else {
        // Prisma unique: create new row then delete old (safer than update unique key on some drivers)
        await tx.omManualDraft.create({
          data: {
            documentNumber: to,
            templateId: existingFrom.templateId,
            ctx: nextCtx as object,
            fields: existingFrom.fields as object,
            customSections: existingFrom.customSections as object,
            mediaMap: existingFrom.mediaMap as object,
            cover: existingFrom.cover as object,
            revisionRows: existingFrom.revisionRows as object,
            status: existingFrom.status,
            createdBy: existingFrom.createdBy,
            updatedBy: session.user!.email,
          },
        });
        await tx.omManualDraft.delete({ where: { documentNumber: from } });
      }

      const reg = await tx.documentRegisterEntry.findUnique({
        where: { documentNumber: from },
      });
      if (reg && from !== to) {
        const baseParts = to.split(/[–—-]/).filter(Boolean);
        // baseKey ≈ everything except last segment (revision)
        const baseKey =
          baseParts.length > 1 ? baseParts.slice(0, -1).join('–') : to;

        await tx.documentRegisterEntry.update({
          where: { id: reg.id },
          data: {
            documentNumber: to,
            baseKey,
            projectType:
              String(nextCtx.projectType || reg.projectType || '').toUpperCase() ||
              reg.projectType,
            projectNumber: String(
              nextCtx.projectNumber != null ? nextCtx.projectNumber : reg.projectNumber
            ),
            client: String(nextCtx.client != null ? nextCtx.client : reg.client),
            description: String(
              nextCtx.description != null ? nextCtx.description : reg.description
            ),
            revision: String(
              nextCtx.revision != null ? nextCtx.revision : reg.revision
            ),
            revisionLabel: String(
              nextCtx.revisionLabel != null ? nextCtx.revisionLabel : reg.revisionLabel
            ),
          },
        });
      } else if (reg && from === to) {
        await tx.documentRegisterEntry.update({
          where: { id: reg.id },
          data: {
            projectType:
              String(nextCtx.projectType || reg.projectType || '').toUpperCase() ||
              reg.projectType,
            projectNumber: String(
              nextCtx.projectNumber != null ? nextCtx.projectNumber : reg.projectNumber
            ),
            client: String(nextCtx.client != null ? nextCtx.client : reg.client),
            description: String(
              nextCtx.description != null ? nextCtx.description : reg.description
            ),
          },
        });
      }
    });

    return NextResponse.json({
      ok: true,
      from,
      to,
      ctx: nextCtx,
      database: true,
    });
  } catch (err) {
    console.error('POST /api/drafts/rename', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Rename failed' },
      { status: 500 }
    );
  }
}
