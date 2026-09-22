/**
 * Repository factory / singleton accessors.
 *
 * Document register (shared):
 *   Browser UI → GET/POST/DELETE /api/register → Prisma (login DB only)
 *
 * O&M drafts:
 *   Browser UI → /api/drafts → Google Drive Leviathan/Drafts
 *   Neon is not used for books.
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
