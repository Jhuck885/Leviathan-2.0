import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BLANK_UNSAVED_PREFIX,
  blankFromIdentity,
  clearHeldCopyNotice,
  heldCopyFile,
  heldCopyNotice,
  isBlankUnsaved,
  KEEP_RECENT,
  localCopyFingerprint,
  markCopyConfirmed,
  pruneLocalBookCopies,
  pruneLocalBookCopiesWithServer,
  readHeldCopyRaw,
  setAsideLocalCopy,
  SYNCED_PREFIX,
} from '@/lib/om-local-book-cache';
import { applyLocalDraftSidecars, persistOmDraftLocal } from '@/lib/om-builder-autosave';
import { markOwedServerSave, owedServerSaveKey } from '@/lib/om-save-command';
import {
  getUserTemplate,
  listUserTemplates,
  refreshUserTemplatesFromServer,
  saveUserTemplate,
  USER_TEMPLATES_FULL_MESSAGE,
} from '@/lib/om-user-templates';
import { startBlankOmSession } from '@/lib/om-start-blank';
import { draftsBulkDeletePrompt } from '@/lib/om-unnumbered';

/** A localStorage that refuses writes past `limit` characters, like a browser that is full. */
function quotaStore(limit = Infinity) {
  const map = new Map<string, string>();
  const used = () => [...map].reduce((n, [k, v]) => n + k.length + v.length, 0);
  const store = {
    limit,
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      const before = map.get(k);
      const size = used() - (before === undefined ? 0 : k.length + before.length) + k.length + String(v).length;
      if (size > store.limit) {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      }
      map.set(k, String(v));
    },
    removeItem: (k: string) => void map.delete(k),
    clear: () => map.clear(),
    key: (i: number) => [...map.keys()][i] ?? null,
    get length() {
      return map.size;
    },
  };
  return store;
}

const book = (n: number) => `MCI-PS-9999997-CACHE${String(n).padStart(2, '0')}-OMM-REV0`;

/** A book this browser opened and saved in full on the server, `ageMin` minutes ago. */
function savedBook(store: ReturnType<typeof quotaStore>, doc: string, ageMin: number, text = 'x') {
  const savedAt = new Date(Date.UTC(2026, 9, 26, 12) - ageMin * 60_000).toISOString();
  const draft = { documentNumber: doc, fields: { s1: text }, customSections: {}, mediaMap: {}, cover: { documentNumber: doc }, revisionRows: [], sectionOverrides: {}, savedAt };
  store.setItem('mci_om_draft_' + doc, JSON.stringify(draft));
  store.setItem('mci_om_fields_' + doc, JSON.stringify({ fields: draft.fields, cover: draft.cover, revisionRows: [], sectionOverrides: {}, ctx: {}, savedAt }));
  store.setItem('mci_om_customs_' + doc, '{}');
  store.setItem('mci_om_server_known_' + doc, '1');
  markCopyConfirmed(store, doc, localCopyFingerprint(store, doc));
}

const hasCopy = (store: ReturnType<typeof quotaStore>, doc: string) => store.getItem('mci_om_draft_' + doc) !== null;

