// The save-state chip (D-P0-1) and the save error card's words per cause (D-P0-2 / audit P1-5).
import { describe, expect, it } from 'vitest';
import {
  CHIP_NEWER_ELSEWHERE,
  CHIP_NOT_SAVED,
  CHIP_SAVING,
  CHIP_SYNCING,
  CHIP_UNSAVED,
  formatSavedTime,
  readSupersededInfo,
  saveChipView,
  saveErrorCopy,
  supersededBarText,
} from '@/lib/om-save-state';
import { resultFromServerReply, type SaveResult } from '@/lib/om-save-command';

const fmt = (iso: string) => (iso ? '9:41 PM' : '');
const base = { dirty: false, saving: false, last: null as SaveResult | null, savedAt: '2026-11-24T03:41:00.000Z' };

describe('save-state chip', () => {
  it('opened and unchanged: Saved with the stored time', () => {
    const v = saveChipView(base, fmt);
    expect(v).toMatchObject({ state: 'saved', label: 'Saved \u00b7 9:41 PM', danger: false, retry: false });
  });

  it('an edit: Unsaved changes, then Saving\u2026 while a save runs, then Saved once it lands', () => {
    expect(saveChipView({ ...base, dirty: true }, fmt)).toMatchObject({ state: 'unsaved', label: CHIP_UNSAVED, danger: false });
    expect(saveChipView({ ...base, dirty: true, saving: true }, fmt)).toMatchObject({ state: 'saving', label: CHIP_SAVING });
    expect(saveChipView({ ...base, last: { kind: 'saved', drive: false } }, fmt)).toMatchObject({ state: 'saved', label: 'Saved \u00b7 9:41 PM' });
  });

  it('a save that did not reach the server: red "Not saved: kept in this browser", with Retry only when it can work', () => {
    const network = saveChipView({ ...base, dirty: true, last: { kind: 'browser-only', reason: 'The server could not be reached.' } }, fmt);
    expect(network).toMatchObject({ state: 'not-saved', label: CHIP_NOT_SAVED, danger: true, retry: true });
    const refused = saveChipView({ ...base, dirty: true, last: resultFromServerReply({ ok: false, status: 409, data: { error: 'Nope', code: 'SUPERSEDED' } }) }, fmt);
    expect(refused).toMatchObject({ state: 'not-saved', danger: true, retry: false });
    expect(refused.title).toContain('superseded');
  });

  it('it stays red until a save lands, even if the unsaved flag is off', () => {
    const v = saveChipView({ ...base, dirty: false, last: { kind: 'failed', reason: 'timeout' } }, fmt);
    expect(v.state).toBe('not-saved');
  });

  it('a stale refusal says a newer copy is elsewhere', () => {
    const last = resultFromServerReply({ ok: false, status: 409, data: { error: 'x', code: 'BOOK_STALE' } });
    expect(saveChipView({ ...base, dirty: true, last }, fmt)).toMatchObject({ label: CHIP_NEWER_ELSEWHERE, retry: false, danger: true });
  });

  it('a save that was not tried (another save running, no book) does not turn it red', () => {
    expect(saveChipView({ ...base, dirty: true, last: { kind: 'failed', reason: 'busy' } }, fmt).state).toBe('unsaved');
  });

  it('syncing changes kept in this browser on open says so (not "press Save")', () => {
    expect(saveChipView({ ...base, dirty: true, syncing: true }, fmt)).toMatchObject({ state: 'syncing', label: CHIP_SYNCING });
  });

  it('a read-only revision says Read-only, whatever else is true', () => {
    expect(saveChipView({ ...base, dirty: true, saving: true, readOnly: true }, fmt)).toMatchObject({ state: 'read-only', label: 'Read-only', retry: false });
  });

  it('a book with no stored copy yet says Not saved yet', () => {
    expect(saveChipView({ ...base, savedAt: '' }, fmt)).toMatchObject({ state: 'new', label: 'Not saved yet' });
  });

  it('the time is the user\u2019s own clock, hours and minutes', () => {
    expect(formatSavedTime('2026-11-24T03:41:00.000Z', 'en-US', 'America/Chicago')).toBe('9:41 PM');
    expect(formatSavedTime('', 'en-US')).toBe('');
    expect(formatSavedTime('not a date', 'en-US')).toBe('');
  });
});

