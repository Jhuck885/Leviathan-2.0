import { NextRequest, NextResponse } from 'next/server';
import { createUser, isCompanyEmail, canRegisterOrSignIn } from '@/lib/auth-users';
import { isDatabaseConfigured } from '@/lib/prisma';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      {
        error: 'DATABASE_URL not configured',
        message: 'Connect Neon/Postgres on Vercel before registering accounts.',
      },
      { status: 503 }
    );
  }

  try {
    const body = await req.json();
    const email = String(body.email || '').trim();
    const password = String(body.password || '');
    const name = body.name ? String(body.name).trim() : undefined;

    if (!email || !password) {
      return NextResponse.json({ error: 'Email and password are required.' }, { status: 400 });
    }
    if (!isCompanyEmail(email)) {
      return NextResponse.json(
        { error: 'Only @motorcontrols.com email addresses can register.' },
        { status: 400 }
      );
    }
    const gate = canRegisterOrSignIn(email);
    if (!gate.ok) {
      return NextResponse.json({ error: gate.reason }, { status: 403 });
    }
    if (password.length < 8) {
      return NextResponse.json(
        { error: 'Password must be at least 8 characters.' },
        { status: 400 }
      );
    }

    const user = await createUser({ email, password, name });

    return NextResponse.json({
      ok: true,
      email: user.email,
      name: user.name,
      message: 'Account created. You can sign in now.',
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Registration failed';
    const status = msg.includes('already exists') ? 409 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
