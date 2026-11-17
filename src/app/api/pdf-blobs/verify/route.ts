import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { del } from '@vercel/blob';
import { authOptions } from '@/lib/auth';
import { PDF_BLOB_NOT_CONFIGURED, PDF_NOT_A_PDF, isValidPdfBlobPathname, pdfBlobConfigured } from '@/lib/pdf-blob-config';
import { checkStoredPdf, countStoredPdfPages } from '@/lib/pdf-blob-server';
import { assertSweepablePath } from '@/lib/pdf-blob-sweep';
import { takeUserLimit } from '@/lib/user-rate-limit';

export const runtime = 'nodejs';
/** Counting pages reads the stored file (up to the 45 MB attach limit) on the server. */
export const maxDuration = 60;

/**
 * Called by the browser right after a client upload (the token route never sees the bytes).
 * Checks the %PDF header; a stored file that is not a PDF is deleted and reported as 415.
 * A real PDF also gets its page count here, so the browser never reads the file.
 */
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!pdfBlobConfigured()) return NextResponse.json({ error: PDF_BLOB_NOT_CONFIGURED }, { status: 503 });
  // Counting pages reads the whole stored file, so it is limited per user like the upload token.
  const limited = await takeUserLimit('upload', session.user.email);
  if (limited) return NextResponse.json({ error: limited }, { status: 429 });

  let pathname: unknown;
  try {
    pathname = ((await req.json()) as { pathname?: unknown })?.pathname;
  } catch {
    pathname = undefined;
  }
  if (!isValidPdfBlobPathname(pathname)) {
    return NextResponse.json({ error: 'Invalid PDF pathname' }, { status: 400 });
  }

  try {
    const status = await checkStoredPdf(pathname);
    if (status === 'pdf') return NextResponse.json({ ok: true, pageCount: await countStoredPdfPages(pathname) });
    if (status === 'missing') return NextResponse.json({ error: 'PDF not found' }, { status: 404 });
    assertSweepablePath(pathname);
    await del(pathname);
    return NextResponse.json({ error: PDF_NOT_A_PDF }, { status: 415 });
  } catch (err) {
    console.error('POST /api/pdf-blobs/verify', err instanceof Error ? err.name : 'error');
    return NextResponse.json({ error: 'Failed to check PDF' }, { status: 502 });
  }
}
