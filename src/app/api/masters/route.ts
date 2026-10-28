import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { listMasters, MASTER_PICKER_KEYS } from '@/lib/draft-cabinet';

export const runtime = 'nodejs';

/**
 * GET /api/masters — named Masters for the unified template picker.
 * Returns only masterPublicView-redacted picker fields (published date, never a time or person name).
 * Unnamed Masters are excluded. Never returns Working.
 */
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const { masters, database } = await listMasters(session.user.email);
    // Strip any accidental extra keys so the wire shape stays exact.
    const redacted = masters.map((m) => {
      const row: Record<string, string> = {};
      for (const k of MASTER_PICKER_KEYS) row[k] = String(m[k] ?? '');
      return row;
    });
    return NextResponse.json({ masters: redacted, database });
  } catch (err) {
    console.error('GET /api/masters', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load masters' },
      { status: 500 }
    );
  }
}
