import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { isDatabaseConfigured } from '@/lib/prisma';
import { getPrismaOmManualRepository } from '@/repositories/implementations/prisma-om-manual-repository';
import { loadDraftFromDrive } from '@/lib/drive-drafts';

export const runtime = 'nodejs';

type Params = { params: Promise<{ documentNumber: string }> };

function asDraft(raw: Record<string, unknown> | null) {
  if (!raw) return null;
  return {
    fields: raw.fields || {},
    customSections: raw.customSections || {},
    mediaMap: raw.mediaMap || {},
    cover: raw.cover || {},
    revisionRows: raw.revisionRows || [],
    ctx: raw.ctx || {},
    sectionOverrides: raw.sectionOverrides || (raw.ctx as { sectionOverrides?: unknown } | undefined)?.sectionOverrides,
    savedAt: raw.savedAt || raw.updatedAt,
    updatedAt: raw.updatedAt || raw.savedAt,
    documentNumber: raw.documentNumber,
  };
}

/** GET /api/drafts/[documentNumber] */
export async function GET(_req: NextRequest, { params }: Params) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { documentNumber: raw } = await params;
  const documentNumber = decodeURIComponent(raw || '').trim();
  if (!documentNumber) {
    return NextResponse.json({ error: 'documentNumber required' }, { status: 400 });
  }

  try {
    const fromDrive = await loadDraftFromDrive(documentNumber);
    const driveDraft = asDraft(fromDrive);
    if (driveDraft && (Object.keys(driveDraft.fields as object).length || driveDraft.customSections)) {
      return NextResponse.json({ draft: driveDraft, database: false, source: 'drive' });
    }
  } catch (err) {
    console.error('GET drive draft', err);
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ draft: null, database: false, source: 'none' });
  }

  try {
    const repo = getPrismaOmManualRepository();
    const draft = await repo.getFull(documentNumber);
    if (!draft) {
      return NextResponse.json({ draft: null, database: true, source: 'neon' }, { status: 404 });
    }
    return NextResponse.json({ draft, database: true, source: 'neon' });
  } catch (err) {
    console.error('GET /api/drafts/[id]', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load draft' },
      { status: 500 }
    );
  }
}

/** DELETE /api/drafts/[documentNumber] */
export async function DELETE(_req: NextRequest, { params }: Params) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { documentNumber: raw } = await params;
  const documentNumber = decodeURIComponent(raw || '').trim();
  if (!documentNumber) {
    return NextResponse.json({ error: 'documentNumber required' }, { status: 400 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 503 });
  }

  try {
    const repo = getPrismaOmManualRepository();
    await repo.delete(documentNumber);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('DELETE /api/drafts/[id]', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to delete draft' },
      { status: 500 }
    );
  }
}
