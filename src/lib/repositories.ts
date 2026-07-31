/**
 * Repository factory / singleton accessors.
 * Swap the implementation here (or via env flag) without touching any page or service.
 *
 * // SHAREPOINT ADAPTER POINT
 */

import type { DocumentRegisterRepository } from '@/repositories/document-register-repository';
import { LocalDocumentRegisterRepository } from '@/repositories/implementations/local-document-register-repository';

// For now we always use the local implementation.
// Later: if (process.env.STORAGE_BACKEND === 'prisma') return new PrismaDocumentRegisterRepository()
//        if (process.env.STORAGE_BACKEND === 'sharepoint') return new SharePointDocumentRegisterRepository()

let documentRegisterRepo: DocumentRegisterRepository | null = null;

export function getDocumentRegisterRepository(): DocumentRegisterRepository {
  if (!documentRegisterRepo) {
    documentRegisterRepo = new LocalDocumentRegisterRepository();
  }
  return documentRegisterRepo;
}
