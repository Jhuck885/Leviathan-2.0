import { describe, it, expect, vi, afterEach } from 'vitest';
import { uploadPdfAndScheduleSave, DRAFT_SAVE_EVENT } from '@/lib/pdf-blob-client';
import {
  createDraftSaveRequestHandler,
  HELD_SAVE_MESSAGE,
  holdPollOutcome,
  pendingSignInSave,
  serverSaveBlocked,
} from '@/lib/om-held-save';
import { createSaveNowResponder, requestOpenBookSave } from '@/lib/om-open-book-save';

afterEach(() => vi.unstubAllGlobals());

/** The builder's wiring: window 'mci-om-save-draft' -> handler -> postDraft (a POST /api/drafts). */
function builderWithHold(held: { value: boolean }) {
  const win = new EventTarget();
  const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ ok: true }) }));
  const status: string[] = [];
  const local = vi.fn();
  vi.stubGlobal('window', Object.assign(win, { setTimeout: (fn: () => void) => (fn(), 0) }));
  vi.stubGlobal('fetch', fetchMock);
  const handler = createDraftSaveRequestHandler({
    isHeld: () => held.value,
    isBusy: () => false,
    save: () => void fetch('/api/drafts', { method: 'POST', body: '{}' }),
    onHeld: () => {
      local();
      status.push(HELD_SAVE_MESSAGE);
    },
    onGaveUp: () => status.push('gave up'),
    later: (fn) => fn(),
  });
  win.addEventListener(DRAFT_SAVE_EVENT, handler);
  return { fetchMock, status, local };
}

const pdf = () => ({ name: 'pack.pdf' }) as unknown as File;
const upload = async () => ({ kind: 'blob' }) as never;

describe('PDF upload while AutoSave is paused for the server', () => {
  it('does not POST /api/drafts; the change stays in this browser and the status says so', async () => {
    const held = { value: true };
    const b = builderWithHold(held);
    await uploadPdfAndScheduleSave(pdf(), { upload });
    expect(b.fetchMock).not.toHaveBeenCalled();
    expect(b.local).toHaveBeenCalledTimes(1);
    expect(b.status).toEqual(['Saved in this browser; AutoSave paused.']);
  });

  it('saves to the server as before once the server has confirmed the manual', async () => {
    const held = { value: false };
    const b = builderWithHold(held);
    await uploadPdfAndScheduleSave(pdf(), { upload });
    expect(b.fetchMock).toHaveBeenCalledTimes(1);
    expect(b.fetchMock).toHaveBeenCalledWith('/api/drafts', expect.objectContaining({ method: 'POST' }));
    expect(b.local).not.toHaveBeenCalled();
  });

  it('a save already running is still retried, and the hold wins if it starts meanwhile', () => {
    let busy = true;
    const held = { value: false };
    const save = vi.fn();
    const onHeld = vi.fn();
    const queue: (() => void)[] = [];
    const h = createDraftSaveRequestHandler({ isHeld: () => held.value, isBusy: () => busy, save, onHeld, onGaveUp: vi.fn(), later: (fn) => queue.push(fn) });
    h();
    held.value = true;
    busy = false;
    queue.shift()!();
    expect(save).not.toHaveBeenCalled();
    expect(onHeld).toHaveBeenCalledTimes(1);
  });
});

/**
 * The builder after a paused open: the poller's decision, then every save path. Each path ends in
 * postDraft, which starts with the serverSaveBlocked check (OmBuilder.tsx), then POSTs /api/drafts.
 */
