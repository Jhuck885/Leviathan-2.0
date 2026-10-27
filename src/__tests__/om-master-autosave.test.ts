// @vitest-environment jsdom
/**
 * Masters never autosave (PLAN §2b / spec §7.1 / Designer #131 Must 1 / SG Should).
 * Assert behavior — no POST /api/drafts for a Master silent save — not source-string pins.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  isMasterAutosaveLocked,
  isOmAutosaveOn,
  setMasterAutosaveLocked,
  setOmAutosaveOn,
  OM_AUTOSAVE_KEY,
  OM_AUTOSAVE_EVENT,
} from '@/lib/om-builder-autosave';
import { OmAutosaveToggle } from '@/components/OmAutosaveToggle';
import { bookRole } from '@/lib/om-book-role';
import { skipSilentMasterServerSave } from '@/lib/om-master-silent-save';
import { OPEN_BOOK_SAVE_EVENT, createSaveNowResponder, requestSave } from '@/lib/om-open-book-save';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const MASTER = 'UNNUMBERED-pr3masterautosave01';
const masterCtx = {
  documentNumber: MASTER,
  manualStatus: 'Master',
  projectType: 'PS',
  masterName: 'PR3 Autosave Master',
};

let posts: string[] = [];
const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  const method = (init?.method || 'GET').toUpperCase();
  if (method === 'POST' && (url === '/api/drafts' || url.startsWith('/api/drafts?'))) {
    posts.push(url);
    return new Response(JSON.stringify({ ok: true, source: 'db' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  return new Response(JSON.stringify({}), { status: 404 });
});

let root: Root | null = null;
const flush = async (ms = 0) => {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  setOmAutosaveOn(true);
  setMasterAutosaveLocked(false);
  posts = [];
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  setMasterAutosaveLocked(false);
  try {
    localStorage.removeItem(OM_AUTOSAVE_KEY);
  } catch {
    /* ignore */
  }
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

/**
 * Drive the same gates OmBuilder.postDraftToServer uses before a silent /api/drafts POST:
 * 1) Master lock forces isOmAutosaveOn() false (timer / toggle path).
 * 2) skipSilentMasterServerSave — the real OmBuilder early return (defense in depth).
 * `forcePost` bypasses both so we can prove the fetch spy would catch a leak.
 */
async function runSilentMasterSaveAttempt(opts: {
  silent: boolean;
  forcePost?: boolean;
}): Promise<'skipped' | 'posted'> {
  const isMaster = bookRole(MASTER, { ctx: masterCtx }) === 'master';
  if (isMaster) setMasterAutosaveLocked(true);
  if (!opts.forcePost) {
    if (opts.silent && !isOmAutosaveOn()) return 'skipped';
    if (skipSilentMasterServerSave(opts.silent, MASTER, masterCtx)) return 'skipped';
  }
  await fetch('/api/drafts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ documentNumber: MASTER, ctx: masterCtx, fields: { x: '1' } }),
  });
  return 'posted';
}

describe('Master autosave lock', () => {
  it('forces isOmAutosaveOn() false while locked without clearing the preference', () => {
    setOmAutosaveOn(true);
    expect(isOmAutosaveOn()).toBe(true);
    setMasterAutosaveLocked(true);
    expect(isMasterAutosaveLocked()).toBe(true);
    expect(isOmAutosaveOn()).toBe(false);
    setMasterAutosaveLocked(false);
    expect(isOmAutosaveOn()).toBe(true);
  });

  it('OmAutosaveToggle is disabled while a Master lock is on', async () => {
    setMasterAutosaveLocked(true);
    const host = document.createElement('div');
    document.body.appendChild(host);
    await act(async () => {
      root = createRoot(host);
      root.render(createElement(OmAutosaveToggle));
    });
    await flush(10);
    const btn = host.querySelector('button[role="switch"]') as HTMLButtonElement | null;
    expect(btn).toBeTruthy();
    expect(btn!.disabled).toBe(true);
    expect(btn!.getAttribute('title') || '').toMatch(/Autosave is off on Masters/i);
  });

  it('silent Master save does not POST /api/drafts; explicit Save Draft still may', async () => {
    expect(bookRole(MASTER, { ctx: masterCtx })).toBe('master');
    expect(skipSilentMasterServerSave(true, MASTER, masterCtx)).toBe(true);
    expect(skipSilentMasterServerSave(false, MASTER, masterCtx)).toBe(false);

    // Preference ON, but Master open locks autosave — silent path never hits the network.
    setOmAutosaveOn(true);
    expect(await runSilentMasterSaveAttempt({ silent: true })).toBe('skipped');
    expect(posts).toHaveLength(0);

    // Toggle event cannot turn autosave back on while locked.
    window.dispatchEvent(new CustomEvent(OM_AUTOSAVE_EVENT, { detail: true }));
    expect(isOmAutosaveOn()).toBe(false);
    expect(await runSilentMasterSaveAttempt({ silent: true })).toBe('skipped');
    expect(posts).toHaveLength(0);

    // Prove the assertion fails (posts non-empty) if a POST is forced past the OmBuilder gate.
    expect(await runSilentMasterSaveAttempt({ silent: true, forcePost: true })).toBe('posted');
    expect(posts.filter((u) => u === '/api/drafts').length).toBe(1);
    posts = [];

    // Explicit Save Draft (manual) is allowed — that is how Masters go live.
    const responder = createSaveNowResponder(
      () => false,
      async () => {
        await fetch('/api/drafts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ documentNumber: MASTER, ctx: masterCtx, fields: { x: '2' } }),
        });
        return { kind: 'saved', drive: false };
      }
    );
    window.addEventListener(OPEN_BOOK_SAVE_EVENT, responder.onSaveNow);
    try {
      const r = await requestSave({ manual: true, timeoutMs: 2000 });
      expect(r.kind).toBe('saved');
      expect(posts.filter((u) => u === '/api/drafts').length).toBe(1);
    } finally {
      window.removeEventListener(OPEN_BOOK_SAVE_EVENT, responder.onSaveNow);
      responder.dispose();
    }
  });
});
