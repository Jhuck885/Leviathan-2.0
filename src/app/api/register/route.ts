import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { isDatabaseConfigured } from '@/lib/prisma';
import { checkRegisterClear } from '@/lib/register-admin';
import { isPlaceholderDocNumber } from '@/lib/om-unnumbered';
import { bareRevision, buildBaseKey, buildDocumentNumber, parseDocumentNumber } from '@/domain/document-number';
import { PROJECT_TYPES } from '@/domain/config/project-types';
import type { ProjectTypeCode } from '@/domain/types';
import {
  getPrismaDocumentRegisterRepository,
  registerCurrentConflictMessage,
} from '@/repositories/implementations/prisma-document-register-repository';

export const runtime = 'nodejs';

interface Spelled {
  baseKey: string;
  projectType: string;
  projectNumber: string;
  docType: string;
  /** null for a PCN, whose number carries no revision. */
  revision: string | null;
}

/**
 * What a number spells: its base key, project, type and (when the number carries one) revision.
 * A PCN number is PCN- and its number with no revision, so it is rebuilt the way the generator builds it.
 * PCN is only ever spelled in that form.
 */
function spelledBy(documentNumber: string, body: Record<string, unknown>): Spelled | null {
  if (String(body.docType || '').toUpperCase() === 'PCN') {
    const projectType = String(body.projectType || '') as ProjectTypeCode;
    if (!PROJECT_TYPES.some((p) => p.code === projectType)) return null;
    const built = buildDocumentNumber({
      projectType,
      projectNumber: String(body.projectNumber || ''),
      client: '',
      description: '',
      category: 'eng',
      docType: 'PCN',
      revision: String(body.revision || ''),
      revisionType: 'review',
    });
    if (!built || built !== documentNumber) return null;
    const projectNumber = documentNumber.replace(/^PCN-/, '');
    const baseKey = buildBaseKey(projectType, projectNumber, 'PCN');
    return baseKey ? { baseKey, projectType, projectNumber, docType: 'PCN', revision: null } : null;
  }
  const parsed = parseDocumentNumber(documentNumber);
  if (!parsed || parsed.docType === 'PCN') return null;
  return parsed;
}


export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({
      entries: [],
      database: false,
      message: 'DATABASE_URL not set — register requires Neon.',
    });
  }

  try {
    const repo = getPrismaDocumentRegisterRepository();
    const entries = await repo.list();
    return NextResponse.json({ entries, database: true });
  } catch (err) {
    console.error('GET /api/register', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to list register' },
      { status: 500 }
    );
  }
}


export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: 'DATABASE_URL not configured' },
      { status: 503 }
    );
  }

  try {
    const body = await req.json();
    const documentNumber = String(body.documentNumber || '').trim();
    if (!documentNumber) {
      return NextResponse.json({ error: 'documentNumber required' }, { status: 400 });
    }
    if (isPlaceholderDocNumber(documentNumber)) {
      return NextResponse.json(
        { error: 'An unnumbered manual cannot be added to the register. Assign a document number first.' },
        { status: 400 }
      );
    }

    // The number is the record: the body's baseKey, project, type and revision must be the ones the number spells.
    const spelled = spelledBy(documentNumber, body);
    const baseKey = String(body.baseKey || '');
    const revision = String(body.revision || '');
    if (!spelled) {
      return NextResponse.json({ error: `${documentNumber} is not a valid document number.` }, { status: 400 });
    }
    if (
      spelled.baseKey !== baseKey ||
      spelled.projectType !== String(body.projectType || '').toUpperCase() ||
      spelled.projectNumber !== String(body.projectNumber || '').trim() ||
      spelled.docType !== String(body.docType || '').trim().toUpperCase() ||
      (spelled.revision !== null && bareRevision(spelled.revision).toUpperCase() !== bareRevision(revision).toUpperCase())
    ) {
      return NextResponse.json(
        { error: `${documentNumber} does not match its project, type or revision. Regenerate the number and try again.` },
        { status: 400 }
      );
    }

    const repo = getPrismaDocumentRegisterRepository();
    const current = await repo.getCurrentByBaseKey(baseKey);
    if (current) {
      return NextResponse.json(
        { error: registerCurrentConflictMessage(current.documentNumber) },
        { status: 409 }
      );
    }
    const entry = await repo.add({
      documentNumber,
      baseKey,
      projectType: body.projectType,
      projectTypeName: String(body.projectTypeName || ''),
      projectNumber: String(body.projectNumber || ''),
      client: String(body.client || ''),
      description: String(body.description || ''),
      category: body.category,
      docType: String(body.docType || ''),
      docTypeName: String(body.docTypeName || ''),
      revision,
      revisionType: body.revisionType,
      revisionLabel: String(body.revisionLabel || ''),
      status: 'Current',
      supersededBy: null,
      createdBy: session.user.email,
    });

    return NextResponse.json({ entry, database: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to add';
    const status = msg.includes('already in the register') || msg.includes('use Revise to issue') ? 409 : 500;
    console.error('POST /api/register', err);
    return NextResponse.json({ error: msg }, { status });
  }
}


export async function DELETE(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const body = await req.json().catch(() => ({}));
  const check = checkRegisterClear(session?.user?.email, body?.confirm);
  if (!check.ok) {
    return NextResponse.json({ error: check.error }, { status: check.status });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 503 });
  }

  try {
    const repo = getPrismaDocumentRegisterRepository();
    await repo.clearAll();
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('DELETE /api/register', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to clear' },
      { status: 500 }
    );
  }
}
