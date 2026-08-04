/**
 * Repository factory / singleton accessors.
 * Swap the implementation here (or via env flag) without touching pages.
 *
 * Prototype: LocalDocumentRegisterRepository (browser localStorage).
 * Later multi-user: Prisma / SQL Server implementation behind the same interface.
 */

import type { DocumentRegisterRepository } from '@/repositories/document-register-repository';
import { LocalDocumentRegisterRepository } from '@/repositories/implementations/local-document-register-repository';

let documentRegisterRepo: DocumentRegisterRepository | null = null;

export function getDocumentRegisterRepository(): DocumentRegisterRepository {
  if (!documentRegisterRepo) {
    documentRegisterRepo = new LocalDocumentRegisterRepository();
  }
  return documentRegisterRepo;
}