function pausedBuilder(doc: string) {
  const state = { held: true, missing: '', reloaded: false };
  const posts: string[] = [];
  const postDraft = async () => {
    if (serverSaveBlocked(state.missing)) return false;
    posts.push(doc);
    return true;
  };
  const poll = (status: number, known: boolean) => {
    const outcome = holdPollOutcome(status, known);
    if (outcome === 'reload') state.reloaded = true;
    else if (outcome === 'missing') {
      state.missing = doc;
      state.held = false;
    } else if (outcome === 'release') state.held = false;
  };
  // The saves gated only by the hold before this fix: the AutoSave timer, the AutoSave toggle,
  // the pending sign-in save, the save after a PDF upload or 'Save figure', and Rename/Revise/Copy.
  const everySave = async () => {
    if (!state.held) await postDraft(); // AutoSave timer (10 s) and the toggle
    if (pendingSignInSave({ pending: doc, documentNumber: doc, held: state.held }) === 'save') await postDraft();
    createDraftSaveRequestHandler({
      isHeld: () => state.held,
      isBusy: () => false,
      save: () => void postDraft(),
      onHeld: () => {},
      onGaveUp: () => {},
      later: (fn) => fn(),
    })();
    const target = new EventTarget();
    const r = createSaveNowResponder(() => false, postDraft);
    target.addEventListener('mci-om-save-draft-now', r.onSaveNow);
    return requestOpenBookSave({ target, timeoutMs: 50 });
  };
  return { state, posts, poll, everySave, postDraft };
}

describe('paused open, then the server answers 404 for a known book', () => {
  it('shows the book as missing and no save path POSTs /api/drafts afterwards', async () => {
    const b = pausedBuilder('9999997-TEST');
    expect(await b.everySave()).toBe('saved'); // Rename/Revise save-now is not held while paused (as before)
    b.posts.length = 0;
    b.poll(503, false);
    expect(b.state.held).toBe(true);
    b.poll(404, true);
    expect(b.state).toMatchObject({ held: false, missing: '9999997-TEST' });
    expect(await b.everySave()).toBe('failed');
    expect(await b.postDraft()).toBe(false); // Save Draft
    expect(b.posts).toEqual([]);
  });

  it('a 404 for a book never saved resumes AutoSave and saves as before; 200 reloads', async () => {
    const b = pausedBuilder('9999997-NEW');
    b.poll(404, false);
    expect(b.state).toMatchObject({ held: false, missing: '' });
    await b.everySave();
    expect(b.posts.length).toBeGreaterThan(0);
    const c = pausedBuilder('9999997-OK');
    c.poll(200, true);
    expect(c.state).toMatchObject({ reloaded: true, held: true });
  });

  it('holdPollOutcome: 200 reload, known 404 missing, other 404 release, anything else keep', () => {
    expect(holdPollOutcome(200, false)).toBe('reload');
    expect(holdPollOutcome(404, true)).toBe('missing');
    expect(holdPollOutcome(404, false)).toBe('release');
    for (const s of [401, 500, 503, 302]) expect(holdPollOutcome(s, true)).toBe('keep');
    expect(serverSaveBlocked('')).toBe(false);
    expect(serverSaveBlocked('9999997-X')).toBe(true);
  });
});

describe('the save left pending at sign-in', () => {
  it('waits while paused, saves once confirmed, and ignores another number or none', () => {
    expect(pendingSignInSave({ pending: 'A', documentNumber: 'A', held: true })).toBe('hold');
    expect(pendingSignInSave({ pending: 'A', documentNumber: 'A', held: false })).toBe('save');
    expect(pendingSignInSave({ pending: 'B', documentNumber: 'A', held: false })).toBe('none');
    expect(pendingSignInSave({ pending: '', documentNumber: 'A', held: false })).toBe('none');
  });
});

describe('holdLiftAction (PR #79 r5 S1)', () => {
  it('reloads when this tab held nothing, or the server copy is not newer than the held save', async () => {
    const { holdLiftAction } = await import('@/lib/om-held-save');
    const held = Date.parse('2026-10-21T18:00:00.000Z');
    expect(holdLiftAction(0, '2099-01-01T00:00:00.000Z')).toBe('reload');
    expect(holdLiftAction(held, '2026-10-21T17:59:58.000Z')).toBe('reload');
    // r6: near the boundary (within HOLD_LIFT_LEAN_MS) it leans to warning.
    expect(holdLiftAction(held, '2026-10-21T17:59:59.000Z')).toBe('reload');
    expect(holdLiftAction(held, '2026-10-21T17:59:59.500Z')).toBe('warn');
    expect(holdLiftAction(held, '2026-10-21T18:00:00.000Z')).toBe('warn');
    expect(holdLiftAction(held, undefined)).toBe('reload');
    expect(holdLiftAction(held, 'not a date')).toBe('reload');
  });
  it('warns when the server copy was saved after the held save', async () => {
    const { holdLiftAction } = await import('@/lib/om-held-save');
    expect(holdLiftAction(Date.parse('2026-10-21T18:00:00.000Z'), '2026-10-21T18:00:01.000Z')).toBe('warn');
  });
});

