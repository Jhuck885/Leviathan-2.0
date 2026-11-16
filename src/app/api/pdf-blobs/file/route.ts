import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { BlobNotFoundError, del, head, issueSignedToken, presignUrl } from '@vercel/blob';
import { authOptions } from '@/lib/auth';
import { PDF_ATTACH_REMOVE_FORBIDDEN_MESSAGE, isOwner } from '@/lib/owner';
import {
  PDF_BLOB_DELETE_MAX_AGE_MS,
  PDF_BLOB_NOT_CONFIGURED,
  PDF_BLOB_URL_TTL_MS,
  PDF_IN_USE_MESSAGE,
  PDF_NOT_A_PDF,
  isValidPdfBlobPathname,
  pdfBlobConfigured,
} from '@/lib/pdf-blob-config';
import { checkStoredPdf } from '@/lib/pdf-blob-server';
import { isPdfReferenced } from '@/lib/pdf-blob-references';

export const runtime = 'nodejs';

type Gate = { ok: true; pathname: string } | { ok: false; res: NextResponse };

async function gate(req: NextRequest): Promise<Gate> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return { ok: false, res: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  }
  if (!pdfBlobConfigured()) {
    return { ok: false, res: NextResponse.json({ error: PDF_BLOB_NOT_CONFIGURED }, { status: 503 }) };
  }
  const pathname = req.nextUrl.searchParams.get('pathname');
  if (!isValidPdfBlobPathname(pathname)) {
    return { ok: false, res: NextResponse.json({ error: 'Invalid PDF pathname' }, { status: 400 }) };
  }
  return { ok: true, pathname };
}

/**
 * Returns a short-lived signed URL (GET only, this pathname only) for a private
 * section PDF. The browser downloads the bytes from Blob directly, so large PDFs
 * are not limited by the function response size.
 */
export async function GET(req: NextRequest) {
  const g = await gate(req);
  if (!g.ok) return g.res;

  try {
    // Only the first bytes are read here, to confirm the file is a PDF.
    const status = await checkStoredPdf(g.pathname);
    if (status === 'missing') {
      return NextResponse.json({ error: 'PDF not found' }, { status: 404 });
    }
    if (status === 'not-pdf') {
      return NextResponse.json({ error: PDF_NOT_A_PDF }, { status: 415 });
    }

    const validUntil = Date.now() + PDF_BLOB_URL_TTL_MS;
    const token = await issueSignedToken({ pathname: g.pathname, operations: ['get'], validUntil });
    const { presignedUrl } = await presignUrl(token, {
      operation: 'get',
      pathname: g.pathname,
      access: 'private',
      validUntil,
    });
    return NextResponse.json(
      { url: presignedUrl, expiresAt: validUntil },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (err) {
    console.error('GET /api/pdf-blobs/file', err);
    return NextResponse.json({ error: 'Failed to read PDF' }, { status: 502 });
  }
}

/** Best-effort delete of a section PDF that no saved book references yet. Owner-only. */
export async function DELETE(req: NextRequest) {
  // Owner gate runs before blob config / pathname so a non-owner always gets 403
  // (including when Blob is not configured for this session).
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!isOwner(session.user.email)) {
    return NextResponse.json({ error: PDF_ATTACH_REMOVE_FORBIDDEN_MESSAGE }, { status: 403 });
  }
  if (!pdfBlobConfigured()) {
    return NextResponse.json({ error: PDF_BLOB_NOT_CONFIGURED }, { status: 503 });
  }
  const pathname = req.nextUrl.searchParams.get('pathname');
  if (!isValidPdfBlobPathname(pathname)) {
    return NextResponse.json({ error: 'Invalid PDF pathname' }, { status: 400 });
  }
  try {
    let uploadedAt: Date;
    try {
      uploadedAt = (await head(pathname)).uploadedAt;
    } catch (err) {
      if (err instanceof BlobNotFoundError) {
        return NextResponse.json({ error: 'PDF not found' }, { status: 404 });
      }
      throw err;
    }
    // Server-side limit: only fresh uploads (never yet referenced by a saved draft) may be deleted.
    if (Date.now() - new Date(uploadedAt).getTime() > PDF_BLOB_DELETE_MAX_AGE_MS) {
      return NextResponse.json({ error: 'PDF is too old to delete here' }, { status: 409 });
    }
    // A saved book may already point at it (e.g. saved from another tab): keep it.
    if (await isPdfReferenced(pathname)) {
      return NextResponse.json({ error: PDF_IN_USE_MESSAGE }, { status: 409 });
    }
    await del(pathname);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('DELETE /api/pdf-blobs/file', err);
    return NextResponse.json({ error: 'Failed to delete PDF' }, { status: 502 });
  }
}
