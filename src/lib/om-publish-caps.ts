/**
 * Fail-loud caps for server Chromium attach-publish (Hobby-safe envelope).
 * Never silently drop content when a cap is hit — surface the message and abort.
 */
export const OM_PUBLISH_MAX_BODY_PAGES = 120;
export const OM_PUBLISH_MAX_TOTAL_PAGES = 200;
export const OM_PUBLISH_MAX_PACK_FILES = 40;
export const OM_PUBLISH_MAX_HTML_BYTES = 4_000_000; // under Vercel 4.5 MB body; prefer Blob
export const OM_PUBLISH_MAX_PDF_BYTES = 80_000_000; // assembled output / single pack ceiling
/** Running total across HTML + every pack + assembled output. */
export const OM_PUBLISH_MAX_BYTES_TOTAL = 100_000_000;
/** Whole publish (all Chromium passes + splice) must finish under this. */
export const OM_PUBLISH_DEADLINE_MS = 270_000;

export function publishCapError(kind: string, detail: string): Error {
  return new Error(
    `Publish stopped (${kind}). ${detail} Reduce the book size or split attachments, then try Generate PDF again.`
  );
}

export function assertPublishHtmlSize(byteLength: number): void {
  if (byteLength > OM_PUBLISH_MAX_HTML_BYTES) {
    throw publishCapError(
      'HTML too large',
      `Print HTML is ${(byteLength / 1_000_000).toFixed(1)} MB (max ${OM_PUBLISH_MAX_HTML_BYTES / 1_000_000} MB). Upload via Blob instead of inlining.`
    );
  }
}

export function assertPublishPageCaps(opts: {
  bodyPages: number;
  totalPages: number;
  packFiles: number;
}): void {
  if (opts.packFiles > OM_PUBLISH_MAX_PACK_FILES) {
    throw publishCapError(
      'too many attachments',
      `This book has ${opts.packFiles} attached PDFs (max ${OM_PUBLISH_MAX_PACK_FILES}).`
    );
  }
  if (opts.bodyPages > OM_PUBLISH_MAX_BODY_PAGES) {
    throw publishCapError(
      'body too long',
      `Branded body is ${opts.bodyPages} pages (max ${OM_PUBLISH_MAX_BODY_PAGES}).`
    );
  }
  if (opts.totalPages > OM_PUBLISH_MAX_TOTAL_PAGES) {
    throw publishCapError(
      'published PDF too long',
      `Published file would be ${opts.totalPages} pages (max ${OM_PUBLISH_MAX_TOTAL_PAGES}).`
    );
  }
}

export function assertPdfByteCap(byteLength: number, label: string): void {
  if (byteLength > OM_PUBLISH_MAX_PDF_BYTES) {
    throw publishCapError(
      'PDF too large',
      `${label} is ${(byteLength / 1_000_000).toFixed(1)} MB (max ${OM_PUBLISH_MAX_PDF_BYTES / 1_000_000} MB).`
    );
  }
}

/**
 * Shown when a PDF is attached that Generate PDF could not include (the upload limit is higher,
 * for books assembled elsewhere). Null when the PDF fits. Sizes match the publish error's MB.
 */
export function attachOverPublishCapNotice(byteLength: number): string | null {
  if (byteLength <= OM_PUBLISH_MAX_PDF_BYTES) return null;
  return (
    `This PDF is ${(byteLength / 1_000_000).toFixed(1)} MB. Generate PDF takes attached PDFs up to ` +
    `${OM_PUBLISH_MAX_PDF_BYTES / 1_000_000} MB each, so it would stop at this one.\n\nAttach it anyway?`
  );
}

/** Accumulate loaded bytes; fail before the next load would exceed the total. */
export class PublishByteBudget {
  total = 0;
  add(byteLength: number, label: string): void {
    const n = Math.max(0, Math.floor(byteLength));
    if (this.total + n > OM_PUBLISH_MAX_BYTES_TOTAL) {
      throw publishCapError(
        'byte budget exceeded',
        `${label} would bring publish data to ${((this.total + n) / 1_000_000).toFixed(1)} MB ` +
          `(max ${OM_PUBLISH_MAX_BYTES_TOTAL / 1_000_000} MB across HTML and attachments).`
      );
    }
    this.total += n;
  }
}

export function publishDeadlineError(ms = OM_PUBLISH_DEADLINE_MS): Error {
  return new Error(
    `Publish stopped. Attach-publish exceeded the ${Math.round(ms / 1000)}s deadline. ` +
      `Try fewer or smaller attachments, then Generate PDF again.`
  );
}

export function isPublishDeadlineError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return /exceeded the \d+s deadline/i.test(msg);
}

export async function withPublishDeadline<T>(
  work: Promise<T>,
  ms = OM_PUBLISH_DEADLINE_MS,
  onTimeout?: () => void | Promise<void>
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
          void Promise.resolve()
            .then(() => onTimeout?.())
            .catch(() => undefined)
            .finally(() => reject(publishDeadlineError(ms)));
        }, ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
