// Ribbon R0a: the one save command and its named results (spec rev5 §7). Save Draft, Ctrl+S, the
// Leave dialog, Save & Close and Copy to new number all go through it; Rename / Revise keep the
// three-way type (saved / failed / none), and a held or browser-only save now counts as failed.
import { describe, expect, it, vi } from 'vitest';
import {closeActionFor,
  copyActionFor,
  clearsDirty,
  createEditRevision,
  FAILED_MESSAGES,
  clearOwedServerSave,
  hasOwedServerSave,
  LEGACY_PENDING_SERVER_SAVE_KEY,
  markOwedServerSave,
  owedServerSaveKey,
  leaveActionFor,
  MISSING_ON_SERVER_MESSAGE,
  resultFromServerReply,
  runSaveCommand,
  saveResultReason,
  type SaveResult,
  stampAfterDraftsConflict,
} from '@/lib/om-save-command';
import {
  createSaveNowResponder,
  OPEN_BOOK_SAVE_FAILED_MESSAGE,
  OPEN_BOOK_SAVE_HELD_MESSAGE,
  openBookSaveError,
  requestOpenBookSave,
  requestSave,
  toOpenBookSave,
} from '@/lib/om-open-book-save';
import { HELD_SAVE_MESSAGE, markMissingOnServer } from '@/lib/om-held-save';

const ALL: SaveResult[] = [
  { kind: 'saved', drive: false },
  { kind: 'saved', drive: true },
  { kind: 'saved-text-only' },
  { kind: 'browser-only', reason: 'Server said 500.' },
  { kind: 'held' },
  { kind: 'needs-sign-in' },
  { kind: 'failed', reason: 'no-context' },
  { kind: 'failed', reason: 'busy' },
  { kind: 'failed', reason: 'missing-on-server' },
  { kind: 'failed', reason: 'timeout' },
  { kind: 'failed', reason: 'error' },
  { kind: 'none' },
];

describe('the server reply as a named result', () => {
  it('saved needs HTTP OK and data.ok; Drive is reported', () => {
    expect(resultFromServerReply({ ok: true, status: 200, data: { ok: true } })).toEqual({ kind: 'saved', drive: false });
    expect(resultFromServerReply({ ok: true, status: 200, data: { ok: true, source: 'drive' } })).toEqual({ kind: 'saved', drive: true });
    expect(resultFromServerReply({ ok: true, status: 200, data: { ok: true, source: 'both' } })).toEqual({ kind: 'saved', drive: true });
  });

  it('an HTTP-OK reply with data.ok false is browser-only (it used to count as saved)', () => {
    expect(resultFromServerReply({ ok: true, status: 200, data: { ok: false } })).toEqual({ kind: 'browser-only', reason: 'Server said 200.' });
    expect(resultFromServerReply({ ok: true, status: 200, data: {} }).kind).toBe('browser-only');
  });

  it('HTTP errors are browser-only with the server reason, or the status', () => {
    expect(resultFromServerReply({ ok: false, status: 500, data: { error: 'Database down' } })).toEqual({ kind: 'browser-only', reason: 'Database down' });
    expect(resultFromServerReply({ ok: false, status: 503, data: {} })).toEqual({ kind: 'browser-only', reason: 'Server said 503.' });
    expect(resultFromServerReply({ ok: false, status: 0, data: {} })).toEqual({ kind: 'browser-only', reason: 'The server did not keep this book.' });
  });

  it('the text-only retry that succeeded is saved-text-only', () => {
    expect(resultFromServerReply({ ok: true, status: 200, data: { ok: true }, textOnly: true })).toEqual({ kind: 'saved-text-only' });
  });
});

