import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { publishToMaster } from '@/lib/om-master-ops';
import { MasterLinkError } from '@/lib/om-master-link';
import { isOwner } from '@/lib/owner';
import { errorResponse, readJsonBody } from '@/lib/api-errors';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  // Owner gate before any lookup.
  if (!isOwner(session.user.email)) {
    return NextResponse.json({ error: 'Only the owner can publish to Master.', code: 'OWNER_ONLY' }, { status: 403 });
  }
  try {
    const body = await readJsonBody(req);
    const result = await publishToMaster({
      email: session.user.email,
      workingNumber: String(body.workingNumber || ''),
      expectUpdatedAt: String(body.expectUpdatedAt || ''),
      name: body.name != null ? String(body.name) : undefined,
      division: body.division != null ? String(body.division) : undefined,
    });
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof MasterLinkError) {
      return NextResponse.json({ error: err.message, code: err.code, ...err.extra }, { status: err.status });
    }
    return errorResponse('POST /api/masters/publish', err, 'Failed to publish');
  }
}
