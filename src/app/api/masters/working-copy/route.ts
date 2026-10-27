import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { makeWorkingCopy } from '@/lib/om-master-ops';
import { MasterLinkError } from '@/lib/om-master-link';
import { isOwner } from '@/lib/owner';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  // 403 before any lookup for non-owners.
  if (!isOwner(session.user.email)) {
    return NextResponse.json(
      { error: 'Only the owner can make a Working copy.', code: 'OWNER_ONLY' },
      { status: 403 }
    );
  }
  try {
    const body = await req.json();
    const result = await makeWorkingCopy({
      email: session.user.email,
      masterNumber: String(body.masterNumber || ''),
    });
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof MasterLinkError) {
      return NextResponse.json({ error: err.message, code: err.code, ...err.extra }, { status: err.status });
    }
    console.error('POST /api/masters/working-copy', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to make Working copy' },
      { status: 500 }
    );
  }
}
