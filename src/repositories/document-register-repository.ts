/**
 * DocumentRegisterRepository interface.
 * UI and domain services talk ONLY to this interface.
 * Never import Prisma, localStorage, or Microsoft Graph directly in pages.
 *
 * // SHAREPOINT ADAPTER POINT
 * Future SharePointDocumentRegisterRepository will implement the same methods
 * using Microsoft Graph + SharePoint lists.
 */

import type { DocumentRegisterEntry } from '@/domain/types';

export interface DocumentRegisterRepository {
  /** Return all entries (newest first or as stored). */
  list(): Promise<DocumentRegisterEntry[]>;

  /** Find a single entry by id. */
  getById(id: string): Promise<DocumentRegisterEntry | null>;

  /** Find by exact document number. */
  getByDocumentNumber(documentNumber: string): Promise<DocumentRegisterEntry | null>;

  /**
   * Add a new Current entry.
   * Implementation MUST:
   * 1. Reject if an identical Current number already exists.
   * 2. Mark any previous Current entries that share the same baseKey as Superseded.
   */
  add(entry: Omit<DocumentRegisterEntry, 'id' | 'createdAt' | 'updatedAt'>): Promise<DocumentRegisterEntry>;

  /** Soft-delete or hard-delete an entry (implementation decision). */
  remove(id: string): Promise<void>;

  /** Clear the entire register (admin / dev only). */
  clearAll(): Promise<void>;
}

// ---------------------------------------------------------------
// In-memory / localStorage implementation will live in
// src/repositories/implementations/local-document-register-repository.ts
// Prisma implementation in prisma-document-register-repository.ts
// SHAREPOINT ADAPTER POINT → sharepoint-document-register-repository.ts
// ---------------------------------------------------------------
