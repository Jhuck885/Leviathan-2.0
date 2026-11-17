import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { handleUpload, type HandleUploadBody } from '@vercel/blob/client';
import { authOptions } from '@/lib/auth';
import { PDF_ATTACH_MAX_BYTES } from '@/lib/om-media';
import { PDF_BLOB_NOT_CONFIGURED, isValidPdfBlobPathname, pdfBlobConfigured } from '@/lib/pdf-blob-config';
import { takeUserLimit } from '@/lib/user-rate-limit';

export const runtime = 'nodejs';

/** Issues a short-lived client token so the browser uploads a PDF straight to the private store. */
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!pdfBlobConfigured()) {
    return NextResponse.json({ error: PDF_BLOB_NOT_CONFIGURED }, { status: 503 });
  }

  let body: HandleUploadBody;
  try {
    body = (await req.json()) as HandleUploadBody;
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const limited = await takeUserLimit('upload', session.user.email);
  if (limited) return NextResponse.json({ error: limited }, { status: 429 });

  try {
    const result = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async (pathname) => {
        if (!isValidPdfBlobPathname(pathname)) throw new Error('Invalid PDF pathname');
        return {
          allowedContentTypes: ['application/pdf'],
          maximumSizeInBytes: PDF_ATTACH_MAX_BYTES,
          addRandomSuffix: true,
        };
      },
    });
    return NextResponse.json(result);
  } catch (err) {
    console.error('POST /api/pdf-blobs/upload', err);
    return NextResponse.json({ error: 'Could not start the PDF upload.' }, { status: 400 });
  }
}