describe('local book copies are capped (F9)', () => {
  it('keeps the open book and the most recent ones, drops older copies the server holds', () => {
    const s = quotaStore();
    for (let i = 0; i < 12; i++) savedBook(s, book(i), i * 10);
    const open = book(11); // the oldest is the one open
    const dropped = pruneLocalBookCopies(s, { openDoc: open });
    expect(hasCopy(s, open)).toBe(true);
    for (let i = 0; i < KEEP_RECENT; i++) expect(hasCopy(s, book(i))).toBe(true);
    for (let i = KEEP_RECENT; i < 11; i++) expect(hasCopy(s, book(i))).toBe(false);
    expect(dropped).toHaveLength(11 - KEEP_RECENT);
    // Every per-book copy of a dropped book goes; the server-known record stays.
    const gone = book(KEEP_RECENT);
    for (const p of ['mci_om_draft_', 'mci_om_fields_', 'mci_om_customs_', SYNCED_PREFIX]) expect(s.getItem(p + gone)).toBeNull();
    expect(s.getItem('mci_om_server_known_' + gone)).toBe('1');
  });

  it('never drops an owed save, an unsaved edit, a never-confirmed copy or an unsaved Blank', () => {
    const s = quotaStore();
    for (let i = 0; i < 12; i++) savedBook(s, book(i), i * 10);
    markOwedServerSave(book(6), s as unknown as Storage, 1);
    // Edited after its last server save (side copy newer than the confirmed one).
    s.setItem('mci_om_fields_' + book(7), JSON.stringify({ fields: { s1: 'edited here' }, savedAt: new Date(0).toISOString() }));
    s.removeItem(SYNCED_PREFIX + book(8)); // kept before this change: never confirmed
    s.setItem(BLANK_UNSAVED_PREFIX + book(9), '1');
    // The full copy itself was edited (images kept only here, text changed).
    const d10 = JSON.parse(s.getItem('mci_om_draft_' + book(10))!);
    s.setItem('mci_om_draft_' + book(10), JSON.stringify({ ...d10, fields: { s1: 'newer' } }));
    s.setItem('mci_om_fields_' + book(10), JSON.stringify({ fields: { s1: 'newer' } }));
    pruneLocalBookCopies(s, { openDoc: book(0) });
    for (const i of [6, 7, 8, 9, 10]) expect(hasCopy(s, book(i))).toBe(true);
    expect(s.getItem(owedServerSaveKey(book(6)))).not.toBeNull();
    expect(hasCopy(s, book(11))).toBe(false);
  });

  it('keeps a save owed in the old per-tab key', () => {
    const s = quotaStore();
    for (let i = 0; i < 8; i++) savedBook(s, book(i), i * 10);
    pruneLocalBookCopies(s, { openDoc: book(0), readLegacy: (k) => (k === 'mci_om_pending_server_save' ? book(7) : null) });
    expect(hasCopy(s, book(7))).toBe(true);
    expect(hasCopy(s, book(6))).toBe(false);
  });

  it('never drops the protected masters, however old', () => {
    const s = quotaStore();
    const wet = 'UNNUMBERED-cnztfb3wvftg6ete7ccg';
    const other = 'UNNUMBERED-2vdxj3qspqwlnh8dmgpe-copy';
    savedBook(s, wet, 100_000);
    savedBook(s, other, 100_001);
    savedBook(s, 'UNNUMBERED-2vdxj3qspqwlnh8dmgpe', 100_002);
    for (let i = 0; i < 10; i++) savedBook(s, book(i), i);
    s.setItem('mci_om_media_' + wet, '{"k":1}');
    s.setItem('mci_om_coverimg_' + wet, 'data:image/png;base64,AAAA');
    pruneLocalBookCopies(s, { openDoc: book(0), keep: 0 });
    for (const d of [wet, other, 'UNNUMBERED-2vdxj3qspqwlnh8dmgpe']) expect(hasCopy(s, d)).toBe(true);
    expect(s.getItem('mci_om_media_' + wet)).toBe('{"k":1}');
    expect(s.getItem('mci_om_coverimg_' + wet)).toBe('data:image/png;base64,AAAA');
    expect(hasCopy(s, book(5))).toBe(false);
  });

  it('a copy edited after its confirmed save is not recorded as confirmed', () => {
    const s = quotaStore();
    savedBook(s, book(1), 0);
    const sent = localCopyFingerprint(s, book(1));
    s.setItem('mci_om_customs_' + book(1), '{"s9":[]}'); // typed during the save
    s.removeItem(SYNCED_PREFIX + book(1));
    markCopyConfirmed(s, book(1), sent);
    expect(s.getItem(SYNCED_PREFIX + book(1))).toBeNull();
  });

  it('a copy kept before this change is dropped only once the server copy matches it', async () => {
    const s = quotaStore();
    for (let i = 0; i < 9; i++) savedBook(s, book(i), i * 10);
    for (const i of [7, 8]) s.removeItem(SYNCED_PREFIX + book(i));
    const draftOf = (d: string) => JSON.parse(s.getItem('mci_om_draft_' + d)!);
    const fetchFn = vi.fn(async (url: string) => {
      const doc = decodeURIComponent(url.split('/').pop()!);
      const server = draftOf(doc);
      // The server has an older text for book 8: its local copy is newer and stays.
      if (doc === book(8)) server.fields = { s1: 'older on the server' };
      return { ok: true, json: async () => ({ draft: server }) } as Response;
    });
    await pruneLocalBookCopiesWithServer(s, { openDoc: book(0), fetchFn: fetchFn as unknown as typeof fetch });
    expect(hasCopy(s, book(7))).toBe(false);
    expect(hasCopy(s, book(8))).toBe(true);
  });
});

