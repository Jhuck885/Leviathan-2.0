

import type { DocumentRegisterEntry } from '@/domain/types';

export interface DocumentRegisterRepository {
  
  list(): Promise<DocumentRegisterEntry[]>;

  
  getById(id: string): Promise<DocumentRegisterEntry | null>;

  
  getByDocumentNumber(documentNumber: string): Promise<DocumentRegisterEntry | null>;

  
  add(entry: Omit<DocumentRegisterEntry, 'id' | 'createdAt' | 'updatedAt'>): Promise<DocumentRegisterEntry>;

  
  remove(id: string): Promise<void>;

  
  clearAll(): Promise<void>;
}