describe('server clock (PR #79 r6 S1)', () => {
  it('holdLiftAction moves the held time into server time from the Date header, at its earliest', async () => {
    const { holdLiftAction } = await import('@/lib/om-held-save');
    const held = Date.parse('2026-10-21T18:00:00.000Z');
    // Tab 120 s fast: saved elsewhere 60 s after the held save (server time) warns.
    const fast = { serverDate: new Date(held + 30_000 - 120_000).toUTCString(), sentAt: held + 29_900, receivedAt: held + 30_000 };
    expect(holdLiftAction(held, new Date(held - 120_000 + 60_000).toISOString(), fast)).toBe('warn');
    expect(holdLiftAction(held, new Date(held - 120_000 + 60_000).toISOString())).toBe('reload');
    // Tab 300 s slow: own save 10 s before the held save (server time) reloads.
    const slow = { serverDate: new Date(held + 30_000 + 300_000).toUTCString(), sentAt: held + 29_900, receivedAt: held + 30_000 };
    expect(holdLiftAction(held, new Date(held + 300_000 - 10_000).toISOString(), slow)).toBe('reload');
    expect(holdLiftAction(held, new Date(held + 300_000 - 10_000).toISOString())).toBe('warn');
    // No usable Date header: compared as they are.
    expect(holdLiftAction(held, '2026-10-21T18:00:05.000Z', { serverDate: 'nonsense', sentAt: 0, receivedAt: 1 })).toBe('warn');
  });
  it('loadClockShift is 0 for clocks that agree and the offset for a clock clearly off', async () => {
    const { loadClockShift } = await import('@/lib/om-held-save');
    const now = Date.parse('2026-10-21T18:00:00.400Z');
    expect(loadClockShift(null)).toBe(0);
    expect(loadClockShift({ serverDate: null, sentAt: now - 50, receivedAt: now })).toBe(0);
    expect(loadClockShift({ serverDate: new Date(now).toUTCString(), sentAt: now - 50, receivedAt: now })).toBe(0);
    const s = loadClockShift({ serverDate: new Date(now + 300_000).toUTCString(), sentAt: now - 50, receivedAt: now });
    expect(Math.abs(s - 300_000)).toBeLessThan(1_100);
    const f = loadClockShift({ serverDate: new Date(now - 120_000).toUTCString(), sentAt: now - 50, receivedAt: now });
    expect(Math.abs(f + 120_000)).toBeLessThan(1_100);
  });
  it('resolveDraftForLoad keeps the saved book; a local copy never wins when the server has it', async () => {
    const { resolveDraftForLoad, localCopyWins } = await import('@/lib/om-draft-merge');
    const local = { fields: { a: 'local' }, savedAt: '2026-10-21T18:00:00.000Z' };
    const server = { fields: { a: 'server' }, updatedAt: '2026-10-21T18:04:50.000Z' };
    expect(resolveDraftForLoad(server, local)?.fields).toEqual({ a: 'server' });
    expect(resolveDraftForLoad(server, local, 300_000)?.fields).toEqual({ a: 'server' });
    expect(localCopyWins(server, local)).toBe(false);
    expect(localCopyWins(server, local, 300_000)).toBe(false);
    expect(localCopyWins(null, local)).toBe(true);
    expect(localCopyWins(server, null)).toBe(false);
    expect(localCopyWins(server, local, 0, { identityChange: true })).toBe(false);
    expect(localCopyWins(server, { ...local, savedAt: '2026-10-21T18:10:00.000Z' }, 0, { identityChange: true })).toBe(true);
  });
});
