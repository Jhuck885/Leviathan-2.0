import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { isDatabaseConfigured, prisma } from '@/lib/prisma';
import { highestPcnSerial } from '@/domain/document-number';

export const runtime = 'nodejs';

/** GET /api/pcn-next — one past the highest PCN-### already saved. */
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ last: 0, next: 1, number: 'PCN-1', database: false });
  }

  try {
    const [registered, drafts] = await Promise.all([
      prisma.documentRegisterEntry.findMany({
        select: { documentNumber: true, projectNumber: true, docType: true },
      }),
      prisma.omManualDraft.findMany({
        select: { documentNumber: true },
      }),
    ]);
    const values: string[] = [];
    registered.forEach((row) => {
      if (String(row.docType || '').toUpperCase() === 'PCN' || /PCN-\d+/i.test(row.documentNumber)) {
        values.push(row.documentNumber, row.projectNumber);
      }
    });
    drafts.forEach((row) => values.push(row.documentNumber));
    const last = highestPcnSerial(values);
    const next = last + 1;
    return NextResponse.json({ last, next, number: `PCN-${next}`, database: true });
  } catch (err) {
    console.error('GET /api/pcn-next', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Could not read the last PCN.' },
      { status: 500 }
    );
  }
}
