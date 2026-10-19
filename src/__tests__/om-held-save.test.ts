import { describe, it, expect, vi, afterEach } from 'vitest';
import { uploadPdfAndScheduleSave, DRAFT_SAVE_EVENT } from '@/lib/pdf-blob-client';
import { createDraftSaveRequestHandler, HELD_SAVE_MESSAGE } from '@/lib/om-held-save';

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
