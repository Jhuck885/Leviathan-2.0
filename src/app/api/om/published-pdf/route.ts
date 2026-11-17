import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { BlobNotFoundError, get, head } from '@vercel/blob';
import { authOptions } from '@/lib/auth';
import {
  PDF_BLOB_NOT_CONFIGURED,
  isValidPublishPdfPathname,
  pdfBlobConfigured,
} from '@/lib/pdf-blob-config';
import { publishedPdfContentDisposition } from '@/lib/om-published-download';

export const runtime = 'nodejs';
/** Streams up to the 80 MB output cap; the bytes never sit in this function's memory. */
export const maxDuration = 300;

type Gate = { ok: true; pathname: string; name: string } | { ok: false; res: NextResponse };

async function gate(req: NextRequest): Promise<Gate> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return { ok: false, res: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  }
  if (!pdfBlobConfigured()) {
    return { ok: false, res: NextResponse.json({ error: PDF_BLOB_NOT_CONFIGURED }, { status: 503 }) };
  }
  const pathname = req.nextUrl.searchParams.get('pathname');
  if (!pathname || !isValidPublishPdfPathname(pathname) || pathname.includes('..') || pathname.includes('//')) {
    return { ok: false, res: NextResponse.json({ error: 'Invalid PDF pathname' }, { status: 400 }) };
  }
  const name = req.nextUrl.searchParams.get('name') || 'book.pdf';
  return { ok: true, pathname, name };
}

/** Existence check before the browser starts the download, so a failure still stops loud. */
export async function HEAD(req: NextRequest) {
  const g = await gate(req);
  if (!g.ok) return new NextResponse(null, { status: g.res.status });
  try {
    const meta = await head(g.pathname);
    return new NextResponse(null, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Length': String(meta.size),
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (err) {
    if (err instanceof BlobNotFoundError) return new NextResponse(null, { status: 404 });
    console.error('HEAD /api/om/published-pdf', err instanceof Error ? err.name : 'error');
    return new NextResponse(null, { status: 502 });
  }
}

/**
 * The finished published PDF, streamed from the private store to the browser's download
 * manager under the book's own file name. The page never holds the bytes.
 */
export async function GET(req: NextRequest) {
  const g = await gate(req);
  if (!g.ok) return g.res;
  try {
    const got = await get(g.pathname, { access: 'private', useCache: false });
    if (!got || got.statusCode !== 200 || !got.stream) {
      return NextResponse.json({ error: 'PDF not found' }, { status: 404 });
    }
    return new Response(got.stream, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Length': String(got.blob.size),
        'Content-Disposition': publishedPdfContentDisposition(g.name),
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (err) {
    if (err instanceof BlobNotFoundError) {
      return NextResponse.json({ error: 'PDF not found' }, { status: 404 });
    }
    console.error('GET /api/om/published-pdf', err instanceof Error ? err.name : 'error');
    return NextResponse.json({ error: 'Failed to read PDF' }, { status: 502 });
  }
}
