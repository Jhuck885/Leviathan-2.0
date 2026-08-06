/**
 * LocalStorage implementation of DocumentRegisterRepository.
 * Preserves the exact behavior of the original static prototype.
 * Used during development and as a fallback until Postgres is wired.
 *
 * // SHAREPOINT ADAPTER POINT – replace this class with the Graph implementation later.
 */

import type { DocumentRegisterEntry } from '@/domain/types';
import type { DocumentRegisterRepository } from '../document-register-repository';

const STORAGE_KEY = 'mci_doc_register';

function load(): DocumentRegisterEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function save(entries: DocumentRegisterEntry[]): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
}

export class LocalDocumentRegisterRepository implements DocumentRegisterRepository {
  async list(): Promise<DocumentRegisterEntry[]> {
    return load();
  }

  async getById(id: string): Promise<DocumentRegisterEntry | null> {
    return load().find((e) => e.id === id) ?? null;
  }

  async getByDocumentNumber(documentNumber: string): Promise<DocumentRegisterEntry | null> {
    return load().find((e) => e.documentNumber === documentNumber) ?? null;
  }

  async add(
    entry: Omit<DocumentRegisterEntry, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<DocumentRegisterEntry> {
    const register = load();

    // Prevent exact duplicate Current numbers
    if (register.some((r) => r.documentNumber === entry.documentNumber && r.status === 'Current')) {
      throw new Error(`${entry.documentNumber} is already in the register as Current.`);
    }

    const now = new Date().toISOString();

    // Supersede any previous Current entries that share the same baseKey
    register.forEach((r) => {
      if (r.baseKey === entry.baseKey && r.status === 'Current') {
        r.status = 'Superseded';
        r.supersededBy = entry.documentNumber;
        r.updatedAt = now;
      }
    });

    const newEntry: DocumentRegisterEntry = {
      ...entry,
      id: `doc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      createdAt: now,
      updatedAt: now,
    };

    register.push(newEntry);
    save(register);
    return newEntry;
  }

  async remove(id: string): Promise<void> {
    const register = load().filter((r) => r.id !== id);
    save(register);
  }

  async clearAll(): Promise<void> {
    save([]);
  }
}
