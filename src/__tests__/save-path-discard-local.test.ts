// "Don't save" drops every copy of the book this browser keeps (P0-2), and only that book's.
import { describe, expect, it } from 'vitest';
import { BASE_VERSION_PREFIX, BLANK_UNSAVED_PREFIX, SYNCED_PREFIX, dropLocalBookCopy } from '@/lib/om-local-book-cache';

function store(init: Record<string, string>) {
  const m = new Map(Object.entries(init));
  return { m, removeItem: (k: string) => void m.delete(k) };
}

describe('dropLocalBookCopy', () => {
  const A = 'MCI–PS-1–A–OMM–REV0.1';
  const B = 'MCI–PS-2–B–OMM–REV0.1';
  const kinds = ['mci_om_draft_', 'mci_om_fields_', 'mci_om_customs_', 'mci_om_media_', 'mci_om_coverimg_', 'mci_om_owed_carried_', BASE_VERSION_PREFIX, SYNCED_PREFIX, BLANK_UNSAVED_PREFIX];

  it('removes the draft, fields, sections, pictures, cover image, version and synced marks of that book', () => {
    const s = store(Object.fromEntries(kinds.flatMap((k) => [[k + A, 'a'], [k + B, 'b']])));
    dropLocalBookCopy(s, A);
    for (const k of kinds) {
      expect(s.m.has(k + A), k).toBe(false);
      expect(s.m.get(k + B), k).toBe('b');
    }
  });

  it('leaves the signed-in context and other keys alone', () => {
    const s = store({ mci_om_context: '{}', mci_om_autosave: '1', ['mci_om_draft_' + A]: 'a' });
    dropLocalBookCopy(s, A);
    expect([...s.m.keys()].sort()).toEqual(['mci_om_autosave', 'mci_om_context']);
  });
});
