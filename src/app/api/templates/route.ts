import { NextRequest, NextResponse } from 'next/server';
import { errorResponse, readJsonBody } from '@/lib/api-errors';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { listTemplateRecords, saveTemplateRecord, TemplateOwnerError } from '@/lib/draft-cabinet';

export const runtime = 'nodejs';


export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const templates = await listTemplateRecords();
    return NextResponse.json({ templates });
  } catch (err) {
    return errorResponse('GET /api/templates', err, 'Failed to load templates');
  }
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    return errorResponse('POST /api/templates', err, 'Failed to save template');
  }
  try {
    const saved = await saveTemplateRecord(session.user.email, body);
    return NextResponse.json(saved);
  } catch (err) {
    if (err instanceof TemplateOwnerError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('POST /api/templates', err);
    return NextResponse.json(
      { error: 'Failed to save template' },
      { status: 500 }
    );
  }
}
