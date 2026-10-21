// @vitest-environment jsdom
// Ribbon R0a: the real O&M Builder's save wiring, mounted (not a stand-in). Each save request goes
// through the one save command (start and result events, hold, owed save per book), and work that
// could not reach the server is kept in this browser even with AutoSave off.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  markOwedServerSave,
  OM_SAVE_RESULT_EVENT,
  OM_SAVE_START_EVENT,
  owedServerSaveKey,
  type SaveResult,
} from '@/lib/om-save-command';
import { requestSave } from '@/lib/om-open-book-save';

const media = vi.hoisted(() => ({ throwOnce: false }));
vi.mock('@/lib/om-media', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/om-media')>();
  return {
    ...real,
    shrinkCoverImage: async (...args: Parameters<typeof real.shrinkCoverImage>) => {
      if (media.throwOnce) {
        media.throwOnce = false;
        throw new Error('cover');
      }
      return real.shrinkCoverImage(...args);
    },
  };
});
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/om-builder',
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

import { OmBuilder } from '@/components/OmBuilder';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const X = 'MCI-TRT-9999997-R0AW-X-OMM-REV0';
const Y = 'MCI-TRT-9999997-R0AW-Y-OMM-REV0';

type Reply = { status: number; body: unknown } | Promise<{ status: number; body: unknown }>;
let getStatus = 200;
let pollStatus = 200;
let postReplies: Reply[] = [];
let posts: unknown[] = [];
let gets = 0;
let getDraft: unknown = null;
let getDelayMs = 0;

const jsonResponse = (r: { status: number; body: unknown }) =>
  new Response(JSON.stringify(r.body), { status: r.status, headers: { 'Content-Type': 'application/json' } });

const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  const method = (init?.method || 'GET').toUpperCase();
  if (method === 'POST' && url === '/api/drafts') {
    posts.push(JSON.parse(String(init?.body || '{}')));
    const next = postReplies.shift() ?? { status: 200, body: { ok: true, source: 'db' } };
    return jsonResponse(await next);
  }
  if (method === 'GET' && url.startsWith('/api/drafts/')) {
    gets += 1;
    if (getDelayMs) await new Promise((r) => setTimeout(r, getDelayMs));
    const status = gets === 1 ? getStatus : pollStatus;
    return jsonResponse({ status, body: status === 200 ? { draft: getDraft } : { error: 'x' } });
  }
  return jsonResponse({ status: 404, body: {} });
});

let root: Root | null = null;
let events: string[] = [];
let results: SaveResult[] = [];
const onStart = () => events.push('start');
const onResult = (e: Event) => {
  events.push('result');
  results.push((e as CustomEvent<SaveResult>).detail);
};

const flush = async (ms = 0) => {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
};
const until = async (cond: () => boolean, what: string, ms = 4000) => {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error('timed out waiting for ' + what);
    await flush(20);
  }
};

const open = async (doc: string, o: { status?: number } = {}) => {
  getStatus = o.status ?? 200;
  window.history.replaceState({}, '', '/om-builder?doc=' + doc);
  const host = document.createElement('div');
  document.body.appendChild(host);
  await act(async () => {
    root = createRoot(host);
    root.render(createElement(OmBuilder));
  });
  await until(() => gets >= 1, 'the open GET');
  await flush(50);
  return host;
};

