/**
 * Browser side of attach-publish: upload oversized HTML, POST packs by Blob pathname,
 * download the finished PDF natively from the store (or local pdfBase64).
 */
import { upload } from '@vercel/blob/client';
import { OM_PUBLISH_MAX_HTML_BYTES } from './om-publish-caps';
import { OM_PUBLISH_HTML_PREFIX as HTML_PREFIX } from './pdf-blob-config';
import { uploadPdfToBlob } from './pdf-blob-client';
import {
  collectOrderedPdfAttachmentsBySection,
  sectionKeyToNum,
} from './om-pdf-publish';
import { pdfHasPayload, type MediaMap, type SectionPdfAttachment } from './om-media';
import { downloadPdfBytes } from './om-pdf-write';
import {
  publishedPdfDownloadHref,
  publishedPdfFileName,
  startNativeDownload,
} from './om-published-download';
import type { PublishAttachPackRef } from './om-publish-attach-server';

export type ServerPublishResult = {
  pageCount: number;
  fileCount: number;
  bodyPages: number;
  fontStack: string;
  adventorEnabled: boolean;
  launchMs: number;
  renderMs: number;
};

async function ensurePackOnBlob(att: SectionPdfAttachment): Promise<string> {
  if (att.blob?.pathname) return att.blob.pathname;
  if (!pdfHasPayload(att)) {
    throw new Error(`${att.fileName}: no file data in this session. Re-attach it.`);
  }
  const i = att.dataUrl.indexOf(',');
  const b64 = i >= 0 ? att.dataUrl.slice(i + 1) : att.dataUrl;
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let n = 0; n < bin.length; n++) bytes[n] = bin.charCodeAt(n);
  const file = new File([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], att.fileName || 'pack.pdf', { type: 'application/pdf' });
  const ref = await uploadPdfToBlob(file);
  att.blob = ref;
  return ref.pathname;
}

export async function buildPackRefs(mediaMap: MediaMap): Promise<PublishAttachPackRef[]> {
  const groups = collectOrderedPdfAttachmentsBySection(mediaMap);
  const refs: PublishAttachPackRef[] = [];
  for (const g of groups) {
    for (const p of g.pdfs) {
      const pathname = await ensurePackOnBlob(p);
      refs.push({
        id: p.id,
        fileName: p.fileName,
        sectionKey: g.sectionKey,
        sectionNum: g.sectionNum || sectionKeyToNum(g.sectionKey),
        pathname,
        pageCount: typeof p.pageCount === 'number' ? p.pageCount : undefined,
      });
    }
  }
  return refs;
}

async function uploadHtmlIfNeeded(htmlBody: string): Promise<{ htmlBody?: string; htmlPathname?: string }> {
  const bytes = new TextEncoder().encode(htmlBody).byteLength;
  if (bytes <= OM_PUBLISH_MAX_HTML_BYTES) return { htmlBody };
  const safe = `print-${Date.now()}.html`;
  const file = new File([htmlBody], safe, { type: 'text/html' });
  const res = await upload(`${HTML_PREFIX}${safe}`, file, {
    access: 'private',
    handleUploadUrl: '/api/om/publish-attach',
    contentType: 'text/html',
  });
  return { htmlPathname: res.pathname };
}

export async function requestAttachPublish(opts: {
  title: string;
  printCss: string;
  htmlBody: string;
  packs: PublishAttachPackRef[];
}): Promise<ServerPublishResult> {
  const html = await uploadHtmlIfNeeded(opts.htmlBody);
  const res = await fetch('/api/om/publish-attach', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: opts.title,
      printCss: opts.printCss,
      packs: opts.packs,
      ...html,
    }),
  });
  let data: {
    ok?: boolean;
    error?: string;
    errors?: string[];
    pageCount?: number;
    fileCount?: number;
    bodyPages?: number;
    fontStack?: string;
    adventorEnabled?: boolean;
    launchMs?: number;
    renderMs?: number;
    url?: string;
    pathname?: string;
    pdfBase64?: string;
  };
  try {
    data = await res.json();
  } catch {
    throw new Error(
      `Publish stopped. Server returned ${res.status} with no JSON body.`
    );
  }
  if (!res.ok || !data.ok) {
    const msg =
      (data.errors && data.errors.length ? data.errors.join('\n') : null) ||
      data.error ||
      `Publish stopped (HTTP ${res.status}).`;
    throw new Error(msg);
  }

  if (data.url && data.pathname) {
    // The browser's download manager streams the stored PDF to disk; the page never holds it.
    // Check it is there first so a failed download still stops loud, as before.
    const href = publishedPdfDownloadHref(data.pathname, opts.title);
    const check = await fetch(href, { method: 'HEAD', cache: 'no-store' });
    if (!check.ok) {
      throw new Error(`Publish stopped. Signed download failed (HTTP ${check.status}).`);
    }
    startNativeDownload(href, publishedPdfFileName(opts.title));
  } else if (data.pdfBase64) {
    const bin = atob(data.pdfBase64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    downloadPdfBytes(bytes, `${opts.title}.pdf`);
  } else {
    throw new Error('Publish stopped. Server returned no download URL or PDF bytes.');
  }

  return {
    pageCount: data.pageCount || 0,
    fileCount: data.fileCount || 0,
    bodyPages: data.bodyPages || 0,
    fontStack: data.fontStack || '',
    adventorEnabled: !!data.adventorEnabled,
    launchMs: data.launchMs || 0,
    renderMs: data.renderMs || 0,
  };
}
