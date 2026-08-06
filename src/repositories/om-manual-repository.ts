/**
 * OmManualRepository interface.
 * Completely separate concern from the Document Register.
 *
 * // SHAREPOINT ADAPTER POINT
 */

import type { OmManualDraft } from '@/domain/types';

export interface OmManualRepository {
  getByDocumentNumber(documentNumber: string): Promise<OmManualDraft | null>;

  save(draft: Omit<OmManualDraft, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): Promise<OmManualDraft>;

  delete(documentNumber: string): Promise<void>;
}