const localDraft = (doc: string) => localStorage.getItem('mci_om_draft_' + doc);
const save = async () => {
  let r: SaveResult | null = null;
  await act(async () => {
    r = await requestSave();
  });
  return r as unknown as SaveResult;
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem('mci_carta_autosave', '0'); // AutoSave off: nothing reaches this browser by itself
  posts = [];
  postReplies = [];
  gets = 0;
  getStatus = 200;
  pollStatus = 200;
  getDraft = null;
  getDelayMs = 0;
  events = [];
  results = [];
  media.throwOnce = false;
  vi.stubGlobal('fetch', fetchMock);
  window.addEventListener(OM_SAVE_START_EVENT, onStart);
  window.addEventListener(OM_SAVE_RESULT_EVENT, onResult);
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  window.removeEventListener(OM_SAVE_START_EVENT, onStart);
  window.removeEventListener(OM_SAVE_RESULT_EVENT, onResult);
  document.body.innerHTML = '';
  window.history.replaceState({}, '', '/');
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const deferred = () => {
  let resolve!: (r: { status: number; body: unknown }) => void;
  const promise = new Promise<{ status: number; body: unknown }>((r) => (resolve = r));
  return { promise, resolve };
};
const docOf = (p: unknown) => (p as { documentNumber?: string }).documentNumber;
const savedAtOf = (doc: string) => (JSON.parse(localDraft(doc) || '{}') as { savedAt?: string }).savedAt || '';

describe("real OmBuilder: the save owed to the server, per book (M1')", () => {
  it('T15b: opening X runs X\'s owed save once through the save command; Y stays owed', async () => {
    markOwedServerSave(X, localStorage, 1);
    markOwedServerSave(Y, localStorage, 2);
    await open(X);
    await until(() => results.length === 1, 'the owed save result');
    expect(posts.map(docOf)).toEqual([X]);
    expect(events).toEqual(['start', 'result']);
    expect(results).toEqual([{ kind: 'saved', drive: false }]);
    expect(localStorage.getItem(owedServerSaveKey(X))).toBeNull();
    expect(localStorage.getItem(owedServerSaveKey(Y))).toBe('2');
    await flush(300);
    expect(posts).toHaveLength(1);
  });

  it('held at open: the owed save waits (no save runs, nothing posts) and stays owed', async () => {
    markOwedServerSave(X, localStorage, 1);
    await open(X, { status: 503 });
    await flush(300);
    expect(events).toEqual([]);
    expect(posts).toHaveLength(0);
    expect(localStorage.getItem(owedServerSaveKey(X))).toBe('1');
  });

  it('runs once per open book, even when the book is painted twice (local copy, then the server copy)', async () => {
    markOwedServerSave(X, localStorage, 1);
    // The server does not keep it, so it is still owed when the server copy is painted.
    postReplies = [{ status: 500, body: { error: 'down' } }];
    // Launched here (Generator / new number): painted at once from this browser, again when the server copy arrives.
    localStorage.setItem('mci_om_context', JSON.stringify({ documentNumber: X, num: X, projectType: 'TRT', launchedHere: true }));
    getDelayMs = 400;
    getDraft = { fields: { r0aField: 'Server copy text' }, ctx: { documentNumber: X, projectType: 'TRT' }, updatedAt: '2026-10-21T12:00:00.000Z' };
    await open(X);
    await until(() => results.length >= 1, 'the owed save result');
    await flush(800);
    expect(posts.map(docOf)).toEqual([X]);
    expect(events).toEqual(['start', 'result']);
    expect(localStorage.getItem(owedServerSaveKey(X))).toBe('1');
  });

  it('T15c: a new tab (empty sessionStorage) still runs the owed save', async () => {
    markOwedServerSave(X, localStorage, 1);
    sessionStorage.clear();
    await open(X);
    await until(() => results.length === 1, 'the owed save result');
    expect(posts.map(docOf)).toEqual([X]);
    expect(localStorage.getItem(owedServerSaveKey(X))).toBeNull();
  });

  it('an owed save the server did not keep stays owed, and is not retried in a loop', async () => {
    markOwedServerSave(X, localStorage, 1);
    postReplies = [{ status: 500, body: { error: 'down' } }];
    await open(X);
    await until(() => results.length === 1, 'the owed save result');
    expect(results[0]).toEqual({ kind: 'browser-only', reason: 'down' });
    await flush(300);
    expect(posts).toHaveLength(1);
    expect(localStorage.getItem(owedServerSaveKey(X))).toBe('1');
    // The next save that lands pays it.
    expect(await save()).toEqual({ kind: 'saved', drive: false });
    expect(localStorage.getItem(owedServerSaveKey(X))).toBeNull();
  });

  it('a held save posts nothing, is kept here (AutoSave off) and is owed for this book only', async () => {
    markOwedServerSave(Y, localStorage, 2);
    await open(X, { status: 503 });
    expect(localDraft(X)).toBeNull();
    expect(await save()).toEqual({ kind: 'held' });
    expect(posts).toHaveLength(0);
    expect(events).toEqual(['start', 'result']);
    expect(localDraft(X)).not.toBeNull();
    expect(localStorage.getItem(owedServerSaveKey(X))).not.toBeNull();
    expect(localStorage.getItem(owedServerSaveKey(Y))).toBe('2');
    expect(sessionStorage.getItem('mci_om_pending_server_save')).toBeNull();
  });
});

describe('real OmBuilder: named results from the server reply', () => {
  it('T16: signed out (401): needs-sign-in, and the save stays owed for this book for the way back', async () => {
    await open(X);
    postReplies = [{ status: 401, body: {} }];
    // jsdom cannot follow the trip to /login; it only reports that on the console.
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await save()).toEqual({ kind: 'needs-sign-in' });
    expect(localStorage.getItem(owedServerSaveKey(X))).not.toBeNull();
    quiet.mockRestore();
  });


  it('too large, then the text-only retry lands: saved-text-only', async () => {
    await open(X);
    postReplies = [
      { status: 413, body: { error: 'Payload too large' } },
      { status: 200, body: { ok: true, source: 'db' } },
    ];
    expect(await save()).toEqual({ kind: 'saved-text-only' });
    expect(posts).toHaveLength(2);
  });

  it('HTTP 200 with ok false: browser-only, not saved', async () => {
    await open(X);
    postReplies = [{ status: 200, body: { ok: false, error: 'not kept' } }];
    expect(await save()).toEqual({ kind: 'browser-only', reason: 'not kept' });
    expect(results).toEqual([{ kind: 'browser-only', reason: 'not kept' }]);
  });
});

