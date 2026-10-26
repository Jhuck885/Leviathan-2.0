import { REGISTER_CLEAR_CONFIRM } from './register-admin';


import type { DocumentRegisterEntry } from '@/domain/types';

const LOCAL_KEY = 'mci_doc_register';
const MIGRATED_FLAG = 'mci_doc_register_migrated_to_neon';

function readLocalRegister(): DocumentRegisterEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}


async function migrateLocalToNeon(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    if (localStorage.getItem(MIGRATED_FLAG) === '1') return;
  } catch {
    return;
  }

  const local = readLocalRegister();
  if (!local.length) {
    try {
      localStorage.setItem(MIGRATED_FLAG, '1');
    } catch {
      
    }
    return;
  }

  
  const ordered = [...local].sort((a, b) => {
    if (a.status === 'Current' && b.status !== 'Current') return -1;
    if (b.status === 'Current' && a.status !== 'Current') return 1;
    return 0;
  });

  for (const row of ordered) {
    if (!row?.documentNumber) continue;
    try {
      await fetch('/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          documentNumber: row.documentNumber,
          baseKey: row.baseKey,
          projectType: row.projectType,
          projectTypeName: row.projectTypeName,
          projectNumber: row.projectNumber,
          client: row.client,
          description: row.description,
          category: row.category,
          docType: row.docType,
          docTypeName: row.docTypeName,
          revision: row.revision,
          revisionType: row.revisionType,
          revisionLabel: row.revisionLabel,
          status: 'Current',
          supersededBy: null,
        }),
      });
      
    } catch {
      
    }
  }

  try {
    localStorage.setItem(MIGRATED_FLAG, '1');
    
  } catch {
    
  }
}

export async function listRegister(): Promise<DocumentRegisterEntry[]> {
  await migrateLocalToNeon();

  const res = await fetch('/api/register');
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    
    const local = readLocalRegister();
    if (local.length) return local;
    throw new Error(data.error || 'Failed to load register');
  }
  const entries = Array.isArray(data.entries) ? data.entries : [];
  if (entries.length === 0) {
    const local = readLocalRegister();
    if (local.length) return local;
  }
  return entries;
}

export async function addToRegister(
  entry: Omit<DocumentRegisterEntry, 'id' | 'createdAt' | 'updatedAt' | 'createdBy'>
): Promise<DocumentRegisterEntry> {
  const res = await fetch('/api/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(entry),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to add to register');
  }
  return data.entry as DocumentRegisterEntry;
}

/** A register request the server refused, with its HTTP status. */
export class RegisterRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'RegisterRequestError';
  }
}

export async function removeFromRegister(id: string): Promise<void> {
  const res = await fetch('/api/register/' + encodeURIComponent(id), {
    method: 'DELETE',
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new RegisterRequestError(data.error || 'Failed to remove', res.status);
  }
}

export async function clearRegister(): Promise<void> {
  const res = await fetch('/api/register', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ confirm: REGISTER_CLEAR_CONFIRM }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || 'Failed to clear register');
  }
  try {
    localStorage.removeItem(LOCAL_KEY);
  } catch {
    
  }
}

/**
 * The register number a typed one is probably meant to be, or null. Read-only; never throws, so a
 * failed lookup just shows no suggestion.
 */
export async function findCloseRegisterNumber(number: string, signal?: AbortSignal): Promise<string | null> {
  try {
    const res = await fetch('/api/register/near?number=' + encodeURIComponent(number), { signal });
    if (!res.ok) return null;
    const data = await res.json().catch(() => ({}));
    return typeof data?.suggestion === 'string' && data.suggestion ? data.suggestion : null;
  } catch {
    return null;
  }
}
