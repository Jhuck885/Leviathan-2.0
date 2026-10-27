import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { readMasterWorkingNumber, readWorkingLinkState } from '@/lib/om-master-ops';
import { isOwner } from '@/lib/owner';
import { isPlaceholderDocNumber } from '@/lib/om-unnumbered';
import { prisma, isDatabaseConfigured } from '@/lib/prisma';

export const runtime = 'nodejs';

/** Owner-only link state for the Publish / Make Working copy controls. */
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!isOwner(session.user.email)) {
    return NextResponse.json({ error: 'Only the owner can read link state.', code: 'OWNER_ONLY' }, { status: 403 });
  }
  const url = new URL(req.url);
  const workingNumber = String(url.searchParams.get('workingNumber') || '').trim();
  const masterNumber = String(url.searchParams.get('masterNumber') || '').trim();
  try {
    if (workingNumber && isPlaceholderDocNumber(workingNumber)) {
      const info = await readWorkingLinkState(workingNumber);
      return NextResponse.json({
        workingNumber,
        state: info.state,
        masterNumber: info.master?.documentNumber ?? null,
        masterHasDirectEdits: info.masterHasDirectEdits,
        masterName: info.master ? String((info.master.ctx as Record<string, unknown> | undefined)?.masterName || '') : '',
        masterUpdatedAt: info.master ? String(info.master.updatedAt || '') : '',
        publishedAt:
          info.master && info.master.ctx && typeof info.master.ctx === 'object'
            ? String((info.master.ctx as Record<string, unknown>).publishedAt || '')
            : '',
      });
    }
    if (masterNumber && isPlaceholderDocNumber(masterNumber)) {
      const working = await readMasterWorkingNumber(masterNumber);
      // Reuse Working-side reader when a Working exists so overwrite / name match.
      if (working) {
        const info = await readWorkingLinkState(working);
        const c =
          info.master && info.master.ctx && typeof info.master.ctx === 'object'
            ? (info.master.ctx as Record<string, unknown>)
            : {};
        return NextResponse.json({
          masterNumber,
          workingNumber: working,
          state: { kind: 'linked' },
          masterHasDirectEdits: info.masterHasDirectEdits,
          masterName: String(c.masterName || ''),
          masterUpdatedAt: info.master ? String(info.master.updatedAt || '') : '',
          publishedAt: String(c.publishedAt || ''),
        });
      }
      let masterName = '';
      let masterUpdatedAt = '';
      let publishedAt = '';
      if (isDatabaseConfigured()) {
        const master = await prisma.omManualDraft.findUnique({ where: { documentNumber: masterNumber } });
        if (master && master.ctx && typeof master.ctx === 'object') {
          const c = master.ctx as Record<string, unknown>;
          masterName = String(c.masterName || '');
          publishedAt = String(c.publishedAt || '');
          masterUpdatedAt = master.updatedAt.toISOString();
        }
      }
      return NextResponse.json({
        masterNumber,
        workingNumber: null,
        state: { kind: 'unlinked' },
        masterHasDirectEdits: false,
        masterName,
        masterUpdatedAt,
        publishedAt,
      });
    }
    return NextResponse.json({ error: 'workingNumber or masterNumber required' }, { status: 400 });
  } catch (err) {
    console.error('GET /api/masters/link', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to read link' },
      { status: 500 }
    );
  }
}