describe('real OmBuilder: one save at a time, and work kept here when a save cannot run', () => {
  it('a second request while the first is running waits for it (one POST in flight)', async () => {
    await open(X);
    const first = deferred();
    postReplies = [first.promise];
    let a: Promise<SaveResult> | null = null;
    let b: Promise<SaveResult> | null = null;
    await act(async () => {
      a = requestSave();
      b = requestSave();
    });
    await flush(150);
    expect(posts).toHaveLength(1);
    first.resolve({ status: 200, body: { ok: true, source: 'db' } });
    let ra: SaveResult | null = null;
    let rb: SaveResult | null = null;
    await act(async () => {
      ra = await a;
      rb = await b;
    });
    expect(ra).toEqual({ kind: 'saved', drive: false });
    expect(rb).toEqual({ kind: 'saved', drive: false });
    expect(posts).toHaveLength(2);
  });

  it('a save that throws keeps the work in this browser (AutoSave off) and reports error', async () => {
    await open(X);
    expect(localDraft(X)).toBeNull();
    media.throwOnce = true;
    expect(await save()).toEqual({ kind: 'failed', reason: 'error' });
    expect(posts).toHaveLength(0);
    expect(localDraft(X)).not.toBeNull();
    expect(events).toEqual(['start', 'result']);
  });

  it('a request that gives up waiting for another save keeps the work here (AutoSave off)', async () => {
    await open(X);
    const first = deferred();
    postReplies = [first.promise];
    // The save after a PDF upload posts directly and keeps the server busy.
    await act(async () => {
      window.dispatchEvent(new CustomEvent('mci-om-save-draft'));
    });
    await until(() => posts.length === 1, 'the upload save POST');
    const before = savedAtOf(X);
    expect(before).not.toBe('');
    await flush(5);
    let r: SaveResult | null = null;
    await act(async () => {
      r = await requestSave();
    });
    expect(r).toEqual({ kind: 'failed', reason: 'busy' });
    expect(savedAtOf(X) > before).toBe(true);
    expect(posts).toHaveLength(1);
    first.resolve({ status: 200, body: { ok: true, source: 'db' } });
    await flush(50);
  }, 30000);

  it('found missing while held: kept here first; a later direct save is refused and kept here too', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    await open(X, { status: 503 });
    expect(localDraft(X)).toBeNull();
    pollStatus = 404;
    await act(async () => {
      vi.advanceTimersByTime(15000);
    });
    await until(() => !!document.querySelector('[data-testid="om-missing-manual"]'), 'Manual not found');
    expect(localDraft(X)).not.toBeNull();
    localStorage.removeItem('mci_om_draft_' + X);
    await act(async () => {
      window.dispatchEvent(new CustomEvent('mci-om-save-draft'));
    });
    await flush(50);
    expect(posts).toHaveLength(0);
    expect(localDraft(X)).not.toBeNull();
  });
});
