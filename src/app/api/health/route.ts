import { NextResponse } from 'next/server';
import { isDatabaseConfigured } from '@/lib/prisma';
import { authConfigured } from '@/lib/auth-users';

export const runtime = 'nodejs';


export async function GET() {
  const db = isDatabaseConfigured();
  return NextResponse.json({
    ok: true,
    app: 'leviathan-next',
    databaseConfigured: db,
    authReady: authConfigured(),
    time: new Date().toISOString(),
  });
}
