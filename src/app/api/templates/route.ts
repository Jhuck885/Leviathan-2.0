import { NextRequest, NextResponse } from 'next/server';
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
    console.error('GET /api/templates', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load templates' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await req.json();
    const saved = await saveTemplateRecord(session.user.email, body);
    return NextResponse.json(saved);
  } catch (err) {
    if (err instanceof TemplateOwnerError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('POST /api/templates', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to save template' },
      { status: 500 }
    );
  }
}
