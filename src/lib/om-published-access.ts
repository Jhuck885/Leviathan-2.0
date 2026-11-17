import { createHash } from 'node:crypto';
import { normalizeEmail } from './auth-users';
import { OM_PUBLISH_PDF_PREFIX, PDF_BLOB_URL_TTL_MS } from './pdf-blob-config';

/**
 * Who may download a finished attach-publish PDF, and for how long: only the person who
 * generated it, for the same 5 minutes the signed link used to last. Each user's outputs
 * sit under their own folder (a hash of the email, so the key does not show it).
 */
export function publishedPdfOwnerTag(email: string): string {
  return createHash('sha256').update(normalizeEmail(email)).digest('hex').slice(0, 24);
}

export function publishedPdfOwnerPrefix(email: string): string {
  return `${OM_PUBLISH_PDF_PREFIX}${publishedPdfOwnerTag(email)}/`;
}

/** True when the key is under the caller's own folder. */
export function publishedPdfOwnedBy(pathname: string, email: string): boolean {
  return pathname.startsWith(publishedPdfOwnerPrefix(email));
}

/** True while the stored output is younger than the download window. */
export function publishedPdfStillFresh(
  uploadedAt: Date | string | number | undefined,
  now = Date.now()
): boolean {
  const t = uploadedAt === undefined ? NaN : new Date(uploadedAt).getTime();
  return Number.isFinite(t) && now - t <= PDF_BLOB_URL_TTL_MS && t - now <= 60_000;
}
