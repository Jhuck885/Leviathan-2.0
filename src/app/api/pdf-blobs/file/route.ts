import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { BlobNotFoundError, del, get, head, issueSignedToken, presignUrl } from '@vercel/blob';
import { authOptions } from '@/lib/auth';
import {
  PDF_BLOB_DELETE_MAX_AGE_MS,
  PDF_BLOB_NOT_CONFIGURED,
  PDF_BLOB_URL_TTL_MS,
  PDF_NOT_A_PDF,
  hasPdfMagic,
  isValidPdfBlobPathname,
  pdfBlobConfigured,
} from '@/lib/pdf-blob-config';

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

async function readHead(stream: ReadableStream<Uint8Array>, max = 1029): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < max) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      total += value.length;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const out = new Uint8Array(Math.min(total, max));
  let off = 0;
  for (const c of chunks) {
    const take = Math.min(c.length, out.length - off);
    out.set(c.subarray(0, take), off);
    off += take;
    if (off >= out.length) break;
  }
  return out;
}

async function blobExists(pathname: string): Promise<boolean> {
  try {
    await head(pathname);
    return true;
  } catch (err) {
    if (err instanceof BlobNotFoundError) return false;
    throw err;
  }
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
    const head = await get(g.pathname, { access: 'private', headers: { Range: 'bytes=0-1028' } });
    if (!head || !head.stream) {
      return NextResponse.json({ error: 'PDF not found' }, { status: 404 });
    }
    if (!hasPdfMagic(await readHead(head.stream))) {
      // A just-deleted blob can still answer with an empty or non-PDF body: only call
      // it "not a PDF" when the blob store confirms it exists.
      if (!(await blobExists(g.pathname))) {
        return NextResponse.json({ error: 'PDF not found' }, { status: 404 });
      }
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

/** Best-effort delete of a section PDF that was removed before any draft referenced it. */
export async function DELETE(req: NextRequest) {
  const g = await gate(req);
  if (!g.ok) return g.res;
  try {
    let uploadedAt: Date;
    try {
      uploadedAt = (await head(g.pathname)).uploadedAt;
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
    await del(g.pathname);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('DELETE /api/pdf-blobs/file', err);
    return NextResponse.json({ error: 'Failed to delete PDF' }, { status: 502 });
  }
}