describe('a full browser recovers', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { dispatchEvent: () => true });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('the open book is kept by dropping older confirmed copies', () => {
    const s = quotaStore();
    for (let i = 0; i < 10; i++) savedBook(s, book(i), i * 10 + 10, 'y'.repeat(2000));
    s.limit = [...s.map].reduce((n, [k, v]) => n + k.length + v.length, 0) + 500; // full
    vi.stubGlobal('localStorage', s);
    const open = 'MCI-PS-9999997-OPENNOW-OMM-REV0';
    persistOmDraftLocal({
      documentNumber: open,
      ctx: { documentNumber: open, projectType: 'PS' },
      fields: { s1: 'z'.repeat(3000) },
      customSections: {},
      mediaMap: {},
      cover: { documentNumber: open },
      revisionRows: [],
      sectionOverrides: {},
      status: 'draft',
      savedAt: new Date().toISOString(),
    } as never);
    expect(JSON.parse(s.getItem('mci_om_draft_' + open)!).fields.s1).toHaveLength(3000);
    expect(s.getItem('mci_om_fields_' + open)).not.toBeNull();
    expect(hasCopy(s, book(0))).toBe(true);
  });
});

describe('user templates never lose their tables silently', () => {
  const table = { tables: [{ id: 't1', rows: [['Pump', 'P-1']] }], images: [], pdfs: [], hmiPlates: [], alerts: [] };
  beforeEach(() => {
    vi.stubGlobal('window', { dispatchEvent: () => true });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('saving into a full browser shows a plain error instead of storing it without tables', () => {
    const s = quotaStore(200);
    vi.stubGlobal('localStorage', s);
    expect(() =>
      saveUserTemplate({ name: 'Tables', division: 'PS', ownerEmail: 'w@example.com', fields: {}, customSections: {}, sectionOverrides: {}, mediaMap: { s3: table } as never })
    ).toThrow(USER_TEMPLATES_FULL_MESSAGE);
    expect(s.getItem('mci_carta_user_templates')).toBeNull();
  });

  it('templates from the server that do not fit are used in full, and the error is returned', async () => {
    const s = quotaStore(200);
    vi.stubGlobal('localStorage', s);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ templates: [{ id: 'user:tpl-tables', name: 'Tables', division: 'PS', snapshot: { fields: {}, customSections: {}, sectionOverrides: {}, mediaMap: { s3: table } } }] }),
      }))
    );
    const error = await refreshUserTemplatesFromServer();
    expect(error).toBe(USER_TEMPLATES_FULL_MESSAGE);
    expect(s.getItem('mci_carta_user_templates')).toBeNull();
    const tpl = getUserTemplate('user:tpl-tables');
    expect((tpl?.snapshot.mediaMap.s3 as typeof table).tables).toEqual(table.tables);
    // The picker's hint for that template says so.
    const [listed] = listUserTemplates('', 'PS');
    expect(listed.hint).toContain(USER_TEMPLATES_FULL_MESSAGE);
  });

  it('a template that fits once older book copies are dropped is stored whole', () => {
    const s = quotaStore();
    for (let i = 0; i < 9; i++) savedBook(s, book(i), i * 10, 'q'.repeat(1500));
    s.limit = [...s.map].reduce((n, [k, v]) => n + k.length + v.length, 0) + 100;
    vi.stubGlobal('localStorage', s);
    const row = saveUserTemplate({ name: 'Tables', division: 'PS', ownerEmail: 'w@example.com', fields: {}, customSections: {}, sectionOverrides: {}, mediaMap: { s3: table } as never });
    const stored = JSON.parse(s.getItem('mci_carta_user_templates')!);
    expect(stored.find((t: { id: string }) => t.id === row.id).snapshot.mediaMap.s3.tables).toEqual(table.tables);
  });
});

