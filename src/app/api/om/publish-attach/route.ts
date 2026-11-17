import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { handleUpload, type HandleUploadBody } from '@vercel/blob/client';
import { authOptions } from '@/lib/auth';
import {
  isValidPublishHtmlPathname,
  pdfBlobConfigured,
  PDF_BLOB_NOT_CONFIGURED,
} from '@/lib/pdf-blob-config';
import {
  publishAttachBook,
  type PublishAttachPackRef,
} from '@/lib/om-publish-attach-server';
import { OM_PUBLISH_MAX_HTML_BYTES, isPublishDeadlineError } from '@/lib/om-publish-caps';
import { takeUserLimit } from '@/lib/user-rate-limit';

export const runtime = 'nodejs';
/** Hobby max; Chromium + two-pass must finish inside this. */
export const maxDuration = 300;

type Body = {
  title?: string;
  printCss?: string;
  htmlBody?: string;
  htmlPathname?: string;
  packs?: PublishAttachPackRef[];
  /** When true, this request is the HTML client-upload token handshake. */
  uploadHtml?: boolean;
};

/**
 * Attach-publish: render branded print HTML with Chromium, splice packs, return signed URL.
 * Also issues a client upload token for oversized print HTML (om-publish-html/).
 */
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: Body | HandleUploadBody;
  try {
    body = (await req.json()) as Body | HandleUploadBody;
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  // Client HTML upload token (Vercel Blob handleUpload protocol).
  if (body && typeof body === 'object' && 'type' in body) {
    if (!pdfBlobConfigured()) {
      return NextResponse.json({ error: PDF_BLOB_NOT_CONFIGURED }, { status: 503 });
    }
    const limited = await takeUserLimit('upload', session.user.email);
    if (limited) return NextResponse.json({ error: limited }, { status: 429 });
    try {
      const result = await handleUpload({
        body: body as HandleUploadBody,
        request: req,
        onBeforeGenerateToken: async (pathname) => {
          if (!isValidPublishHtmlPathname(pathname)) throw new Error('Invalid print-HTML pathname');
          return {
            allowedContentTypes: ['text/html', 'application/octet-stream'],
            maximumSizeInBytes: OM_PUBLISH_MAX_HTML_BYTES,
            addRandomSuffix: true,
          };
        },
      });
      return NextResponse.json(result);
    } catch (err) {
      console.error('POST /api/om/publish-attach upload', err);
      return NextResponse.json({ error: 'Upload token failed' }, { status: 400 });
    }
  }

  const b = body as Body;
  const title = String(b.title || 'O&M').slice(0, 200);
  const printCss = String(b.printCss || '');
  if (!printCss) {
    return NextResponse.json({ error: 'Publish stopped. Print CSS is missing.' }, { status: 400 });
  }
  const packs = Array.isArray(b.packs) ? b.packs : [];
  if (!packs.length) {
    return NextResponse.json(
      { error: 'Publish stopped. This route is for books with attachments only.' },
      { status: 400 }
    );
  }

  const limited = await takeUserLimit('publish', session.user.email);
  if (limited) {
    return NextResponse.json({ ok: false, error: limited, errors: [limited] }, { status: 429 });
  }

  let result;
  try {
    result = await publishAttachBook({
      title,
      printCss,
      htmlBody: typeof b.htmlBody === 'string' ? b.htmlBody : undefined,
      htmlPathname: typeof b.htmlPathname === 'string' ? b.htmlPathname : undefined,
      packs,
      ownerEmail: session.user.email,
    });
  } catch (err) {
    // Belt-and-suspenders: deadline should already be {ok:false}, but never leave a bare 500
    // with Chromium still rendering.
    console.error('POST /api/om/publish-attach', err);
    const msg =
      isPublishDeadlineError(err) && err instanceof Error ? err.message : 'Publish stopped. The server could not build the PDF. Try again.';
    return NextResponse.json(
      { ok: false, error: msg, errors: [msg], deadline: isPublishDeadlineError(err) },
      { status: 422 }
    );
  }

  if (!result.ok) {
    const deadline = result.errors.some((e) => isPublishDeadlineError(new Error(e)));
    return NextResponse.json(
      { ok: false, error: result.errors.join('\n'), errors: result.errors, deadline },
      { status: 422 }
    );
  }

  // Local/dev: return PDF bytes as base64 when Blob is off.
  if (result.pdfBytes) {
    const b64 = Buffer.from(result.pdfBytes).toString('base64');
    return NextResponse.json({
      ok: true,
      pageCount: result.pageCount,
      fileCount: result.fileCount,
      bodyPages: result.bodyPages,
      fontStack: result.fontStack,
      adventorEnabled: result.adventorEnabled,
      launchMs: result.launchMs,
      renderMs: result.renderMs,
      pdfBase64: b64,
    });
  }

  return NextResponse.json({
    ok: true,
    pageCount: result.pageCount,
    fileCount: result.fileCount,
    bodyPages: result.bodyPages,
    fontStack: result.fontStack,
    adventorEnabled: result.adventorEnabled,
    launchMs: result.launchMs,
    renderMs: result.renderMs,
    url: result.url,
    expiresAt: result.expiresAt,
    pathname: result.pathname,
  });
}

