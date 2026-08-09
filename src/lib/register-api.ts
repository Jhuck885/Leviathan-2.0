/**
 * Browser client for the shared Document Register (Neon via /api/register).
 * Replaces localStorage LocalDocumentRegisterRepository for multi-user.
 */

import type { DocumentRegisterEntry } from '@/domain/types';

export async function listRegister(): Promise<DocumentRegisterEntry[]> {
  const res = await fetch('/api/register');
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to load register');
  }
  return Array.isArray(data.entries) ? data.entries : [];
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

export async function removeFromRegister(id: string): Promise<void> {
  const res = await fetch('/api/register/' + encodeURIComponent(id), {
    method: 'DELETE',
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || 'Failed to remove');
  }
}

export async function clearRegister(): Promise<void> {
  const res = await fetch('/api/register', { method: 'DELETE' });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || 'Failed to clear register');
  }
}