describe('runSaveCommand: the checks on every save path', () => {
  const deps = (o: { ctx?: boolean; missing?: boolean; held?: boolean } = {}) => {
    const persistLocal = vi.fn();
    const markPending = vi.fn();
    const post = vi.fn(async (): Promise<SaveResult> => ({ kind: 'saved', drive: false }));
    return {
      persistLocal,
      markPending,
      post,
      d: { hasContext: () => o.ctx ?? true, isMissing: () => !!o.missing, isHeld: () => !!o.held, persistLocal, post, markPending },
    };
  };

  it('no manual loaded: failed no-context, nothing saved', async () => {
    const t = deps({ ctx: false });
    expect(await runSaveCommand(t.d)).toEqual({ kind: 'failed', reason: 'no-context' });
    expect(t.post).not.toHaveBeenCalled();
    expect(t.persistLocal).not.toHaveBeenCalled();
  });

  it('missing on the server: keeps the work in this browser (forced, AutoSave off too), then failed missing-on-server', async () => {
    const t = deps({ missing: true });
    expect(await runSaveCommand(t.d)).toEqual({ kind: 'failed', reason: 'missing-on-server' });
    expect(t.persistLocal).toHaveBeenCalledWith(true);
    expect(t.post).not.toHaveBeenCalled();
  });

  it('server hold on: kept in this browser, held, no server save; the save stays owed (M1)', async () => {
    const t = deps({ held: true });
    expect(await runSaveCommand(t.d)).toEqual({ kind: 'held' });
    expect(t.persistLocal).toHaveBeenCalledWith(true);
    expect(t.markPending).toHaveBeenCalledTimes(1);
    expect(t.post).not.toHaveBeenCalled();
  });

  it('missing and held together: missing wins (no owed save, so nothing brings the book back)', async () => {
    const t = deps({ missing: true, held: true });
    expect(await runSaveCommand(t.d)).toEqual({ kind: 'failed', reason: 'missing-on-server' });
    expect(t.persistLocal).toHaveBeenCalledTimes(1);
    expect(t.persistLocal).toHaveBeenCalledWith(true);
    expect(t.markPending).not.toHaveBeenCalled();
    expect(t.post).not.toHaveBeenCalled();
  });

  it('a save that runs (not held) leaves no owed save', async () => {
    const t = deps();
    await runSaveCommand(t.d);
    expect(t.markPending).not.toHaveBeenCalled();
  });

  it('otherwise the server save runs and its result is returned', async () => {
    const t = deps();
    t.post.mockResolvedValueOnce({ kind: 'browser-only', reason: 'x' });
    expect(await runSaveCommand(t.d)).toEqual({ kind: 'browser-only', reason: 'x' });
    expect(t.persistLocal).not.toHaveBeenCalled();
  });

  it('another save was running (busy): this one is kept in this browser, forced (AutoSave off too)', async () => {
    const t = deps();
    t.post.mockResolvedValueOnce({ kind: 'failed', reason: 'busy' });
    expect(await runSaveCommand(t.d)).toEqual({ kind: 'failed', reason: 'busy' });
    expect(t.persistLocal).toHaveBeenCalledTimes(1);
    expect(t.persistLocal).toHaveBeenCalledWith(true);
  });
});