describe('File > Blank document (F12)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('clears the book in this browser only: no server write, and it is marked unsaved', async () => {
    const s = quotaStore();
    const doc = 'MCI-PS-9999997-BLANKTEST-OMM-REV0';
    s.setItem('mci_om_context', JSON.stringify({ documentNumber: doc, projectType: 'PS', psTemplateId: 'ps-goby' }));
    s.setItem('mci_om_fields_' + doc, JSON.stringify({ fields: { s1: 'OLD', s2: 'OLD' }, cover: { projectTitle: 'OLD TITLE' } }));
    // The only server call reads the saved book's template (blank-start takes identity from it).
    const fetchFn = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ draft: { ctx: { documentNumber: doc, projectType: 'PS', psTemplateId: 'ps-go-by' } } }),
    }));
    const confirm = vi.fn(() => true);
    const reload = vi.fn();
    vi.stubGlobal('localStorage', s);
    vi.stubGlobal('fetch', fetchFn);
    vi.stubGlobal('alert', vi.fn());
    vi.stubGlobal('window', { confirm, location: { reload } });
    expect(await startBlankOmSession('MCI-PS-9999997-BLANKTEST-OMM-REV0')).toBe(true);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const call = fetchFn.mock.calls[0] as unknown as [string, RequestInit | undefined];
    expect(call[0]).toBe('/api/drafts/' + encodeURIComponent(doc));
    expect(call[1]?.method ?? 'GET').toBe('GET');
    expect(blankFromIdentity((k) => s.getItem(k), doc)).toBeTruthy();
    expect(reload).toHaveBeenCalled();
    expect(String(confirm.mock.calls[0])).toMatch(/server stays as it is until you click Save Draft/);
    expect(JSON.parse(s.getItem('mci_om_draft_' + doc)!).fields).toEqual({ s1: '' });
    expect(isBlankUnsaved((k) => s.getItem(k), doc)).toBe(true);
    // The old book's side copy is not merged back into the blank when it opens.
    const opened = applyLocalDraftSidecars(doc, JSON.parse(s.getItem('mci_om_draft_' + doc)!));
    expect(opened!.fields).toEqual({ s1: '' });
    expect((opened!.cover as { projectTitle?: string }).projectTitle).toBe('');
  });

  it('cancelling the confirm changes nothing', async () => {
    const s = quotaStore();
    s.setItem('mci_om_context', JSON.stringify({ documentNumber: 'MCI-PS-9999997-B-OMM-REV0' }));
    vi.stubGlobal('localStorage', s);
    vi.stubGlobal('window', { confirm: () => false, location: { reload: vi.fn() } });
    expect(await startBlankOmSession('MCI-PS-9999997-BLANKTEST-OMM-REV0')).toBe(false);
    expect(s.map.size).toBe(1);
  });
});

describe('Dashboard bulk delete confirm (F11)', () => {
  it('says the books and their register entries are deleted, not only the Google Drive copy', () => {
    expect(draftsBulkDeletePrompt(5)).toBe(
      'Delete 5 draft(s)?\n\nThe books are deleted from Leviathan, with any Google Drive copy, and so are their register entries. ' +
        'Their document numbers can be used again. Cannot be undone.'
    );
  });
});

