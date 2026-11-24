// "Reload book" after a refused empty save opens the stored copy: this browser's empty copy (and the
// sidecars it is rebuilt from) is dropped once, so newer-local-wins cannot put it back. A browser copy
// with content is kept.
import { describe, expect, it } from 'vitest';
import { requestStoredReload, takeStoredReload } from '@/lib/om-reload-stored';
import { resolveDraftForLoad } from '@/lib/om-draft-merge';
import { wspBlankStoredBook } from './fixtures/wsp-blank-stored-shape';

function mem() {
  const m = new Map<string, string>();
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}
const DOC = 'MCI\u2013PS-9999997\u2013E2E 9999997\u2013RELOAD\u2013WSP\u2013REV0.2';
const stored = () => ({ ...wspBlankStoredBook(), savedAt: '2026-11-24T14:00:00.000Z', updatedAt: '2026-11-24T14:00:00.000Z' }) as unknown as Parameters<typeof resolveDraftForLoad>[0];
const emptyLocal = () => ({
  fields: Object.fromEntries(Object.keys(wspBlankStoredBook().fields).map((k) => [k, ''])),
  customSections: {},
  mediaMap: {},
  savedAt: '2026-11-24T15:00:00.000Z', // newer than the server copy
});
const filled = (book: { fields?: Record<string, string> } | null) => Object.values(book?.fields || {}).filter((v) => String(v).trim()).length;

describe('Reload book', () => {
  it('after the refusal: the empty newer browser copy is dropped and the stored copy (89 fields) opens', () => {
    const session = mem();
    const local = mem();
    for (const k of ['mci_om_draft_', 'mci_om_fields_', 'mci_om_customs_']) local.setItem(k + DOC, '{}');
    // The load itself already prefers the stored copy over an empty browser copy (localCopyWins);
    // Reload book also clears the empty copy and its sidecars.
    expect(filled(resolveDraftForLoad(stored(), emptyLocal()) as never)).toBe(89);
    requestStoredReload(DOC, session);
    const kept = takeStoredReload(DOC, emptyLocal(), session, local);
    expect(kept).toBeNull();
    expect(filled(resolveDraftForLoad(stored(), kept) as never)).toBe(89);
    expect([...local.m.keys()]).toEqual([]);
  });

  it('is used once: the next open is the normal one', () => {
    const session = mem();
    requestStoredReload(DOC, session);
    takeStoredReload(DOC, emptyLocal(), session, mem());
    const again = emptyLocal();
    expect(takeStoredReload(DOC, again, session, mem())).toBe(again);
  });

  it('a browser copy with book text is kept (dropping it could lose work)', () => {
    const session = mem();
    const local = mem();
    local.setItem('mci_om_draft_' + DOC, '{}');
    requestStoredReload(DOC, session);
    const withText = { ...emptyLocal(), fields: { s1: 'Edited here 9999997' } };
    expect(takeStoredReload(DOC, withText, session, local)).toBe(withText);
    expect(local.m.has('mci_om_draft_' + DOC)).toBe(true);
  });

  it('only for the book it was asked for', () => {
    const session = mem();
    requestStoredReload(DOC, session);
    const other = emptyLocal();
    expect(takeStoredReload(DOC + 'X', other, session, mem())).toBe(other);
  });
});