describe('requestSave: one command for every caller', () => {
  it("'none' when no builder is open", async () => {
    expect(await requestSave({ target: new EventTarget() })).toEqual({ kind: 'none' });
  });

  it('passes the builder’s named result through, and keeps the 15 s backstop as failed timeout', async () => {
    for (const r of ALL.filter((x) => x.kind !== 'none')) {
      const target = new EventTarget();
      target.addEventListener('mci-om-save-draft-now', (e) => {
        e.preventDefault();
        (e as CustomEvent<{ done: (r: SaveResult) => void }>).detail.done(r);
      });
      expect(await requestSave({ target })).toEqual(r);
    }
    const silent = new EventTarget();
    silent.addEventListener('mci-om-save-draft-now', (e) => e.preventDefault());
    expect(await requestSave({ target: silent, timeoutMs: 20 })).toEqual({ kind: 'failed', reason: 'timeout' });
  });

  it('Rename / Revise still get saved / failed / none; only a server save counts as saved', async () => {
    const coarse = Object.fromEntries(ALL.map((r) => [r.kind + ('reason' in r ? ':' + r.reason : '') + ('drive' in r ? ':' + r.drive : ''), toOpenBookSave(r)]));
    expect(coarse).toEqual({
      'saved:false': 'saved',
      'saved:true': 'saved',
      'saved-text-only': 'saved',
      'browser-only:Server said 500.': 'failed',
      held: 'failed',
      'needs-sign-in': 'failed',
      'failed:no-context': 'failed',
      'failed:busy': 'failed',
      'failed:missing-on-server': 'failed',
      'failed:timeout': 'failed',
      'failed:error': 'failed',
      none: 'none',
    });
    const target = new EventTarget();
    target.addEventListener('mci-om-save-draft-now', (e) => {
      e.preventDefault();
      (e as CustomEvent<{ done: (r: SaveResult) => void }>).detail.done({ kind: 'held' });
    });
    expect(await requestOpenBookSave({ target })).toBe('failed');
  });

  it('a save already running is waited for, then the command saves again and reports its result', async () => {
    vi.useFakeTimers();
    try {
      let busy = true;
      const save = vi.fn(async (): Promise<SaveResult> => ({ kind: 'saved-text-only' }));
      const target = new EventTarget();
      const r = createSaveNowResponder(() => busy, save);
      target.addEventListener('mci-om-save-draft-now', r.onSaveNow);
      const pending = requestSave({ target });
      await vi.advanceTimersByTimeAsync(1000);
      expect(save).not.toHaveBeenCalled();
      busy = false;
      await vi.advanceTimersByTimeAsync(500);
      expect(save).toHaveBeenCalledTimes(1);
      expect(await pending).toEqual({ kind: 'saved-text-only' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('a save that never stops running gives up as failed busy', async () => {
    vi.useFakeTimers();
    try {
      const target = new EventTarget();
      const r = createSaveNowResponder(() => true, async () => ({ kind: 'saved', drive: false }));
      target.addEventListener('mci-om-save-draft-now', r.onSaveNow);
      const pending = requestSave({ target, timeoutMs: 60000 });
      await vi.advanceTimersByTimeAsync(11000);
      expect(await pending).toEqual({ kind: 'failed', reason: 'busy' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('M2: giving up on a busy save keeps the work in this browser (onGaveUp), once', async () => {
    vi.useFakeTimers();
    try {
      const target = new EventTarget();
      const gaveUp = vi.fn();
      const r = createSaveNowResponder(() => true, async () => ({ kind: 'saved', drive: false }), gaveUp);
      target.addEventListener('mci-om-save-draft-now', r.onSaveNow);
      const pending = requestSave({ target, timeoutMs: 60000 });
      await vi.advanceTimersByTimeAsync(9000);
      expect(gaveUp).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(2000);
      expect(await pending).toEqual({ kind: 'failed', reason: 'busy' });
      expect(gaveUp).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('a save that throws is reported as failed error, not "isn\'t loaded yet"', async () => {
    const target = new EventTarget();
    const r = createSaveNowResponder(
      () => false,
      async () => {
        throw new Error('boom');
      }
    );
    target.addEventListener('mci-om-save-draft-now', r.onSaveNow);
    expect(await requestSave({ target })).toEqual({ kind: 'failed', reason: 'error' });
  });
});

describe("M1': a held save stays owed to the server for that book, one key per book", () => {
  const A = 'MCI-PS-9999997-A-OMM-REV0';
  const B = 'MCI-PS-9999997-B-OMM-REV0';
  const memStore = () => {
    const m = new Map<string, string>();
    return {
      m,
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
    };
  };

  it('owed only for the same, non-empty book number', () => {
    const store = memStore();
    markOwedServerSave(A, store, 100);
    expect(hasOwedServerSave(A, store.getItem)).toBe(true);
    expect(hasOwedServerSave(' ' + A + ' ', store.getItem)).toBe(true);
    expect(hasOwedServerSave(B, store.getItem)).toBe(false);
    expect(hasOwedServerSave('', store.getItem)).toBe(false);
    markOwedServerSave('  ', store, 100);
    expect(store.m.size).toBe(1);
  });

  it('T15b: a held save on book B does not drop the save owed for book A', () => {
    const store = memStore();
    markOwedServerSave(A, store, 100);
    markOwedServerSave(B, store, 200);
    expect(hasOwedServerSave(A, store.getItem)).toBe(true);
    expect(hasOwedServerSave(B, store.getItem)).toBe(true);
    // B's save lands: only B is paid.
    clearOwedServerSave(B, store, 300);
    expect(hasOwedServerSave(A, store.getItem)).toBe(true);
    expect(hasOwedServerSave(B, store.getItem)).toBe(false);
  });

  it('T15c: kept in localStorage (shared by tabs), not in the per-tab sessionStorage', () => {
    expect(owedServerSaveKey(A)).toBe('mci_om_owed_server_save_' + A);
    expect(owedServerSaveKey(A)).not.toBe(LEGACY_PENDING_SERVER_SAVE_KEY);
  });

  it('cleared only by a save that took its copy at or after the mark', () => {
    const store = memStore();
    markOwedServerSave(A, store, 500);
    clearOwedServerSave(A, store, 400);
    expect(hasOwedServerSave(A, store.getItem)).toBe(true);
    clearOwedServerSave(A, store, 500);
    expect(hasOwedServerSave(A, store.getItem)).toBe(false);
    // Nothing owed: nothing to clear, nothing written.
    clearOwedServerSave(A, store, 600);
    expect(store.m.size).toBe(0);
    // An unreadable mark is cleared by any landed save.
    store.setItem(owedServerSaveKey(A), 'x');
    clearOwedServerSave(A, store, 0);
    expect(store.m.size).toBe(0);
  });

  it('the old per-tab value still counts for the book it names', () => {
    const legacy = new Map<string, string>([[LEGACY_PENDING_SERVER_SAVE_KEY, A]]);
    const readLegacy = (k: string) => legacy.get(k) ?? null;
    expect(hasOwedServerSave(A, () => null, readLegacy)).toBe(true);
    expect(hasOwedServerSave(B, () => null, readLegacy)).toBe(false);
    expect(hasOwedServerSave(A, () => null)).toBe(false);
  });
});

describe('M2: unsaved flag by edit revision', () => {
  const SAVED: SaveResult = { kind: 'saved', drive: false };
  it('a save clears the flag only when no edit came after it took its copy', () => {
    const d = createEditRevision();
    d.edit();
    d.saveStarted();
    expect(d.clears(SAVED)).toBe(true);
    d.edit();
    d.saveStarted();
    d.edit(); // typed while the save is running
    expect(d.clears(SAVED)).toBe(false);
    expect(d.clears({ kind: 'saved-text-only' })).toBe(false);
    d.saveStarted();
    expect(d.clears({ kind: 'saved-text-only' })).toBe(true);
  });
  it('only server saves clear, and never before any save started', () => {
    const d = createEditRevision();
    d.edit();
    expect(d.clears(SAVED)).toBe(false);
    d.saveStarted();
    for (const r of ALL) expect(d.clears(r)).toBe(clearsDirty(r));
  });
});

describe('S1: Rename / Revise reasons after the open book\'s save', () => {
  it('held says why (Save Draft is held too); other failures keep the Save Draft advice; saved / none stop nothing', () => {
    expect(openBookSaveError({ kind: 'held' })).toBe(OPEN_BOOK_SAVE_HELD_MESSAGE);
    expect(OPEN_BOOK_SAVE_HELD_MESSAGE).not.toContain('Save Draft');
    expect(openBookSaveError({ kind: 'browser-only', reason: 'x' })).toBe(OPEN_BOOK_SAVE_FAILED_MESSAGE);
    expect(openBookSaveError({ kind: 'failed', reason: 'timeout' })).toBe(OPEN_BOOK_SAVE_FAILED_MESSAGE);
    expect(openBookSaveError({ kind: 'saved', drive: false })).toBe('');
    expect(openBookSaveError({ kind: 'saved-text-only' })).toBe('');
    expect(openBookSaveError({ kind: 'none' })).toBe('');
  });
});

describe('what each caller does with the result (spec §7 table)', () => {
  it('reasons in plain words', () => {
    expect(saveResultReason({ kind: 'failed', reason: 'missing-on-server' })).toBe(
      'This manual no longer exists on the server. Your latest work is saved in this browser. Export a working copy to keep it on your computer.'
    );
    expect(FAILED_MESSAGES).toEqual({
      'no-context': "The manual isn't loaded yet. Reload and try again.",
      busy: 'A save is already running. Wait for it to finish.',
      'missing-on-server': MISSING_ON_SERVER_MESSAGE,
      timeout: 'Saving took too long. Your work is kept in this browser. Try again.',
      error: 'The save stopped with an error. Your work is kept in this browser. Try again.',
    });
    expect(saveResultReason({ kind: 'held' })).toBe(HELD_SAVE_MESSAGE);
    expect(saveResultReason({ kind: 'browser-only', reason: 'Server said 500.' })).toBe('Saved in this browser only. Server said 500.');
    expect(saveResultReason({ kind: 'none' })).toBe("The manual isn't ready yet. Try again.");
  });

  it('unsaved changes clear only when the server has the manual', () => {
    expect(ALL.filter(clearsDirty).map((r) => r.kind)).toEqual(['saved', 'saved', 'saved-text-only']);
  });

  it('Save & Close closes on saved, asks on saved-text-only, does nothing on sign-in, stays with the reason otherwise', () => {
    expect(closeActionFor({ kind: 'saved', drive: false })).toEqual({ kind: 'close' });
    expect(closeActionFor({ kind: 'saved-text-only' })).toEqual({
      kind: 'ask',
      question:
        'All pictures, HMI plates and the cover image are only in this browser. The manual shows them here, but not on the server or other computers until it saves in full. Close anyway?',
    });
    expect(closeActionFor({ kind: 'needs-sign-in' })).toEqual({ kind: 'nothing' });
    expect(closeActionFor({ kind: 'failed', reason: 'timeout' })).toEqual({
      kind: 'stay',
      failed: true,
      message: 'Save failed · Retry. Saving took too long. Your work is kept in this browser. Try again.',
    });
    expect(closeActionFor({ kind: 'browser-only', reason: 'Server said 500.' })).toEqual({ kind: 'stay', failed: false, message: 'Saved in this browser only. Server said 500.' });
    expect(closeActionFor({ kind: 'held' })).toEqual({ kind: 'stay', failed: false, message: HELD_SAVE_MESSAGE });
    expect(closeActionFor({ kind: 'none' })).toEqual({ kind: 'stay', failed: false, message: "The manual isn't ready yet. Try again." });
  });

  it('Leave dialog: leaves on saved or nothing open; otherwise stays with the reason ending "Leave anyway?"; Export only when missing', () => {
    expect(leaveActionFor({ kind: 'saved', drive: true })).toEqual({ kind: 'leave' });
    expect(leaveActionFor({ kind: 'none' })).toEqual({ kind: 'leave' });
    expect(leaveActionFor({ kind: 'needs-sign-in' })).toEqual({ kind: 'nothing' });
    expect(leaveActionFor({ kind: 'saved-text-only' })).toMatchObject({ kind: 'stay', offerExport: false });
    expect((leaveActionFor({ kind: 'saved-text-only' }) as { message: string }).message).toMatch(/until it saves in full\. Leave anyway\?$/);
    expect(leaveActionFor({ kind: 'failed', reason: 'busy' })).toEqual({
      kind: 'stay',
      offerExport: false,
      message: 'A save is already running. Wait for it to finish. Leave anyway?',
    });
    expect(leaveActionFor({ kind: 'failed', reason: 'missing-on-server' })).toEqual({
      kind: 'stay',
      offerExport: true,
      message: MISSING_ON_SERVER_MESSAGE + ' Leave anyway?',
    });
    for (const r of ALL) if (!(r.kind === 'failed' && r.reason === 'missing-on-server')) expect(leaveActionFor(r)).not.toMatchObject({ offerExport: true });
  });

  it('Copy goes ahead only on saved; asks on saved-text-only; every other result stops with its reason', () => {
    expect(copyActionFor({ kind: 'saved', drive: false })).toEqual({ kind: 'copy' });
    expect(copyActionFor({ kind: 'saved-text-only' })).toEqual({
      kind: 'ask',
      question:
        'All pictures, HMI plates and the cover image are only in this browser. The copy shows them here, but not on the server or other computers until it saves in full. Copy anyway?',
    });
    for (const r of ALL.filter((x) => x.kind !== 'saved' && x.kind !== 'saved-text-only')) {
      const a = copyActionFor(r);
      expect(a.kind).toBe('stop');
      expect((a as { message: string }).message.startsWith('This book did not save. No copy was made. ')).toBe(true);
    }
    expect(copyActionFor({ kind: 'held' })).toEqual({ kind: 'stop', message: 'This book did not save. No copy was made. ' + HELD_SAVE_MESSAGE });
  });
});

describe('missing on the server mid-session (hold poll)', () => {
  it('keeps the work in this browser (forced) before the manual is marked missing', () => {
    const calls: string[] = [];
    markMissingOnServer('MCI-TRT-9999997-X-OMM-REV0', {
      persistLocal: (force) => calls.push('persist ' + force),
      markMissing: (doc) => calls.push('missing ' + doc),
    });
    expect(calls).toEqual(['persist true', 'missing MCI-TRT-9999997-X-OMM-REV0']);
  });
});

describe('owed save marks carry who was signed in (PR #79 r5 S2)', () => {
  const mem = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
  };
  it('writes {at, by} with an email (lower case), a bare ms value without one', async () => {
    const { markOwedServerSave, owedServerSaveKey, readOwedMark } = await import('@/lib/om-save-command');
    const s = mem();
    markOwedServerSave('D-1', s, 5, ' A@B.com ');
    const { owedOwnerTag } = await import('@/lib/om-save-command');
    // r6 nit: a hash of the email (lower case, trimmed), not the address.
    expect(JSON.parse(s.getItem(owedServerSaveKey('D-1'))!)).toEqual({ at: 5, by: owedOwnerTag('a@b.com') });
    expect(s.getItem(owedServerSaveKey('D-1'))).not.toContain('b.com');
    expect(owedOwnerTag(' A@B.com ')).toBe(owedOwnerTag('a@b.com'));
    expect(owedOwnerTag('a@b.com')).not.toBe(owedOwnerTag('c@b.com'));
    markOwedServerSave('D-2', s, 6, '');
    expect(s.getItem(owedServerSaveKey('D-2'))).toBe('6');
    expect(readOwedMark('7')).toEqual({ at: 7, by: '' });
    expect(readOwedMark('{bad')).toEqual({ at: NaN, by: '' });
  });
  it('hasOwedServerSave: any mark without an owner given; with one, only theirs or an unowned mark', async () => {
    const { hasOwedServerSave, markOwedServerSave } = await import('@/lib/om-save-command');
    const s = mem();
    markOwedServerSave('D-1', s, 5, 'a@b.com');
    const read = (k: string) => s.getItem(k);
    expect(hasOwedServerSave('D-1', read)).toBe(true);
    expect(hasOwedServerSave('D-1', read, undefined, 'A@b.com')).toBe(true);
    expect(hasOwedServerSave('D-1', read, undefined, 'c@d.com')).toBe(false);
    expect(hasOwedServerSave('D-1', read, undefined, '')).toBe(false);
    markOwedServerSave('D-1', s, 5);
    expect(hasOwedServerSave('D-1', read, undefined, 'c@d.com')).toBe(true);
  });
  it("clearOwedServerSave leaves another person's mark, and keeps the copy-time rule for its own", async () => {
    const { clearOwedServerSave, markOwedServerSave, owedServerSaveKey } = await import('@/lib/om-save-command');
    const s = mem();
    markOwedServerSave('D-1', s, 5, 'a@b.com');
    clearOwedServerSave('D-1', s, 10, 'c@d.com');
    expect(s.getItem(owedServerSaveKey('D-1'))).not.toBeNull();
    clearOwedServerSave('D-1', s, 4, 'a@b.com');
    expect(s.getItem(owedServerSaveKey('D-1'))).not.toBeNull();
    clearOwedServerSave('D-1', s, 5, 'a@b.com');
    expect(s.getItem(owedServerSaveKey('D-1'))).toBeNull();
    markOwedServerSave('D-2', s, 5, 'a@b.com');
    clearOwedServerSave('D-2', s, 10);
    expect(s.getItem(owedServerSaveKey('D-2'))).toBeNull();
  });
});

describe('clearOwedServerSave with a carried mark (PR #79 r6 M1)', () => {
  const mem2 = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
  };
  it("clears another person's mark only when the landed save carried exactly that mark, and took its copy after it", async () => {
    const { clearOwedServerSave, markOwedServerSave, owedServerSaveKey } = await import('@/lib/om-save-command');
    const s = mem2();
    markOwedServerSave('D', s, 10, 'a@x.com');
    const raw = s.getItem(owedServerSaveKey('D'));
    clearOwedServerSave('D', s, 20, 'b@x.com');
    expect(s.getItem(owedServerSaveKey('D'))).toBe(raw);
    clearOwedServerSave('D', s, 20, 'b@x.com', '{"at":9,"by":"other"}');
    expect(s.getItem(owedServerSaveKey('D'))).toBe(raw);
    clearOwedServerSave('D', s, 5, 'b@x.com', raw);
    expect(s.getItem(owedServerSaveKey('D'))).toBe(raw);
    clearOwedServerSave('D', s, 20, 'b@x.com', raw);
    expect(s.getItem(owedServerSaveKey('D'))).toBeNull();
  });
  it('a mark with the plain email (written before r6) is still its owner\'s', async () => {
    const { clearOwedServerSave, hasOwedServerSave, owedServerSaveKey } = await import('@/lib/om-save-command');
    const s = mem2();
    s.setItem(owedServerSaveKey('D'), JSON.stringify({ at: 1, by: 'a@x.com' }));
    expect(hasOwedServerSave('D', s.getItem, undefined, 'A@x.com')).toBe(true);
    expect(hasOwedServerSave('D', s.getItem, undefined, 'b@x.com')).toBe(false);
    clearOwedServerSave('D', s, 2, 'a@x.com');
    expect(s.getItem(owedServerSaveKey('D'))).toBeNull();
  });
});

describe('the owed mark a local copy carries (PR #79 r6 M1)', () => {
  const mem3 = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
  };
  it('counts only when the record names the current mark and the same copy (savedAt)', async () => {
    const { markOwedServerSave, owedServerSaveKey, recordOwedCarried, owedCarriedByLocalCopy } = await import('@/lib/om-save-command');
    const s = mem3();
    markOwedServerSave('D', s, 10, 'a@x.com');
    const raw = s.getItem(owedServerSaveKey('D'))!;
    expect(owedCarriedByLocalCopy('D', s.getItem, 'T1')).toBeNull();
    recordOwedCarried('D', s, raw, 'T1');
    expect(owedCarriedByLocalCopy('D', s.getItem, 'T1')).toBe(raw);
    expect(owedCarriedByLocalCopy('D', s.getItem, 'T2')).toBeNull();
    expect(owedCarriedByLocalCopy('D', s.getItem, undefined)).toBeNull();
    markOwedServerSave('D', s, 11, 'a@x.com');
    expect(owedCarriedByLocalCopy('D', s.getItem, 'T1')).toBeNull();
    recordOwedCarried('D', s, null, 'T3');
    expect(owedCarriedByLocalCopy('D', s.getItem, 'T3')).toBeNull();
    s.removeItem(owedServerSaveKey('D'));
    recordOwedCarried('D', s, raw, 'T4');
    expect(owedCarriedByLocalCopy('D', s.getItem, 'T4')).toBeNull();
  });

  it('a copy kept without held work drops the record, even one kept at the same savedAt', async () => {
    const { markOwedServerSave, owedServerSaveKey, recordOwedCarried, owedCarriedByLocalCopy, OWED_CARRIED_PREFIX } = await import('@/lib/om-save-command');
    const s = mem3();
    markOwedServerSave('D', s, 10, 'a@x.com');
    const raw = s.getItem(owedServerSaveKey('D'))!;
    recordOwedCarried('D', s, raw, 'T5');
    expect(owedCarriedByLocalCopy('D', s.getItem, 'T5')).toBe(raw);
    // Another builder (one that loaded the server copy) keeps its copy here in the same millisecond.
    recordOwedCarried('D', s, null, 'T5');
    expect(s.getItem(OWED_CARRIED_PREFIX + 'D')).toBeNull();
    expect(owedCarriedByLocalCopy('D', s.getItem, 'T5')).toBeNull();
  });
});

describe('owed save messages ask only for what can be done (PR #79 r7)', () => {
  it('the open-here message asks for Save Draft here and promises nothing about another person', async () => {
    const m = await import('@/lib/om-save-command');
    expect(m.OWED_SAVE_OPEN_HERE_MESSAGE).toBe('This book still has a save waiting for the server. Click Save Draft, then try again.');
    expect(m.OWED_SAVE_OPEN_HERE_MESSAGE).not.toMatch(/sign in|someone else|Open it/i);
    expect(m.OWED_SAVE_WAITING_MESSAGE).toBe('This book has a save waiting for the server. Open it and click Save Draft so it saves first.');
  });
});


describe('stampAfterDraftsConflict (AutoSave must not retry 409)', () => {
  it('adopts the stamp on 409 so silent AutoSave skips the same payload', () => {
    expect(stampAfterDraftsConflict(409, 'stamp-a', '')).toBe('stamp-a');
    expect(stampAfterDraftsConflict(409, 'stamp-a', 'older')).toBe('stamp-a');
  });
  it('leaves the previous stamp alone on non-409 (5xx stays retryable)', () => {
    expect(stampAfterDraftsConflict(500, 'stamp-a', 'prev')).toBe('prev');
    expect(stampAfterDraftsConflict(503, 'stamp-a', '')).toBe('');
    expect(stampAfterDraftsConflict(200, 'stamp-a', 'prev')).toBe('prev');
  });
});