describe('a local copy put aside because its template differs', () => {
  const doc = 'MCI–PS-9999997–HELDCOPY–OMM–REV0.1';
  const draft = JSON.stringify({ documentNumber: doc, ctx: { psTemplateId: 'ps-wtp' }, fields: { s1: 'Foreign stock text' } });

  it('the download file is the exact held bytes, and the notice mark stays until download', () => {
    const s = quotaStore();
    s.setItem('mci_om_draft_' + doc, draft);
    s.setItem('mci_om_owed_server_save_' + doc, '1');
    const outcome = setAsideLocalCopy(s, doc, Date.parse('2026-12-01T18:00:00.000Z'));
    expect(outcome).toEqual({ stored: 'kept', held: expect.any(String) });
    if (!outcome) throw new Error('expected a set-aside');
    const raw = readHeldCopyRaw((k) => s.getItem(k), doc);
    expect(raw).toBe(outcome.held);
    expect(raw).toContain('Foreign stock text');
    const file = heldCopyFile(raw!, doc);
    expect(file.body).toBe(raw);
    expect(file.body).toBe(outcome.held);
    expect(file.type).toBe('application/json');
    expect(file.name).toMatch(/browser-copy\.json$/);
    // Dismiss does not use up the mark: a later open still sees it.
    expect(heldCopyNotice(s, doc)).toBe('kept');
    expect(heldCopyNotice(s, doc)).toBe('kept');
    expect(s.getItem('mci_om_draft_' + doc)).toBeNull();
    // After they have the file, the notice does not return. Nothing was applied onto the book.
    clearHeldCopyNotice(s, doc);
    expect(heldCopyNotice(s, doc)).toBeNull();
    expect(s.getItem('mci_om_draft_' + doc)).toBeNull();
    expect(readHeldCopyRaw((k) => s.getItem(k), doc)).toBe(raw);
  });

  it('when the copy cannot be stored, the result is failed and the notice is not "kept"', () => {
    const draftKey = 'mci_om_draft_' + doc;
    const heldKey = 'mci_om_held_copy_' + doc;
    const held = JSON.stringify({ documentNumber: doc, heldAt: new Date().toISOString(), keys: { 'mci_om_draft_': draft } });
    const otherKey = 'other';
    const otherVal = 'x'.repeat(40);
    const noticeKey = 'mci_om_held_notice_' + doc;
    const noticeVal = 'failed';
    // Room for the live copy, the filler, and the small failed-notice mark, but not for the held record.
    const limit = otherKey.length + otherVal.length + draftKey.length + draft.length + noticeKey.length + noticeVal.length + 16;
    expect(otherKey.length + otherVal.length + heldKey.length + held.length).toBeGreaterThan(limit);
    const s = quotaStore(limit);
    s.setItem(otherKey, otherVal);
    s.setItem(draftKey, draft);
    const outcome = setAsideLocalCopy(s, doc);
    expect(outcome).toEqual({ stored: 'failed', held: expect.any(String) });
    if (!outcome) throw new Error('expected a set-aside');
    expect(outcome.held).toContain('Foreign stock text');
    expect(s.getItem('mci_om_held_copy_' + doc)).toBeNull();
    expect(heldCopyNotice(s, doc)).toBe('failed');
    expect(heldCopyNotice(s, doc)).toBe('failed');
    // The live keys stay: nothing was stored, so they are not dropped.
    expect(s.getItem('mci_om_draft_' + doc)).toBe(draft);
    // The file they can still take this visit is the exact bytes that could not be stored.
    expect(heldCopyFile(outcome.held, doc).body).toBe(outcome.held);
    clearHeldCopyNotice(s, doc);
    expect(heldCopyNotice(s, doc)).toBeNull();
  });

  it('verify path: setItem succeeds but the read-back does not match, so it takes the failed path and keeps the live keys', () => {
    const draftKey = 'mci_om_draft_' + doc;
    const heldKey = 'mci_om_held_copy_' + doc;
    const inner = quotaStore();
    // A store that accepts the write and then returns different bytes for that key (a write that did not stick).
    const s = {
      getItem: (k: string) => (k === heldKey && inner.getItem(k) !== null ? '{"torn":' : inner.getItem(k)),
      setItem: (k: string, v: string) => inner.setItem(k, v),
      removeItem: (k: string) => inner.removeItem(k),
    };
    s.setItem(draftKey, draft);
    s.setItem('mci_om_owed_server_save_' + doc, '1');
    const outcome = setAsideLocalCopy(s, doc);
    expect(outcome).toEqual({ stored: 'failed', held: expect.any(String) });
    if (!outcome) throw new Error('expected a set-aside');
    expect(outcome.held).toContain('Foreign stock text');
    // The bad record is cleared, the live keys and the owed mark stay, and the notice does not say kept.
    expect(inner.getItem(heldKey)).toBeNull();
    expect(inner.getItem(draftKey)).toBe(draft);
    expect(inner.getItem('mci_om_owed_server_save_' + doc)).toBe('1');
    expect(heldCopyNotice(inner, doc)).toBe('failed');
    expect(heldCopyFile(outcome.held, doc).body).toBe(outcome.held);
  });

  it('verify path: a read-back that throws is also the failed path', () => {
    const draftKey = 'mci_om_draft_' + doc;
    const heldKey = 'mci_om_held_copy_' + doc;
    const inner = quotaStore();
    let armed = false;
    const s = {
      getItem: (k: string) => {
        if (armed && k === heldKey) throw new Error('SecurityError');
        return inner.getItem(k);
      },
      setItem: (k: string, v: string) => {
        inner.setItem(k, v);
        if (k === heldKey) armed = true;
      },
      removeItem: (k: string) => inner.removeItem(k),
    };
    s.setItem(draftKey, draft);
    const outcome = setAsideLocalCopy(s, doc);
    expect(outcome).toMatchObject({ stored: 'failed' });
    expect(inner.getItem(draftKey)).toBe(draft);
  });
});
