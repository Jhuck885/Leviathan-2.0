import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { isDatabaseConfigured } from '@/lib/prisma';
import { checkRegisterClear } from '@/lib/register-admin';
import { isPlaceholderDocNumber } from '@/lib/om-unnumbered';
import { getPrismaDocumentRegisterRepository } from '@/repositories/implementations/prisma-document-register-repository';

export const runtime = 'nodejs';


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

    const repo = getPrismaDocumentRegisterRepository();
    const entry = await repo.add({
      documentNumber,
      baseKey: String(body.baseKey || ''),
      projectType: body.projectType,
      projectTypeName: String(body.projectTypeName || ''),
      projectNumber: String(body.projectNumber || ''),
      client: String(body.client || ''),
      description: String(body.description || ''),
      category: body.category,
      docType: String(body.docType || ''),
      docTypeName: String(body.docTypeName || ''),
      revision: String(body.revision || ''),
      revisionType: body.revisionType,
      revisionLabel: String(body.revisionLabel || ''),
      status: 'Current',
      supersededBy: null,
      createdBy: session.user.email,
    });

    return NextResponse.json({ entry, database: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to add';
    const status = msg.includes('already in the register') ? 409 : 500;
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