describe('save error card, per cause', () => {
  const copy = (r: SaveResult) => saveErrorCopy(r)!;

  it('no reply (network): the connection words and Retry', () => {
    expect(copy({ kind: 'browser-only', reason: 'The server could not be reached.' })).toMatchObject({ cause: 'network', retry: true, exportCopy: false });
    expect(copy({ kind: 'browser-only', reason: 'The server could not be reached.' }).body).toContain('Check your connection');
  });

  it('a server error (5xx) or a timeout: Retry, and no blame on the connection', () => {
    const r = copy(resultFromServerReply({ ok: false, status: 500, data: { error: 'Database down' } }));
    expect(r).toMatchObject({ cause: 'server', retry: true });
    expect(r.body).not.toContain('connection');
    expect(copy({ kind: 'failed', reason: 'timeout' })).toMatchObject({ cause: 'timeout', retry: true });
  });

  it('superseded: names it, keeps the changes, offers Export and no Retry', () => {
    const r = copy(resultFromServerReply({ ok: false, status: 409, data: { error: 'This revision is superseded by REV B. Open REV B to edit.', code: 'SUPERSEDED' } }));
    expect(r).toMatchObject({ cause: 'superseded', title: 'This revision was superseded.', retry: false, exportCopy: true });
    expect(r.body).toContain('REV B');
  });

  it('changed elsewhere (stale) and deleted: their own words, no Retry', () => {
    expect(copy(resultFromServerReply({ ok: false, status: 409, data: { code: 'BOOK_STALE' } }))).toMatchObject({ cause: 'stale', title: 'This book changed elsewhere.', retry: false });
    expect(copy(resultFromServerReply({ ok: false, status: 409, data: { code: 'MASTER_STALE' } }))).toMatchObject({ cause: 'stale', retry: false });
    expect(copy(resultFromServerReply({ ok: false, status: 404, data: { code: 'BOOK_DELETED' } }))).toMatchObject({ cause: 'deleted', retry: false });
  });

  it('a refusal (403 Master read-only, 409 not registered, other 4xx): the server reason, no Retry', () => {
    for (const reply of [
      { ok: false, status: 403, data: { error: 'Masters are read-only.', code: 'MASTER_READ_ONLY' } },
      { ok: false, status: 409, data: { error: 'Not in the register.', code: 'NOT_REGISTERED' } },
      { ok: false, status: 400, data: { error: 'Bad body size.' } },
    ]) {
      const r = copy(resultFromServerReply(reply));
      expect(r.cause).toBe('refused');
      expect(r.retry).toBe(false);
      expect(r.body).toContain(reply.data.error);
    }
  });

  it('missing on the server: Export, no Retry; held: no Retry; saved: no card', () => {
    expect(copy({ kind: 'failed', reason: 'missing-on-server' })).toMatchObject({ cause: 'missing', retry: false, exportCopy: true });
    expect(copy({ kind: 'held' })).toMatchObject({ cause: 'held', retry: false });
    expect(saveErrorCopy({ kind: 'saved', drive: false })).toBeNull();
    expect(saveErrorCopy({ kind: 'needs-sign-in' })).toBeNull();
  });
});

describe('superseded on open', () => {
  it('reads the GET reply and words the bar', () => {
    const info = readSupersededInfo({ currentRevision: '0.2', currentNumber: 'MCI\u2013PS-9999997\u2013X\u2013WSP\u2013REV0.2' })!;
    expect(info.currentRevision).toBe('0.2');
    expect(supersededBarText('0.1', info)).toBe('REV 0.1 is superseded by REV 0.2.');
    expect(supersededBarText('', { currentRevision: '', currentNumber: '' })).toBe('This revision is superseded.');
    expect(readSupersededInfo(undefined)).toBeNull();
  });
});
