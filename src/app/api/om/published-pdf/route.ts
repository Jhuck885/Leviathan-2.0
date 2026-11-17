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
import { publishedPdfOwnedBy, publishedPdfStillFresh } from '@/lib/om-published-access';
import { takeUserLimit } from '@/lib/user-rate-limit';

export const runtime = 'nodejs';
/**
 * Streams up to the 80 MB output cap; the bytes never sit in this function's memory.
 * Vercel's 4.5 MB function response limit does not apply to streamed responses.
 */
export const maxDuration = 300;

type Gate =
  | { ok: true; pathname: string; name: string; email: string }
  | { ok: false; res: NextResponse };

const notFound = () => NextResponse.json({ error: 'PDF not found' }, { status: 404 });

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
  // Only the person who generated it, as with the 5-minute signed link this replaces.
  if (!publishedPdfOwnedBy(pathname, session.user.email)) return { ok: false, res: notFound() };
  const name = req.nextUrl.searchParams.get('name') || 'book.pdf';
  return { ok: true, pathname, name, email: session.user.email };
}

/** The stored output, or null when it is missing or older than the download window. */
async function freshOutput(pathname: string): Promise<{ size: number } | null> {
  try {
    const meta = await head(pathname);
    return publishedPdfStillFresh(meta.uploadedAt) ? { size: meta.size } : null;
  } catch (err) {
    if (err instanceof BlobNotFoundError) return null;
    throw err;
  }
}

/** Existence check before the browser starts the download, so a failure still stops loud. */
export async function HEAD(req: NextRequest) {
  const g = await gate(req);
  if (!g.ok) return new NextResponse(null, { status: g.res.status });
  try {
    const meta = await freshOutput(g.pathname);
    if (!meta) return new NextResponse(null, { status: 404 });
    return new NextResponse(null, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Length': String(meta.size),
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (err) {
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
  const limited = await takeUserLimit('download', g.email);
  if (limited) return NextResponse.json({ error: limited }, { status: 429 });
  try {
    if (!(await freshOutput(g.pathname))) return notFound();
    const got = await get(g.pathname, { access: 'private', useCache: false });
    if (!got || got.statusCode !== 200 || !got.stream) {
      return NextResponse.json({ error: 'PDF not found' }, { status: 404 });
    }
    return new Response(got.stream, {
      status: 200,
      headers: {
        // No Content-Length: the body is streamed (chunked), so the function response
        // size limit does not apply (see the route note above).
        'Content-Type': 'application/pdf',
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
