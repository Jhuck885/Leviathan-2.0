import { NextResponse } from 'next/server';
import { BookMatchAmbiguousError } from '@/repositories/implementations/prisma-om-manual-repository';

/**
 * Loose getFull / findStoredNumber / assertSingleLooseBook refuse when twins match.
 * Every drafts/register route catch should return this 409 instead of 500.
 */
export function bookMatchAmbiguousResponse(err: unknown): NextResponse | null {
  if (!(err instanceof BookMatchAmbiguousError)) return null;
  return NextResponse.json({ error: err.message }, { status: 409 });
}
