/**
 * Repository factory / singleton accessors.
 *
 * Document register (shared):
 *   Browser UI → GET/POST/DELETE /api/register → PrismaDocumentRegisterRepository (Neon)
 *   LocalDocumentRegisterRepository remains for offline/dev fallback only.
 *
 * O&M drafts (shared):
 *   Browser UI → /api/drafts → PrismaOmManualRepository (Neon)
 *
 * // SHAREPOINT ADAPTER POINT — swap Prisma repos for Graph list implementations.
 */

import type { DocumentRegisterRepository } from '@/repositories/document-register-repository';
import { LocalDocumentRegisterRepository } from '@/repositories/implementations/local-document-register-repository';

let documentRegisterRepo: DocumentRegisterRepository | null = null;

/** @deprecated Prefer /api/register from client components. Server code may use Prisma repo directly. */
export function getDocumentRegisterRepository(): DocumentRegisterRepository {
  if (!documentRegisterRepo) {
    documentRegisterRepo = new LocalDocumentRegisterRepository();
  }
  return documentRegisterRepo;
}
