// Check with unsaved changes saves first, then checks, in one click (audit P1-10, Designer D-P0-1).
import { describe, expect, it, vi } from 'vitest';
import { saveThenCheck, CHECK_SAVE_FAILED_PREFIX } from '@/components/OmCheckPanel';
import { SAVE_FIRST_MESSAGE } from '@/lib/om-issue-check';
import type { SaveResult } from '@/lib/om-save-command';

const okFetch = () =>
  vi.fn(async () => new Response(JSON.stringify({ findings: [], notes: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } }));

describe('Check saves first', () => {
  it('unsaved: saves, then checks the copy that save stored', async () => {
    let stamp = 'old';
    const saveFirst = vi.fn(async (): Promise<SaveResult> => {
      stamp = '2026-11-24T13:00:00.000Z';
      return { kind: 'saved', drive: false };
    });
    const fetcher = okFetch();
    const r = await saveThenCheck({ documentNumber: 'MCI-PS-9999997-A-OMM-REV0', savedAt: () => stamp, unsaved: true, saveFirst, fetcher });
    expect(saveFirst).toHaveBeenCalledTimes(1);
    expect(r).toEqual({ kind: 'done', findings: [], notes: [] });
    const url = String((fetcher.mock.calls[0] as unknown[])[0]);
    expect(url).toContain('savedAt=2026-11-24T13%3A00%3A00.000Z');
  });

  it('a save that does not land: says why and checks nothing', async () => {
    const fetcher = okFetch();
    const r = await saveThenCheck({
      documentNumber: 'MCI-PS-9999997-A-OMM-REV0',
      savedAt: () => 'old',
      unsaved: true,
      saveFirst: async () => ({ kind: 'browser-only', reason: 'Server said 500.', status: 500 }),
      fetcher,
    });
    expect(r.kind).toBe('error');
    expect((r as { message: string }).message).toContain(CHECK_SAVE_FAILED_PREFIX);
    expect((r as { message: string }).message).toContain('Server said 500.');
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('nothing unsaved: checks without saving', async () => {
    const saveFirst = vi.fn();
    const fetcher = okFetch();
    const r = await saveThenCheck({ documentNumber: 'MCI-PS-9999997-A-OMM-REV0', savedAt: () => 's', unsaved: false, saveFirst, fetcher });
    expect(saveFirst).not.toHaveBeenCalled();
    expect(r.kind).toBe('done');
  });

  it('with no way to save (older wiring): still asks for Save Draft first', async () => {
    const r = await saveThenCheck({ documentNumber: 'MCI-PS-9999997-A-OMM-REV0', savedAt: () => 's', unsaved: true, fetcher: okFetch() });
    expect(r).toEqual({ kind: 'error', message: SAVE_FIRST_MESSAGE });
  });
});
