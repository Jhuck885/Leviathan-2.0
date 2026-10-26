import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { isDatabaseConfigured } from '@/lib/prisma';
import { closeRegisterMatch, looksLikeMciNumber } from '@/lib/register-near-match';
import { getPrismaDocumentRegisterRepository } from '@/repositories/implementations/prisma-document-register-repository';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Read-only: the one register number a typed number is probably meant to be (see closeRegisterMatch),
 * or null. Answers with that single number only, never the register. Same sign-in rule as GET /api/register.
 */
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const number = req.nextUrl.searchParams.get('number') || '';
  if (!looksLikeMciNumber(number) || !isDatabaseConfigured()) {
    return NextResponse.json({ suggestion: null });
  }
  try {
    const rows = await getPrismaDocumentRegisterRepository().list();
    return NextResponse.json({ suggestion: closeRegisterMatch(number, rows) });
  } catch (err) {
    console.error('GET /api/register/near', err);
    return NextResponse.json({ suggestion: null });
  }
}
