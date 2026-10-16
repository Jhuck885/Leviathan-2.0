import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { get } from '@vercel/blob';
import { authOptions } from '@/lib/auth';
import { PDF_BLOB_NOT_CONFIGURED, isValidPdfBlobPathname, pdfBlobConfigured } from '@/lib/pdf-blob-config';

export const runtime = 'nodejs';

/** Streams a private section PDF to a signed-in user. */
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!pdfBlobConfigured()) {
    return NextResponse.json({ error: PDF_BLOB_NOT_CONFIGURED }, { status: 503 });
  }
  const pathname = req.nextUrl.searchParams.get('pathname');
  if (!isValidPdfBlobPathname(pathname)) {
    return NextResponse.json({ error: 'Invalid PDF pathname' }, { status: 400 });
  }

  try {
    const result = await get(pathname, { access: 'private' });
    if (!result || result.statusCode !== 200 || !result.stream) {
      return NextResponse.json({ error: 'PDF not found' }, { status: 404 });
    }
    return new NextResponse(result.stream, {
      headers: {
        'Content-Type': 'application/pdf',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (err) {
    console.error('GET /api/pdf-blobs/file', err);
    return NextResponse.json({ error: 'Failed to read PDF' }, { status: 502 });
  }
}
