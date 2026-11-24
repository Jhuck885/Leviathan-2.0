// @vitest-environment jsdom
// Ribbon R0a: the real O&M Builder's save wiring, mounted (not a stand-in). Each save request goes
// through the one save command (start and result events, hold, owed save per book), and work that
// could not reach the server is kept in this browser even with AutoSave off.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  hasOwedServerSave,
  markOwedServerSave,
  owedOwnerTag,
  OM_SAVE_RESULT_EVENT,
  OM_SAVE_START_EVENT,
  owedServerSaveKey,
  OWED_SAVE_WAITING_MESSAGE,
  type SaveResult,
  announceServerVersion,
  beginVersionWrite,
} from '@/lib/om-save-command';
import { requestSave } from '@/lib/om-open-book-save';
import { SessionContext } from 'next-auth/react';
import { NEWER_COPY_TITLE, NEWER_ELSEWHERE_MESSAGE, newerNoticeTakesFocus } from '@/lib/om-held-save';
import { BOOK_STALE_CODE, BOOK_STALE_MESSAGE } from '@/lib/book-access';
import { OM_AUTOSAVE_EVENT } from '@/lib/om-builder-autosave';
import { RenameDocumentDialog } from '@/components/RenameDocumentDialog';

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

// The page's header (OmBuilderClient renders it): one link out, for the leave guard.
vi.mock('@/components/AppNav', () => ({ AppNav: () => createElement('header', null, createElement('a', { href: '/dashboard' }, 'Dashboard')) }));

import { OmBuilder } from '@/components/OmBuilder';
import OmBuilderClient from '@/app/om-builder/OmBuilderClient';
import { UNSENT_EXPORTED_TEXT, UNSENT_LEAVE_QUESTION, exportUnsent, markUnsent, resetUnsent, unsentGuardActive } from '@/lib/om-unsent-guard';
import { OM_SNAPSHOT_EVENT } from '@/lib/om-official-snapshot';
import { OmSupersededBar } from '@/components/OmSupersededBar';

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
// Extra fields on the open GET reply (e.g. `superseded`).
let getExtra: Record<string, unknown> = {};
let getDelayMs = 0;
// Server clock minus this browser's clock (ms) for the GET replies' Date header; null: no header.
let serverSkewMs: number | null = null;
let renames: unknown[] = [];

const jsonResponse = (r: { status: number; body: unknown }, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(r.body), { status: r.status, headers: { 'Content-Type': 'application/json', ...extra } });
const dateHeader = (): Record<string, string> =>
  serverSkewMs === null ? {} : { Date: new Date(Date.now() + serverSkewMs).toUTCString() };

const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  const method = (init?.method || 'GET').toUpperCase();
  if (method === 'POST' && url === '/api/drafts') {
    posts.push(JSON.parse(String(init?.body || '{}')));
    const next = postReplies.shift() ?? { status: 200, body: { ok: true, source: 'db' } };
    return jsonResponse(await next);
  }
  if (method === 'POST' && url === '/api/drafts/rename') {
    renames.push(JSON.parse(String(init?.body || '{}')));
    return jsonResponse({ status: 200, body: { ok: true, ctx: {} } });
  }
  if (method === 'GET' && url.startsWith('/api/drafts/')) {
    gets += 1;
    if (getDelayMs) await new Promise((r) => setTimeout(r, getDelayMs));
    const status = gets === 1 ? getStatus : pollStatus;
    return jsonResponse({ status, body: status === 200 ? { draft: getDraft, ...getExtra } : { error: 'x' } }, dateHeader());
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

const session = (email: string) => ({
  data: { user: { email }, expires: '2099-01-01T00:00:00.000Z' },
  status: 'authenticated' as const,
  update: async () => null,
});
// The builder with its page's unsaved flag (OmBuilderClient passes it).
const Builder: (p: { unsaved?: boolean }) => ReturnType<typeof OmBuilder> = OmBuilder;
const open = async (doc: string, o: { status?: number; email?: string; unsaved?: boolean } = {}) => {
  getStatus = o.status ?? 200;
  window.history.replaceState({}, '', '/om-builder?doc=' + doc);
  const host = document.createElement('div');
  document.body.appendChild(host);
  await act(async () => {
    root = createRoot(host);
    root.render(
      o.email
        ? createElement(SessionContext.Provider, { value: session(o.email) }, createElement(Builder, { unsaved: o.unsaved }))
        : createElement(Builder, { unsaved: o.unsaved })
    );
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

type JsdomVirtualConsole = { on(e: 'jsdomError', f: (err: Error) => void): void; off(e: 'jsdomError', f: (err: Error) => void): void };
/**
 * Counts page navigations (jsdom reports each as "Not implemented: navigation") from jsdom's own
 * error channel, which the test's console no longer receives under vitest 4.
 */
const navigations = () => {
  const vc = (window as unknown as { _virtualConsole: JsdomVirtualConsole })._virtualConsole;
  const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
  let n = 0;
  const onError = (err: Error) => {
    if (/Not implemented: navigation/.test(err.message)) n++;
  };
  vc.on('jsdomError', onError);
  return {
    count: () => n,
    restore: () => {
      vc.off('jsdomError', onError);
      quiet.mockRestore();
    },
  };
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
  getExtra = {};
  getDelayMs = 0;
  serverSkewMs = null;
  renames = [];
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
    expect(results[0]).toEqual({ kind: 'browser-only', reason: 'down', status: 500 });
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
    expect(await save()).toEqual({ kind: 'browser-only', reason: 'not kept', status: 200 });
    expect(results).toEqual([{ kind: 'browser-only', reason: 'not kept', status: 200 }]);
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

describe('PR #79 r5 S3: owed-save wiring mutants (K2, K5, K9)', () => {
  it('K2: a save owed in the old per-tab value moves to the book\'s own key and runs once', async () => {
    sessionStorage.setItem('mci_om_pending_server_save', X);
    await open(X);
    await until(() => results.length === 1, 'the owed save result');
    expect(posts.map(docOf)).toEqual([X]);
    expect(sessionStorage.getItem('mci_om_pending_server_save')).toBeNull();
    expect(localStorage.getItem(owedServerSaveKey(X))).toBeNull();
  });

  it('K2: held at open, the old per-tab value is moved to the book\'s own key (still owed, nothing posts)', async () => {
    sessionStorage.setItem('mci_om_pending_server_save', X);
    await open(X, { status: 503 });
    await flush(300);
    expect(posts).toHaveLength(0);
    expect(sessionStorage.getItem('mci_om_pending_server_save')).toBeNull();
    expect(localStorage.getItem(owedServerSaveKey(X))).not.toBeNull();
  });

  it('K5: an owed save that lands text-only (413, then the text retry) clears the key', async () => {
    markOwedServerSave(X, localStorage, 1);
    postReplies = [
      { status: 413, body: { error: 'Payload too large' } },
      { status: 200, body: { ok: true, source: 'db' } },
    ];
    await open(X);
    await until(() => results.length === 1, 'the owed save result');
    expect(results).toEqual([{ kind: 'saved-text-only' }]);
    expect(posts).toHaveLength(2);
    expect(localStorage.getItem(owedServerSaveKey(X))).toBeNull();
  });

  it('K9: a mark made after a running save took its copy stays owed when that save lands', async () => {
    await open(X);
    const first = deferred();
    postReplies = [first.promise];
    let p: Promise<SaveResult> | null = null;
    await act(async () => {
      p = requestSave();
    });
    await until(() => posts.length === 1, 'the POST');
    await flush(30);
    // e.g. another tab's held save of the same book, marked while this save is in flight
    const markedAt = Date.now();
    markOwedServerSave(X, localStorage, markedAt);
    first.resolve({ status: 200, body: { ok: true, source: 'db' } });
    let r: SaveResult | null = null;
    await act(async () => {
      r = await p;
    });
    expect(r).toEqual({ kind: 'saved', drive: false });
    expect(localStorage.getItem(owedServerSaveKey(X))).toBe(String(markedAt));
    // The next save takes its copy after the mark and pays it.
    expect(await save()).toEqual({ kind: 'saved', drive: false });
    expect(localStorage.getItem(owedServerSaveKey(X))).toBeNull();
  });
});

describe('PR #79 r5 S2: an owed save belongs to the person who was signed in', () => {
  const ME = 'writer@motorcontrols.com';
  const OTHER = 'someone.else@motorcontrols.com';

  it('a held save records the signed-in email with the mark', async () => {
    await open(X, { status: 503, email: ME });
    expect(await save()).toEqual({ kind: 'held' });
    const raw = localStorage.getItem(owedServerSaveKey(X)) || '';
    // r6 nit: a hash of the email, not the address itself.
    expect(JSON.parse(raw)).toEqual({ at: expect.any(Number), by: owedOwnerTag(ME) });
    expect(raw).not.toContain('motorcontrols');
  });

  it('my own owed save runs once and clears', async () => {
    markOwedServerSave(X, localStorage, 1, ME);
    await open(X, { email: ME });
    await until(() => results.length === 1, 'the owed save result');
    expect(posts.map(docOf)).toEqual([X]);
    expect(localStorage.getItem(owedServerSaveKey(X))).toBeNull();
  });

  it("another person's owed save is left alone at open (no post); my own save writes this browser's copy, so their mark (no copy here holds its work) goes (r7)", async () => {
    markOwedServerSave(X, localStorage, 1, OTHER);
    const theirs = localStorage.getItem(owedServerSaveKey(X));
    await open(X, { email: ME });
    await flush(400);
    expect(events).toEqual([]);
    expect(posts).toHaveLength(0);
    expect(localStorage.getItem(owedServerSaveKey(X))).toBe(theirs);
    expect(await save()).toEqual({ kind: 'saved', drive: false });
    expect(localStorage.getItem(owedServerSaveKey(X))).toBeNull();
  });

  it('a bare mark written before (no email) still runs for whoever opens the book', async () => {
    markOwedServerSave(X, localStorage, 1);
    await open(X, { email: ME });
    await until(() => results.length === 1, 'the owed save result');
    expect(posts.map(docOf)).toEqual([X]);
    expect(localStorage.getItem(owedServerSaveKey(X))).toBeNull();
  });
});

describe('PR #79 r5 S1: the hold lifts after the book was saved elsewhere', () => {
  const reloads = () => navigations();

  it('server copy newer than this tab\'s held save: no reload, a warning, the work stays; Save Draft then saves it', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    await open(X, { status: 503 });
    expect(await save()).toEqual({ kind: 'held' });
    const nav = reloads();
    pollStatus = 200;
    getDraft = { fields: {}, ctx: { documentNumber: X, projectType: 'TRT' }, updatedAt: new Date(Date.now() + 60_000).toISOString() };
    await act(async () => {
      vi.advanceTimersByTime(15000);
    });
    await until(() => !!document.querySelector('[data-testid="om-newer-elsewhere"]'), 'the warning');
    expect(document.querySelector('[data-testid="om-newer-elsewhere"]')?.textContent).toContain(NEWER_ELSEWHERE_MESSAGE);
    expect(document.querySelector('[data-testid="om-server-hold"]')).toBeNull();
    expect(nav.count()).toBe(0);
    // A titled alert with two real buttons (not links). Shown by the hold lifting (no save of the
    // person's): announced, focus not moved.
    const box = document.querySelector('[data-testid="om-newer-elsewhere"]') as HTMLElement;
    expect(box.getAttribute('role')).toBe('alert');
    expect(document.getElementById(box.getAttribute('aria-labelledby') || '')?.textContent).toBe(NEWER_COPY_TITLE);
    expect(document.activeElement).not.toBe(box);
    expect([...box.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Load newer copy', 'Keep my version']);
    // The hold is off, but nothing posts by itself over the newer copy.
    await flush(300);
    expect(posts).toHaveLength(0);
    // Keeping this version is the person's choice: Save Draft posts it and the warning goes.
    expect(await save()).toEqual({ kind: 'saved', drive: false });
    expect(posts.map(docOf)).toEqual([X]);
    expect(document.querySelector('[data-testid="om-newer-elsewhere"]')).toBeNull();
    nav.restore();
  });

  it('with AutoSave on, nothing posts by itself while the warning is up', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    await open(X, { status: 503 });
    expect(await save()).toEqual({ kind: 'held' });
    localStorage.removeItem(owedServerSaveKey(X)); // another tab's landed save cleared it (T18)
    localStorage.setItem('mci_carta_autosave', '1');
    pollStatus = 200;
    getDraft = { fields: {}, ctx: { documentNumber: X, projectType: 'TRT' }, updatedAt: new Date(Date.now() + 60_000).toISOString() };
    await act(async () => {
      vi.advanceTimersByTime(15000);
    });
    await until(() => !!document.querySelector('[data-testid="om-newer-elsewhere"]'), 'the warning');
    await act(async () => {
      document.querySelector<HTMLElement>('[data-om-section] [contenteditable="true"]')?.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await flush(11_000);
    expect(posts).toHaveLength(0);
  }, 30000);

  it('Load the newer copy: drops this browser\'s copy and the owed mark, then reloads', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    await open(X, { status: 503 });
    expect(await save()).toEqual({ kind: 'held' });
    expect(localDraft(X)).not.toBeNull();
    const nav = reloads();
    pollStatus = 200;
    getDraft = { fields: {}, ctx: { documentNumber: X, projectType: 'TRT' }, updatedAt: new Date(Date.now() + 60_000).toISOString() };
    await act(async () => {
      vi.advanceTimersByTime(15000);
    });
    await until(() => !!document.querySelector('[data-testid="om-newer-elsewhere"]'), 'the warning');
    const btn = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Load newer copy')!;
    await act(async () => btn.click());
    expect(nav.count()).toBe(1);
    expect(localDraft(X)).toBeNull();
    expect(localStorage.getItem(owedServerSaveKey(X))).toBeNull();
    expect(posts).toHaveLength(0);
    nav.restore();
  });

  it('server copy older than the held save (the usual case): reloads as before, no warning', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    await open(X, { status: 503 });
    expect(await save()).toEqual({ kind: 'held' });
    const nav = reloads();
    pollStatus = 200;
    getDraft = { fields: {}, ctx: { documentNumber: X, projectType: 'TRT' }, updatedAt: '2026-01-01T00:00:00.000Z' };
    await act(async () => {
      vi.advanceTimersByTime(15000);
    });
    await until(() => nav.count() === 1, 'the reload');
    expect(document.querySelector('[data-testid="om-newer-elsewhere"]')).toBeNull();
    nav.restore();
  });

  it('no held save in this tab: reloads without reading the server copy (as before)', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    await open(X, { status: 503 });
    const nav = reloads();
    pollStatus = 200;
    getDraft = { fields: {}, ctx: { documentNumber: X, projectType: 'TRT' }, updatedAt: new Date(Date.now() + 60_000).toISOString() };
    await act(async () => {
      vi.advanceTimersByTime(15000);
    });
    await until(() => nav.count() === 1, 'the reload');
    expect(document.querySelector('[data-testid="om-newer-elsewhere"]')).toBeNull();
    nav.restore();
  });
});

// ---------------------------------------------------------------------------------------------
// PR #79 r6
// ---------------------------------------------------------------------------------------------
const closeBuilder = async () => {
  await act(async () => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  gets = 0;
};
// Someone's edit typed while held: put it in this browser's copy (savedAt unchanged).
const editLocalCopy = (doc: string, value: string) => {
  const d = JSON.parse(localDraft(doc) || '{}') as { fields?: Record<string, string> };
  d.fields = { ...(d.fields || {}), r0aField: value };
  localStorage.setItem('mci_om_draft_' + doc, JSON.stringify(d));
};
const fieldOf = (p: unknown) => ((p as { fields?: Record<string, string> }).fields || {}).r0aField;
const notice = () => document.querySelector('[data-testid="om-newer-elsewhere"]');
const reloadSpy = () => navigations();
// With Date faked, Date.now stands still: wait by rounds, not by the clock.
const untilRounds = async (cond: () => boolean, what: string, rounds = 200) => {
  for (let i = 0; i < rounds && !cond(); i++) await flush(20);
  if (!cond()) throw new Error('timed out waiting for ' + what);
};
const pollOnce = async () => {
  await act(async () => {
    vi.advanceTimersByTime(15000);
  });
};

describe('PR #79 r6 M1: a landed save that carried someone else\'s held work clears their mark (T19)', () => {
  const A_MAIL = 'someone.else@motorcontrols.com';
  const B_MAIL = 'writer@motorcontrols.com';

  // A holds X with an edit and leaves (signs out); this browser keeps A's copy and A's mark.
  const aHoldsX = async () => {
    await open(X, { status: 503, email: A_MAIL });
    expect(await save()).toEqual({ kind: 'held' });
    editLocalCopy(X, 'A held edit');
    await closeBuilder();
    const mark = localStorage.getItem(owedServerSaveKey(X));
    expect(mark).not.toBeNull();
    return mark;
  };

  it("B opens X (A's edit loads from this browser), nothing posts by itself; B's Change # in the open builder saves A's edit, clears A's mark and goes through", async () => {
    await aHoldsX();
    getDraft = { fields: { r0aField: 'older server copy' }, ctx: { documentNumber: X, projectType: 'TRT' }, updatedAt: '2026-01-01T00:00:00.000Z' };
    await open(X, { email: B_MAIL });
    await flush(400);
    expect(posts).toHaveLength(0);
    // Change # from the builder: the open builder saves first (the same save as Save Draft).
    const dialogHost = document.createElement('div');
    document.body.appendChild(dialogHost);
    const dialogRoot = createRoot(dialogHost);
    const Z = 'MCI-TRT-9999997-R0AW-Z-OMM-REV0';
    await act(async () => {
      dialogRoot.render(createElement(RenameDocumentDialog, { open: true, from: X, initialCtx: { projectType: 'TRT' }, onRenamed: () => {}, onClose: () => {} }));
    });
    await act(async () => [...dialogHost.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Correct this draft')!.click());
    const input = dialogHost.querySelector('input[type=text]') as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      setter.call(input, Z);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => [...dialogHost.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Save corrected number')!.click());
    await until(() => renames.length > 0 || !!dialogHost.querySelector('p.text-red-700'), 'the dialog outcome');
    const err = dialogHost.querySelector('p.text-red-700')?.textContent || '';
    expect(err).toBe('');
    expect(posts.map(fieldOf)).toEqual(['A held edit']);
    expect(localStorage.getItem(owedServerSaveKey(X))).toBeNull();
    expect(renames).toEqual([{ from: X, to: Z, ctx: expect.any(Object) }]);
    act(() => dialogRoot.unmount());
  });

  it("B's Save Draft sends A's edit and clears A's mark, so Change # and Issue revision are free again", async () => {
    await aHoldsX();
    await open(X, { email: B_MAIL });
    await flush(300);
    expect(posts).toHaveLength(0);
    expect(await save()).toEqual({ kind: 'saved', drive: false });
    expect(posts.map(fieldOf)).toEqual(['A held edit']);
    expect(localStorage.getItem(owedServerSaveKey(X))).toBeNull();
    expect(hasOwedServerSave(X, (k) => localStorage.getItem(k), (k) => sessionStorage.getItem(k))).toBe(false);
  });

  it("r7 T19C: B's copy came from a newer server copy; B's Save Draft writes over A's held copy, so A's mark goes with it", async () => {
    await aHoldsX();
    getDraft = { fields: { r0aField: 'newer server copy' }, ctx: { documentNumber: X, projectType: 'TRT' }, updatedAt: new Date(Date.now() + 60_000).toISOString() };
    await open(X, { email: B_MAIL });
    await flush(300);
    expect(await save()).toEqual({ kind: 'saved', drive: false });
    expect(posts.map(fieldOf)).toEqual(['newer server copy']);
    expect(localStorage.getItem(owedServerSaveKey(X))).toBeNull();
  });

  it("r7: A's mark changed after B loaded the book (a later held save); B's save writes over the copy that held it, so it goes", async () => {
    await aHoldsX();
    await open(X, { email: B_MAIL });
    await flush(300);
    markOwedServerSave(X, localStorage, Date.now() - 1, A_MAIL);
    expect(await save()).toEqual({ kind: 'saved', drive: false });
    expect(localStorage.getItem(owedServerSaveKey(X))).toBeNull();
  });

  it("r7 T19C: the dashboard's Open already put the newer server copy here (A's held copy is gone); B's Save Draft drops A's mark", async () => {
    await aHoldsX();
    const serverAt = new Date(Date.now() + 60_000).toISOString();
    // DraftsList.openDraft: server copy newer than this browser's, so it is written here with its updatedAt.
    localStorage.setItem('mci_om_draft_' + X, JSON.stringify({ documentNumber: X, ctx: { documentNumber: X, projectType: 'TRT' }, fields: { r0aField: 'server copy' }, status: 'draft', savedAt: serverAt }));
    getDraft = { fields: { r0aField: 'server copy' }, ctx: { documentNumber: X, projectType: 'TRT' }, updatedAt: serverAt };
    await open(X, { email: B_MAIL });
    await flush(300);
    expect(await save()).toEqual({ kind: 'saved', drive: false });
    expect(posts.map(fieldOf)).toEqual(['server copy']);
    expect(localStorage.getItem(owedServerSaveKey(X))).toBeNull();
  });

  it("r7: B's builder that loaded the server copy kept its copy here: A's mark went with that first save, and stays gone after B reopens and saves", async () => {
    await aHoldsX();
    getDraft = { fields: { r0aField: 'newer server copy' }, ctx: { documentNumber: X, projectType: 'TRT' }, updatedAt: new Date(Date.now() + 60_000).toISOString() };
    await open(X, { email: B_MAIL });
    await flush(300);
    expect(await save()).toEqual({ kind: 'saved', drive: false });
    await closeBuilder();
    // Reopen: this browser's copy (B's, written by that save) is now the newer one.
    getDraft = { fields: { r0aField: 'newer server copy' }, ctx: { documentNumber: X, projectType: 'TRT' }, updatedAt: '2026-01-01T00:00:00.000Z' };
    posts = [];
    await open(X, { email: B_MAIL });
    await flush(300);
    expect(await save()).toEqual({ kind: 'saved', drive: false });
    expect(posts.map(fieldOf)).toEqual(['newer server copy']);
    expect(localStorage.getItem(owedServerSaveKey(X))).toBeNull();
  });

  it('a save that did not land (server error) leaves A\'s mark', async () => {
    const mark = await aHoldsX();
    await open(X, { email: B_MAIL });
    await flush(300);
    postReplies = [{ status: 500, body: { error: 'down' } }];
    expect((await save()).kind).toBe('browser-only');
    expect(localStorage.getItem(owedServerSaveKey(X))).toBe(mark);
  });
});

describe('PR #79 r7 T19C: a save that writes over A\'s held copy here takes A\'s mark with it', () => {
  const A_MAIL = 'someone.else@motorcontrols.com';
  const B_MAIL = 'writer@motorcontrols.com';
  const aHoldsX = async () => {
    await open(X, { status: 503, email: A_MAIL });
    expect(await save()).toEqual({ kind: 'held' });
    editLocalCopy(X, 'A held edit');
    await closeBuilder();
    const mark = localStorage.getItem(owedServerSaveKey(X));
    expect(mark).not.toBeNull();
    return mark;
  };
  const newerServer = () => {
    getDraft = { fields: { r0aField: 'newer server copy' }, ctx: { documentNumber: X, projectType: 'TRT' }, updatedAt: new Date(Date.now() + 60_000).toISOString() };
  };
  const changeNumber = async (from: string, to: string) => {
    const dialogHost = document.createElement('div');
    document.body.appendChild(dialogHost);
    const dialogRoot = createRoot(dialogHost);
    await act(async () => {
      dialogRoot.render(createElement(RenameDocumentDialog, { open: true, from, initialCtx: { projectType: 'TRT' }, onRenamed: () => {}, onClose: () => {} }));
    });
    await act(async () => [...dialogHost.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Correct this draft')!.click());
    const input = dialogHost.querySelector('input[type=text]') as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      setter.call(input, to);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const before = renames.length;
    await act(async () => [...dialogHost.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Save corrected number')!.click());
    await until(() => renames.length > before || !!dialogHost.querySelector('p.text-red-700'), 'the dialog outcome');
    const err = dialogHost.querySelector('p.text-red-700')?.textContent || '';
    act(() => dialogRoot.unmount());
    dialogHost.remove();
    return err;
  };

  it("T19C: B opens X (newer server copy wins), Change # in the open builder: B's save lands over A's copy, A's mark goes, the move goes through", async () => {
    await aHoldsX();
    newerServer();
    await open(X, { email: B_MAIL });
    await flush(300);
    expect(posts).toHaveLength(0);
    expect(await changeNumber(X, 'MCI-TRT-9999997-R0AW-Z7-OMM-REV0')).toBe('');
    expect(posts.map(fieldOf)).toEqual(['newer server copy']);
    expect(localStorage.getItem(owedServerSaveKey(X))).toBeNull();
    expect(renames).toHaveLength(1);
  });

  it("T19C: B's save that does not land still drops A's mark: the copy that held A's work was written over", async () => {
    await aHoldsX();
    newerServer();
    await open(X, { email: B_MAIL });
    await flush(300);
    postReplies = [{ status: 500, body: { error: 'down' } }];
    expect((await save()).kind).toBe('browser-only');
    expect(localStorage.getItem(owedServerSaveKey(X))).toBeNull();
    expect(fieldOf(JSON.parse(localDraft(X) || '{}'))).toBe('newer server copy');
  });

  it("T19C from the dashboard: Change # says open it and Save Draft; doing just that makes Change # work (never an impossible ask)", async () => {
    await aHoldsX();
    newerServer();
    const confirmSpy = vi.spyOn(window, 'confirm').mockImplementation(() => true);
    try {
      expect(await changeNumber(X, 'MCI-TRT-9999997-R0AW-Z8-OMM-REV0')).toBe(OWED_SAVE_WAITING_MESSAGE);
      expect(renames).toHaveLength(0);
      await open(X, { email: B_MAIL });
      await flush(300);
      expect(await save()).toEqual({ kind: 'saved', drive: false });
      await closeBuilder();
      expect(await changeNumber(X, 'MCI-TRT-9999997-R0AW-Z8-OMM-REV0')).toBe('');
      expect(renames).toHaveLength(1);
    } finally {
      confirmSpy.mockRestore();
    }
  });

  it("nothing written over, nothing dropped: B opens X (newer server copy) and closes without saving (AutoSave off): A's mark and held copy stay", async () => {
    const mark = await aHoldsX();
    newerServer();
    await open(X, { email: B_MAIL });
    await flush(300);
    await closeBuilder();
    expect(posts).toHaveLength(0);
    expect(localStorage.getItem(owedServerSaveKey(X))).toBe(mark);
    expect(fieldOf(JSON.parse(localDraft(X) || '{}'))).toBe('A held edit');
  });

  it("B's screen carries A's held work (loaded from A's copy): keeping B's copy here keeps A's mark until a save lands", async () => {
    const mark = await aHoldsX();
    await open(X, { email: B_MAIL });
    await flush(300);
    localStorage.setItem('mci_carta_autosave', '1');
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('pagehide'));
    });
    expect(localStorage.getItem(owedServerSaveKey(X))).toBe(mark);
  });

  it("my own mark is never dropped when my copy is written over (only another person's): a failed save keeps it owed", async () => {
    await open(X, { status: 503, email: B_MAIL });
    expect(await save()).toEqual({ kind: 'held' });
    await closeBuilder();
    const mark = localStorage.getItem(owedServerSaveKey(X));
    expect(mark).not.toBeNull();
    newerServer();
    postReplies = [{ status: 500, body: { error: 'down' } }, { status: 500, body: { error: 'down' } }];
    await open(X, { email: B_MAIL });
    await until(() => posts.length >= 1, 'my owed save');
    await flush(300);
    expect(localStorage.getItem(owedServerSaveKey(X))).toBe(mark);
  });

  const renameInBuilder = async (Z: string) => {
    await act(async () => [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Change number')!.click());
    await act(async () => [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Correct this draft')!.click());
    const input = [...document.querySelectorAll('input[type=text]')].find((i) => (i as HTMLInputElement).value === X || (i as HTMLInputElement).placeholder) as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      setter.call(input, Z);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const before = renames.length;
    await act(async () => [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Save corrected number')!.click());
    await until(() => renames.length > before, 'the rename');
    await flush(200);
  };

  it("guard on the drop too: after Change number in the builder (X -> Z in this mount), a mark of someone else already on Z is dropped by Z's save (this screen carried X's mark, not Z's)", async () => {
    const markX = await aHoldsX();
    await open(X, { email: B_MAIL });
    await flush(300);
    const Z = 'MCI-TRT-9999997-R0AW-Z6-OMM-REV0';
    await renameInBuilder(Z);
    expect(document.body.textContent).toContain(Z);
    localStorage.setItem(owedServerSaveKey(Z), markX!);
    posts = [];
    expect(await save()).toEqual({ kind: 'saved', drive: false });
    expect(docOf(posts[0])).toBe(Z);
    expect(localStorage.getItem(owedServerSaveKey(Z))).toBeNull();
  });

  it("nothing is dropped while who is signed in is not known: a failed save with no session keeps A's mark", async () => {
    const mark = await aHoldsX();
    newerServer();
    postReplies = [{ status: 500, body: { error: 'down' } }, { status: 500, body: { error: 'down' } }];
    await open(X);
    await flush(300);
    if (posts.length === 0) expect((await save()).kind).toBe('browser-only');
    await flush(200);
    expect(posts.length).toBeGreaterThanOrEqual(1);
    expect(localStorage.getItem(owedServerSaveKey(X))).toBe(mark);
  });

  it("a mark left at sign-in records the copy that holds its work: B opens it from this browser and a failed save keeps it", async () => {
    const nav = reloadSpy();
    try {
      await open(X, { email: A_MAIL });
      await flush(300);
      postReplies = [{ status: 401, body: {} }];
      expect(await save()).toEqual({ kind: 'needs-sign-in' });
      await closeBuilder();
    } finally {
      nav.restore();
    }
    const mark = localStorage.getItem(owedServerSaveKey(X));
    expect(mark).not.toBeNull();
    posts = [];
    postReplies = [{ status: 500, body: { error: 'down' } }];
    await open(X, { email: B_MAIL });
    await flush(300);
    expect((await save()).kind).toBe('browser-only');
    expect(localStorage.getItem(owedServerSaveKey(X))).toBe(mark);
  });

  it("R5 guard: after Change number in the builder (ctx moves X -> Z in this mount), a mark that shows up on Z while Z's save is in flight is not taken as carried from X", async () => {
    const markX = await aHoldsX();
    await open(X, { email: B_MAIL });
    await flush(300);
    const Z = 'MCI-TRT-9999997-R0AW-Z5-OMM-REV0';
    // Change number in the builder itself: its save carries A's work (clears A's X mark), then the move.
    await act(async () => [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Change number')!.click());
    await act(async () => [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Correct this draft')!.click());
    const input = [...document.querySelectorAll('input[type=text]')].find((i) => (i as HTMLInputElement).value === X || (i as HTMLInputElement).placeholder) as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      setter.call(input, Z);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Save corrected number')!.click());
    await until(() => renames.length === 1, 'the rename');
    await flush(200);
    expect(localStorage.getItem(owedServerSaveKey(X))).toBeNull();
    expect(document.body.textContent).toContain(Z);
    // Z's save: its POST waits; meanwhile a mark with the very same text as A's old X mark lands on Z.
    const d = deferred();
    postReplies = [d.promise];
    posts = [];
    let r: SaveResult | null = null;
    let p: Promise<void> = Promise.resolve();
    await act(async () => {
      p = requestSave().then((x) => {
        r = x;
      });
    });
    await until(() => posts.length === 1, "Z's POST");
    expect(docOf(posts[0])).toBe(Z);
    localStorage.setItem(owedServerSaveKey(Z), markX!);
    await act(async () => {
      d.resolve({ status: 200, body: { ok: true, source: 'db' } });
      await p;
    });
    expect(r).toEqual({ kind: 'saved', drive: false });
    expect(localStorage.getItem(owedServerSaveKey(Z))).toBe(markX);
  });
});

describe('PR #79 r6 S1: hold lift and load compare in server time (Date header)', () => {
  const B0 = Date.parse('2026-10-21T20:00:00.000Z');

  it('T18S: this tab 120 s fast, the book saved elsewhere after the held save: warns, no reload, nothing lost', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    vi.setSystemTime(B0);
    serverSkewMs = -120_000;
    await open(X, { status: 503 });
    expect(await save()).toEqual({ kind: 'held' });
    const nav = reloadSpy();
    pollStatus = 200;
    // Saved elsewhere 60 s after the held save, in server time (which is 120 s behind this tab).
    getDraft = { fields: {}, ctx: { documentNumber: X, projectType: 'TRT' }, updatedAt: new Date(B0 - 120_000 + 60_000).toISOString() };
    await pollOnce();
    await untilRounds(() => !!notice() || nav.count() > 0, 'the hold lift');
    expect(nav.count()).toBe(0);
    expect(notice()?.textContent).toContain(NEWER_ELSEWHERE_MESSAGE);
    nav.restore();
  });

  it('T18N: this tab 300 s slow, own save just before the hold, nothing saved elsewhere: no notice, reloads; the reload keeps the held edit and sends it', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    vi.setSystemTime(B0);
    serverSkewMs = 300_000;
    await open(X, { status: 503 });
    expect(await save()).toEqual({ kind: 'held' });
    editLocalCopy(X, 'own held edit');
    const nav = reloadSpy();
    pollStatus = 200;
    // This tab's own server save 10 s before the held save, in server time (300 s ahead of this tab).
    const ownSave = new Date(B0 + 300_000 - 10_000).toISOString();
    getDraft = { fields: { r0aField: 'server copy' }, ctx: { documentNumber: X, projectType: 'TRT' }, updatedAt: ownSave };
    await pollOnce();
    await untilRounds(() => !!notice() || nav.count() > 0, 'the hold lift');
    expect(notice()).toBeNull();
    expect(nav.count()).toBe(1);
    nav.restore();
    // The reload: this browser's copy (own held edit) is newer in server time and is kept and sent.
    await closeBuilder();
    getStatus = 200;
    window.history.replaceState({}, '', '/om-builder?doc=' + X);
    const host = document.createElement('div');
    document.body.appendChild(host);
    await act(async () => {
      root = createRoot(host);
      root.render(createElement(OmBuilder));
    });
    await untilRounds(() => results.length >= 2, 'the owed save after the reload');
    expect(posts.map(fieldOf)).toEqual(['own held edit']);
    expect(localStorage.getItem(owedServerSaveKey(X))).toBeNull();
  });

  it('clocks that agree: a server copy saved just before the held save still reloads (no false notice)', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    vi.setSystemTime(B0);
    serverSkewMs = 0;
    await open(X, { status: 503 });
    expect(await save()).toEqual({ kind: 'held' });
    const nav = reloadSpy();
    pollStatus = 200;
    getDraft = { fields: {}, ctx: { documentNumber: X, projectType: 'TRT' }, updatedAt: new Date(B0 - 5_000).toISOString() };
    await pollOnce();
    await untilRounds(() => !!notice() || nav.count() > 0, 'the hold lift');
    expect(notice()).toBeNull();
    expect(nav.count()).toBe(1);
    nav.restore();
  });
});

describe('PR #79 r6: owed-save and notice wiring mutants (X5, X6, X9, X10, X11)', () => {
  const ME = 'writer@motorcontrols.com';
  const showNotice = async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    await open(X, { status: 503 });
    expect(await save()).toEqual({ kind: 'held' });
    pollStatus = 200;
    getDraft = { fields: {}, ctx: { documentNumber: X, projectType: 'TRT' }, updatedAt: new Date(Date.now() + 60_000).toISOString() };
    await act(async () => {
      vi.advanceTimersByTime(15000);
    });
    await until(() => !!notice(), 'the warning');
  };

  it('X5: my owed save runs once the sign-in arrives after the book has loaded', async () => {
    markOwedServerSave(X, localStorage, 1, ME);
    getStatus = 200;
    window.history.replaceState({}, '', '/om-builder?doc=' + X);
    const host = document.createElement('div');
    document.body.appendChild(host);
    const loading = { data: null, status: 'loading' as const, update: async () => null };
    await act(async () => {
      root = createRoot(host);
      root.render(createElement(SessionContext.Provider, { value: loading }, createElement(OmBuilder)));
    });
    await until(() => gets >= 1, 'the open GET');
    await flush(300);
    expect(posts).toHaveLength(0);
    await act(async () => {
      root!.render(createElement(SessionContext.Provider, { value: session(ME) }, createElement(OmBuilder)));
    });
    await until(() => results.length === 1, 'the owed save');
    expect(posts.map(docOf)).toEqual([X]);
    expect(localStorage.getItem(owedServerSaveKey(X))).toBeNull();
  });

  it('X6: the warning goes by the first held save (saved elsewhere between two held saves)', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    const t0 = Date.parse('2026-10-21T20:00:00.000Z');
    vi.setSystemTime(t0);
    await open(X, { status: 503 });
    expect(await save()).toEqual({ kind: 'held' });
    vi.setSystemTime(t0 + 60_000);
    expect(await save()).toEqual({ kind: 'held' });
    const nav = reloadSpy();
    pollStatus = 200;
    getDraft = { fields: {}, ctx: { documentNumber: X, projectType: 'TRT' }, updatedAt: new Date(t0 + 30_000).toISOString() };
    await pollOnce();
    await untilRounds(() => !!notice() || nav.count() > 0, 'the hold lift');
    expect(nav.count()).toBe(0);
    expect(notice()).not.toBeNull();
    nav.restore();
  });

  it('X9: Load the newer copy: leaving the page does not write this browser\'s copy back (AutoSave on)', async () => {
    await showNotice();
    localStorage.setItem('mci_carta_autosave', '1');
    const nav = reloadSpy();
    const btn = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Load newer copy')!;
    await act(async () => btn.click());
    expect(localDraft(X)).toBeNull();
    await act(async () => {
      window.dispatchEvent(new Event('pagehide'));
      window.dispatchEvent(new Event('beforeunload'));
    });
    expect(localDraft(X)).toBeNull();
    nav.restore();
  });

  it('X10: turning AutoSave on while the warning shows posts nothing', async () => {
    await showNotice();
    localStorage.setItem('mci_carta_autosave', '1');
    await act(async () => {
      window.dispatchEvent(new Event(OM_AUTOSAVE_EVENT));
    });
    await flush(300);
    expect(posts).toHaveLength(0);
    expect(notice()).not.toBeNull();
  });

  it('X11: a Save Draft that lands text-only also clears the warning', async () => {
    await showNotice();
    postReplies = [
      { status: 413, body: { error: 'Payload too large' } },
      { status: 200, body: { ok: true, source: 'db' } },
    ];
    expect(await save()).toEqual({ kind: 'saved-text-only' });
    expect(notice()).toBeNull();
  });
});

describe('real OmBuilder: a save refused because the revision is superseded (F8)', () => {
  const MSG = 'This revision is superseded by REV B. Open REV B to edit.';
  const banner = () => document.querySelector<HTMLElement>('[data-testid="om-superseded"]');
  const statusLine = () => document.querySelector<HTMLElement>('#om-doc-strip span[aria-live="polite"]');
  const chip = () => document.querySelector<HTMLElement>('[data-testid="om-save-chip"]');

  it('superseded while open: the book turns read-only with the bar (no amber alert); nothing saves after', async () => {
    await open(X);
    postReplies = [{ status: 409, body: { error: MSG, code: 'SUPERSEDED' } }];
    // The re-read after the refusal names the Current revision for the bar.
    getExtra = { superseded: { currentRevision: 'B', currentNumber: 'MCI-OM-REV-B' } };
    expect(await save()).toEqual({ kind: 'browser-only', reason: MSG, status: 409, code: 'SUPERSEDED' });
    await flush(40);
    expect(banner()).toBeNull();
    const bar = document.querySelector<HTMLElement>('[data-testid="om-superseded-readonly"]');
    expect(bar).not.toBeNull();
    expect(bar!.textContent).toContain('Open REV B');
    expect(document.querySelector('[data-om-readonly]')).not.toBeNull();
    // The chip says the revision is read-only; the Check row is gone; the status line stays quiet.
    expect(chip()!.dataset.state).toBe('read-only');
    expect(document.querySelector('[data-testid="om-check-panel"]')).toBeNull();
    expect(statusLine()!.textContent).toBe('');
    const before = posts.length;
    await save();
    await flush(20);
    expect(posts.length).toBe(before);
  });

  const supersedeMidSession = async (unsaved: boolean) => {
    await open(X, { unsaved });
    postReplies = [{ status: 409, body: { error: MSG, code: 'SUPERSEDED' } }];
    getExtra = { superseded: { currentRevision: 'B', currentNumber: 'MCI-OM-REV-B' } };
    await save();
    await flush(40);
    return document.querySelector<HTMLElement>('[data-testid="om-superseded-readonly"]')!;
  };

  it("S9: superseded mid-session with unsaved edits: the bar says the last changes weren't saved and offers the builder's Export working copy", async () => {
    const clicks: string[] = [];
    const realCreate = URL.createObjectURL;
    URL.createObjectURL = () => 'blob:test';
    URL.revokeObjectURL = () => undefined;
    const realClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      clicks.push(this.download);
    };
    try {
      const bar = await supersedeMidSession(true);
      expect(bar.querySelector('[data-testid="om-superseded-unsent"]')!.textContent!.trim()).toBe("Your last changes weren't saved.");
      const exp = bar.querySelector<HTMLButtonElement>('[data-testid="om-superseded-export"]')!;
      expect(exp.textContent).toBe('Export working copy');
      // The link sits before Copy to new number, then Open REV B.
      const order = [...bar.querySelectorAll('button, a')].map((e) => e.getAttribute('data-testid'));
      expect(order).toEqual(['om-superseded-export', 'om-superseded-copy', 'om-superseded-open-current']);
      const before = posts.length;
      await act(async () => {
        exp.click();
      });
      await flush(40);
      // The existing export: one .json download of this page's working copy, nothing sent to the server.
      expect(clicks).toHaveLength(1);
      expect(clicks[0]).toMatch(/\.json$/);
      expect(posts.length).toBe(before);
    } finally {
      URL.createObjectURL = realCreate;
      HTMLAnchorElement.prototype.click = realClick;
    }
  });

  it('S9: superseded mid-session with nothing unsaved: no unsaved line and no Export in the bar', async () => {
    const bar = await supersedeMidSession(false);
    expect(bar.textContent).toContain('Open REV B');
    expect(bar.querySelector('[data-testid="om-superseded-unsent"]')).toBeNull();
    expect(bar.querySelector('[data-testid="om-superseded-export"]')).toBeNull();
    expect(bar.textContent).not.toContain("weren't saved");
  });

  it('normal saves: the chip says Saved with the time, then Not saved with Retry after a 500; no alert shows', async () => {
    await open(X);
    postReplies = [{ status: 200, body: { ok: true, source: 'db' } }, { status: 500, body: { error: 'Server said 500.' } }];
    await save();
    await flush(20);
    expect(chip()!.dataset.state).toBe('saved');
    expect(chip()!.textContent).toMatch(/^\u2713Saved \u00b7 \d{1,2}:\d{2}/);
    expect(statusLine()!.textContent).toBe('');
    expect(banner()).toBeNull();
    await save();
    await flush(20);
    expect(chip()!.dataset.state).toBe('not-saved');
    expect(chip()!.className).toContain('text-[#C41230]');
    expect(chip()!.querySelector('[data-testid="om-save-chip-retry"]')).not.toBeNull();
    expect(banner()).toBeNull();
  });
});

describe('the page with edits it could not save (superseded mid-session): Export first, leaving asks, a copy stays here (M2)', () => {
  const MSG = 'This revision is superseded by REV B. Open REV B to edit.';
  const bar = () => document.querySelector<HTMLElement>('[data-testid="om-superseded-readonly"]')!;
  const dialog = () => document.querySelector<HTMLElement>('[data-testid="om-leave-unsent"]');
  const btn = (host: ParentNode, text: string) => [...host.querySelectorAll<HTMLElement>('button')].find((b) => b.textContent === text)!;
  let blobs: Blob[] = [];
  let realCreate: typeof URL.createObjectURL;
  let realRevoke: typeof URL.revokeObjectURL;
  let realClick: typeof HTMLAnchorElement.prototype.click;
  beforeEach(() => {
    blobs = [];
    realCreate = URL.createObjectURL;
    realRevoke = URL.revokeObjectURL;
    realClick = HTMLAnchorElement.prototype.click;
    URL.createObjectURL = (b: Blob | MediaSource) => {
      blobs.push(b as Blob);
      return 'blob:test';
    };
    URL.revokeObjectURL = () => undefined;
    // The export's download link: kept off jsdom's navigation.
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      if (!this.download) realClick.call(this);
    };
  });
  afterEach(() => {
    URL.createObjectURL = realCreate;
    URL.revokeObjectURL = realRevoke;
    HTMLAnchorElement.prototype.click = realClick;
  });
  const readBlob = (b: Blob) =>
    new Promise<string>((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.readAsText(b);
    });

  /** The real page (OmBuilderClient + OmBuilder): type an edit, then a save is refused as superseded. */
  const editThenSupersede = async () => {
    getDraft = { fields: { r0aField: 'Stored text' }, ctx: { documentNumber: X, projectType: 'TRT' }, updatedAt: '2026-11-20T12:00:00.000Z' };
    window.history.replaceState({}, '', '/om-builder?doc=' + X);
    const host = document.createElement('div');
    document.body.appendChild(host);
    await act(async () => {
      root = createRoot(host);
      root.render(createElement(OmBuilderClient));
    });
    await until(() => gets >= 1 && !!document.querySelector('[data-om-section] [contenteditable="true"]'), 'the open book');
    await flush(50);
    const ed = document.querySelector<HTMLElement>('[data-om-section] [contenteditable="true"]')!;
    await act(async () => {
      ed.innerHTML = 'Unsent edit';
      ed.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await flush(30);
    postReplies = [{ status: 409, body: { error: MSG, code: 'SUPERSEDED' } }];
    getExtra = { superseded: { currentRevision: 'B', currentNumber: 'MCI-OM-REV-B' } };
    await save();
    await flush(60);
    await until(() => !!document.querySelector('[data-testid="om-superseded-unsent"]'), 'the unsent line');
    return host;
  };
  const exportedJson = async () => JSON.parse(await readBlob(blobs[blobs.length - 1])) as { fields: Record<string, string> };
  const unload = () => {
    const e = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(e);
    return e.defaultPrevented;
  };

  it('Export working copy is the filled primary, Open REV and Copy are outlines; the line is semibold with one space', async () => {
    await editThenSupersede();
    const exp = bar().querySelector<HTMLElement>('[data-testid="om-superseded-export"]')!;
    const openRev = bar().querySelector<HTMLElement>('[data-testid="om-superseded-open-current"]')!;
    const copy = bar().querySelector<HTMLElement>('[data-testid="om-superseded-copy"]')!;
    expect(exp.hasAttribute('data-primary')).toBe(true);
    expect(exp.className).toContain('bg-[#1565A3]');
    expect(openRev.hasAttribute('data-primary')).toBe(false);
    expect(openRev.className).toContain('bg-white');
    expect(copy.className).toContain('bg-white');
    const line = bar().querySelector<HTMLElement>('[data-testid="om-superseded-unsent"]')!;
    expect(line.className).toContain('font-semibold');
    expect(line.className).not.toContain('ml-1');
    expect(bar().textContent).toContain("read-only. Your last changes weren't saved.");
    expect(bar().textContent).not.toContain('  ');
  });

  it('the exported file holds the unsent edit; then the line says exported, Open is primary again and nothing asks', async () => {
    await editThenSupersede();
    const before = posts.length;
    await act(async () => bar().querySelector<HTMLElement>('[data-testid="om-superseded-export"]')!.click());
    await flush(30);
    expect(blobs).toHaveLength(1);
    expect(JSON.stringify((await exportedJson()).fields)).toContain('Unsent edit');
    expect(posts.length).toBe(before);
    expect(bar().querySelector('[data-testid="om-superseded-unsent"]')!.textContent!.trim()).toBe(UNSENT_EXPORTED_TEXT);
    expect(bar().querySelector('[data-testid="om-superseded-export-msg"]')!.textContent).toMatch(/^Working copy exported/);
    expect(bar().querySelector('[data-testid="om-superseded-open-current"]')!.hasAttribute('data-primary')).toBe(true);
    expect(unload()).toBe(false);
    const nav = navigations();
    try {
      await act(async () => bar().querySelector<HTMLElement>('[data-testid="om-superseded-open-current"]')!.click());
      expect(dialog()).toBeNull();
      expect(nav.count()).toBe(1);
    } finally {
      nav.restore();
    }
  });

  it('S10: the bar shows Exporting… while it runs, then the result; a refusal is red and keeps the guards', async () => {
    // The bar alone, answering the snapshot request with a book that has no section text.
    const answer = (e: Event) => {
      (e as CustomEvent<{ draft?: unknown }>).detail.draft = { documentNumber: X, projectType: 'TRT', docType: 'OMM', fields: {} };
    };
    window.addEventListener(OM_SNAPSHOT_EVENT, answer);
    const host = document.createElement('div');
    document.body.appendChild(host);
    try {
      resetUnsent();
      markUnsent();
      await act(async () => {
        root = createRoot(host);
        root.render(createElement(OmSupersededBar, { documentNumber: X, info: { currentRevision: 'B', currentNumber: 'MCI-OM-REV-B' } }));
      });
      const exp = host.querySelector<HTMLButtonElement>('[data-testid="om-superseded-export"]')!;
      let running: Promise<boolean> | null = null;
      act(() => {
        running = exportUnsent();
      });
      expect(exp.textContent).toBe('Exporting\u2026');
      expect(exp.disabled).toBe(true);
      expect(host.querySelector('[data-testid="om-superseded-export-msg"]')!.textContent).toBe('Exporting\u2026');
      await act(async () => {
        await running;
      });
      const msg = host.querySelector<HTMLElement>('[data-testid="om-superseded-export-msg"]')!;
      expect(msg.textContent).toBe('Export refused. The open book has no section text.');
      expect(msg.className).toContain('text-[#C41230]');
      expect(msg.getAttribute('role')).toBe('alert');
      expect(blobs).toHaveLength(0);
      expect(exp.textContent).toBe('Export working copy');
      // Not exported: leaving still asks.
      expect(unsentGuardActive()).toBe(true);
      expect(host.querySelector('[data-testid="om-superseded-export"]')!.hasAttribute('data-primary')).toBe(true);
    } finally {
      window.removeEventListener(OM_SNAPSHOT_EVENT, answer);
      resetUnsent();
    }
  });

  for (const path of ['Open REV', 'Copy to new number', 'a header link'] as const) {
    it(`${path} asks first: Cancel stays, Leave goes, Export exports the edit then goes`, async () => {
      await editThenSupersede();
      const prompt = vi.spyOn(window, 'prompt').mockReturnValue(null);
      const push = vi.fn();
      const nav = navigations();
      const target = () =>
        path === 'Open REV'
          ? bar().querySelector<HTMLElement>('[data-testid="om-superseded-open-current"]')!
          : path === 'Copy to new number'
            ? bar().querySelector<HTMLElement>('[data-testid="om-superseded-copy"]')!
            : document.querySelector<HTMLElement>('header a')!;
      const went = () => (path === 'Open REV' ? nav.count() : path === 'Copy to new number' ? prompt.mock.calls.length : push.mock.calls.length + nav.count());
      try {
        await act(async () => target().dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })));
        expect(dialog()!.textContent).toContain("Your last changes weren't saved.");
        expect(dialog()!.textContent).toContain(UNSENT_LEAVE_QUESTION);
        expect([...dialog()!.querySelectorAll('button')].map((b) => b.textContent).slice(-3)).toEqual(['Cancel', 'Leave without them', 'Export working copy']);
        expect(went()).toBe(0);
        // Cancel: stays, nothing exported.
        await act(async () => btn(dialog()!, 'Cancel').click());
        expect(dialog()).toBeNull();
        expect(went()).toBe(0);
        expect(blobs).toHaveLength(0);
        // Leave without them: goes; the guard is still up for the next try.
        await act(async () => target().dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })));
        await act(async () => btn(dialog()!, 'Leave without them').click());
        await flush(10);
        expect(dialog()).toBeNull();
        if (path !== 'a header link') expect(went()).toBe(1);
        const afterLeave = went();
        // Export working copy: the file holds the edit, then it goes, and nothing asks any more.
        await act(async () => target().dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })));
        await act(async () => btn(dialog()!, 'Export working copy').click());
        await flush(30);
        expect(blobs).toHaveLength(1);
        expect(JSON.stringify((await exportedJson()).fields)).toContain('Unsent edit');
        expect(dialog()).toBeNull();
        if (path !== 'a header link') expect(went()).toBe(afterLeave + 1);
        expect(unload()).toBe(false);
      } finally {
        nav.restore();
        prompt.mockRestore();
      }
    });
  }

  it('reload / close: the unload prompt is raised until the edits are exported', async () => {
    await editThenSupersede();
    expect(unload()).toBe(true);
    await act(async () => bar().querySelector<HTMLElement>('[data-testid="om-superseded-export"]')!.click());
    await flush(30);
    expect(unload()).toBe(false);
  });

  it('backstop: the edits are kept in this browser when the page turns read-only, and stay through Leave, Open REV, Copy and unload', async () => {
    await editThenSupersede();
    const kept = () => JSON.stringify((JSON.parse(localDraft(X) || '{}') as { fields?: unknown }).fields || {});
    expect(kept()).toContain('Unsent edit');
    const prompt = vi.spyOn(window, 'prompt').mockReturnValue(null);
    const nav = navigations();
    try {
      for (const sel of ['[data-testid="om-superseded-open-current"]', '[data-testid="om-superseded-copy"]']) {
        await act(async () => bar().querySelector<HTMLElement>(sel)!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })));
        await act(async () => btn(dialog()!, 'Leave without them').click());
        await flush(10);
        expect(kept()).toContain('Unsent edit');
      }
      await act(async () => {
        window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
        window.dispatchEvent(new Event('pagehide'));
      });
      await flush(700);
      expect(kept()).toContain('Unsent edit');
    } finally {
      nav.restore();
      prompt.mockRestore();
    }
  });

  it('backstop on reload: the superseded book opens read-only showing the kept edits, with Export first and the guards up (localCopyWins, never sent)', async () => {
    localStorage.setItem(
      'mci_om_draft_' + X,
      JSON.stringify({ documentNumber: X, fields: { r0aField: 'Unsent edit' }, ctx: { documentNumber: X, projectType: 'TRT' }, savedAt: '2026-11-23T12:00:00.000Z' })
    );
    getDraft = { fields: { r0aField: 'Stored text' }, ctx: { documentNumber: X, projectType: 'TRT' }, updatedAt: '2026-11-20T12:00:00.000Z' };
    getExtra = { superseded: { currentRevision: 'B', currentNumber: 'MCI-OM-REV-B' } };
    // The real page (OmBuilderClient + OmBuilder), as after a reload.
    window.history.replaceState({}, '', '/om-builder?doc=' + X);
    const host = document.createElement('div');
    document.body.appendChild(host);
    await act(async () => {
      root = createRoot(host);
      root.render(createElement(OmBuilderClient));
    });
    await until(() => !!document.querySelector('[data-testid="om-superseded-unsent"]'), 'the unsent line');
    await flush(700);
    expect(document.getElementById('om-canvas-root')!.hasAttribute('inert')).toBe(true);
    expect(bar().querySelector('[data-testid="om-superseded-export"]')!.hasAttribute('data-primary')).toBe(true);
    expect(unload()).toBe(true);
    expect(posts).toHaveLength(0);
    // The export reads the live page: the kept edit is what the page holds.
    await act(async () => bar().querySelector<HTMLElement>('[data-testid="om-superseded-export"]')!.click());
    await flush(30);
    expect(JSON.stringify((await exportedJson()).fields)).toContain('Unsent edit');
    expect(localDraft(X)).toContain('Unsent edit');
  });
});

describe('real OmBuilder: the save-state chip and the save overlay (D-P0-1, spec rev1)', () => {
  const statusLine = () => document.querySelector<HTMLElement>('#om-doc-strip span[aria-live="polite"]');
  const overlay = () => document.querySelector<HTMLElement>('[data-testid="om-save-overlay"]');
  const chip = () => document.querySelector<HTMLElement>('[data-testid="om-save-chip"]');

  it('Save Draft that lands: the chip says Saved with the time, and the status line repeats nothing', async () => {
    await open(X);
    expect(await save()).toEqual({ kind: 'saved', drive: false });
    await flush(20);
    expect(chip()!.dataset.state).toBe('saved');
    expect(chip()!.textContent).toContain('Saved \u00b7 ');
    expect(statusLine()!.textContent).toBe('');
  });

  it('the chip says Saving\u2026 while a save runs, in the same fixed-width spot', async () => {
    await open(X);
    const width = chip()!.className.match(/w-\[[^\]]+\]/)?.[0];
    expect(width).toBeTruthy();
    const d = deferred();
    postReplies = [d.promise];
    let r: Promise<SaveResult> | null = null;
    await act(async () => {
      r = requestSave();
    });
    await flush(20);
    expect(chip()!.dataset.state).toBe('saving');
    expect(chip()!.textContent).toContain('Saving\u2026');
    expect(chip()!.className).toContain(width!);
    d.resolve({ status: 200, body: { ok: true, source: 'db' } });
    await act(async () => {
      await r;
    });
    await flush(20);
    expect(chip()!.dataset.state).toBe('saved');
    expect(chip()!.className).toContain(width!);
  });

  it('a failed save: the chip turns red with the reason in its tooltip and stays red until a save lands', async () => {
    await open(X);
    postReplies = [{ status: 500, body: { error: 'Someone else saved this book. Reload to see their changes.' } }];
    expect((await save()).kind).toBe('browser-only');
    await flush(20);
    expect(chip()!.dataset.state).toBe('not-saved');
    expect(chip()!.textContent).toContain('Not saved: kept in this browser');
    expect(chip()!.getAttribute('title')).toContain("Couldn't save.");
    await flush(2500);
    expect(chip()!.dataset.state).toBe('not-saved');
    expect(await save()).toEqual({ kind: 'saved', drive: false });
    await flush(20);
    expect(chip()!.dataset.state).toBe('saved');
  });

  it('the chip Retry runs the save again', async () => {
    await open(X);
    postReplies = [{ status: 503, body: { error: 'down' } }];
    expect((await save()).kind).toBe('browser-only');
    await flush(20);
    const retry = chip()!.querySelector<HTMLButtonElement>('[data-testid="om-save-chip-retry"]')!;
    await act(async () => {
      retry.click();
    });
    await until(() => posts.length === 2, 'the retried post');
    await until(() => chip()!.dataset.state === 'saved', 'Saved', 3000);
  });

  it('AutoSave that lands: the chip says Saved, the page hears the result, and no save overlay', async () => {
    await open(X);
    localStorage.setItem('mci_carta_autosave', '1');
    await act(async () => {
      window.dispatchEvent(new Event(OM_AUTOSAVE_EVENT));
    });
    await until(() => posts.length === 1, 'the AutoSave post');
    await flush(400);
    expect(chip()!.dataset.state).toBe('saved');
    // AutoSave announces start and result like the save command, so the page's unsaved flag can clear.
    expect(events).toEqual(['start', 'result']);
    expect(results).toEqual([{ kind: 'saved', drive: false }]);
    expect(overlay()).toBeNull();
  });

  it('a manual save opens the overlay after 300 ms and Saved follows the server; a plain save does not', async () => {
    await open(X);
    const d = deferred();
    postReplies = [d.promise];
    let r: Promise<SaveResult> | null = null;
    // When the card first appears, timed by a MutationObserver (this jsdom page can be slow under load).
    let shownAt = 0;
    const mo = new MutationObserver(() => {
      if (!shownAt && overlay()) shownAt = Date.now();
    });
    mo.observe(document.body, { childList: true, subtree: true });
    const t0 = Date.now();
    await act(async () => {
      r = requestSave({ manual: true });
    });
    await until(() => !!overlay(), 'the overlay', 3000);
    mo.disconnect();
    expect(shownAt - t0).toBeGreaterThanOrEqual(295);
    expect(overlay()?.dataset.phase).toBe('saving');
    expect(document.getElementById('om-canvas-root')?.getAttribute('aria-busy')).toBe('true');
    d.resolve({ status: 200, body: { ok: true, source: 'db' } });
    await act(async () => {
      await r;
    });
    await flush(700);
    expect(overlay()?.dataset.phase).toBe('saved');
    await flush(1100);
    expect(overlay()).toBeNull();
    const d2 = deferred();
    postReplies = [d2.promise];
    await act(async () => {
      r = requestSave();
    });
    await flush(500);
    expect(overlay()).toBeNull();
    d2.resolve({ status: 200, body: { ok: true, source: 'db' } });
    await act(async () => {
      await r;
    });
  });

  it('a manual save that gets a 409 shows the error card with the refusal, and no Retry', async () => {
    await open(X);
    postReplies = [{ status: 409, body: { error: 'Conflict' } }];
    await act(async () => {
      await requestSave({ manual: true });
    });
    await flush(20);
    expect(overlay()?.dataset.phase).toBe('error');
    expect(overlay()!.textContent).toContain("The server didn't accept this save.");
    expect(overlay()!.textContent).toContain('Conflict');
    expect([...overlay()!.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Export working copy', 'Close']);
  });

  it('a manual save that cannot reach the server: the connection words and Retry, which re-runs the save', async () => {
    await open(X);
    postReplies = [{ status: 503, body: { error: 'Service unavailable' } }];
    await act(async () => {
      await requestSave({ manual: true });
    });
    await flush(20);
    expect(overlay()?.dataset.phase).toBe('error');
    const retry = [...overlay()!.querySelectorAll('button')].find((b) => b.textContent === 'Retry')!;
    expect(document.activeElement).toBe(retry);
    await act(async () => {
      retry.click();
    });
    await until(() => posts.length === 2, 'the retried post');
    await until(() => overlay()?.dataset.phase === 'saved' || !overlay(), 'Saved', 3000);
  });

  it('with the #124 delete: a save of a book deleted from the register says so; Retry is not offered (it cannot work)', async () => {
    await open(X);
    const msg = X + ' is not in the register, so this book was not stored.';
    postReplies = [{ status: 409, body: { error: msg, code: 'NOT_REGISTERED' } }];
    await act(async () => {
      await requestSave({ manual: true });
    });
    await flush(20);
    expect(overlay()?.dataset.phase).toBe('error');
    const names = [...overlay()!.querySelectorAll('button')].map((b) => b.textContent);
    expect(names).not.toContain('Retry');
    expect(overlay()!.textContent).toContain(msg);
    const exportBtn = [...overlay()!.querySelectorAll('button')].find((b) => b.textContent === 'Export working copy')!;
    expect(document.activeElement).toBe(exportBtn);
    expect(chip()!.dataset.state).toBe('not-saved');
  });
});


describe('the newer-copy notice takes focus only after a save the person or the opening page ran', () => {
  const STALE = { status: 409, body: { error: BOOK_STALE_MESSAGE, code: BOOK_STALE_CODE } };
  const box = () => document.querySelector('[data-testid="om-newer-elsewhere"]') as HTMLElement | null;
  const editor = () => {
    const ed = document.createElement('div');
    ed.contentEditable = 'true';
    ed.tabIndex = 0;
    document.body.appendChild(ed);
    ed.focus();
    return ed;
  };

  it('the rule: Save Draft / Ctrl+S / the save on open take focus; AutoSave and the hold lifting do not', () => {
    expect(newerNoticeTakesFocus('save-command')).toBe(true);
    expect(newerNoticeTakesFocus('autosave')).toBe(false);
    expect(newerNoticeTakesFocus('hold-lift')).toBe(false);
  });

  it('a refused AutoSave: role=alert, the caret stays in the editor, and typing there is kept here', async () => {
    await open(X);
    const ed = editor();
    localStorage.setItem('mci_carta_autosave', '1');
    postReplies = [STALE];
    await act(async () => {
      window.dispatchEvent(new Event(OM_AUTOSAVE_EVENT));
    });
    await until(() => !!box(), 'the notice');
    await flush(50);
    expect(box()!.getAttribute('role')).toBe('alert');
    expect(document.activeElement).toBe(ed);
    expect(localDraft(X)).not.toBeNull();
    ed.remove();
  });

  it('a refused Save Draft (manual) moves focus to the notice', async () => {
    await open(X);
    const ed = editor();
    postReplies = [STALE];
    await act(async () => {
      await requestSave({ manual: true });
    });
    await until(() => !!box(), 'the notice');
    await flush(50);
    expect(document.activeElement).toBe(box());
    ed.remove();
  });

  it('a book that opens already stale (its unsent copy refused by the sync on open) focuses the notice', async () => {
    const serverAt = '2026-11-18T10:00:00.000Z';
    getDraft = { fields: { r0aField: 'server copy' }, ctx: { documentNumber: X, projectType: 'TRT' }, updatedAt: serverAt, serverVersion: serverAt };
    localStorage.setItem('mci_om_draft_' + X, JSON.stringify({ documentNumber: X, ctx: { documentNumber: X, projectType: 'TRT' }, fields: { r0aField: 'kept here, never sent' }, status: 'draft', savedAt: new Date().toISOString() }));
    localStorage.setItem('mci_om_base_' + X, '2026-11-18T09:00:00.000Z');
    localStorage.setItem('mci_carta_autosave', '1');
    postReplies = [STALE];
    await open(X);
    await until(() => !!box(), 'the notice');
    await flush(50);
    expect((posts[0] as { baseVersion?: string }).baseVersion).toBe('2026-11-18T09:00:00.000Z');
    expect(document.activeElement).toBe(box());
  });
});


describe('real OmBuilder: a superseded revision opens read-only from the first paint (D-P0-2, P1-5)', () => {
  const S = 'MCI\u2013PS-9999997\u2013RO\u2013WSP\u2013REV0.1';
  const CURRENT = 'MCI\u2013PS-9999997\u2013RO\u2013WSP\u2013REV0.2';
  const openSuperseded = async () => {
    getDraft = { fields: { r0aField: 'Stored text' }, ctx: { documentNumber: S, projectType: 'PS' }, updatedAt: '2026-11-20T12:00:00.000Z' };
    getExtra = { superseded: { currentRevision: '0.2', currentNumber: CURRENT } };
    return open(S);
  };
  const bar = () => document.querySelector<HTMLElement>('[data-testid="om-superseded-readonly"]');
  const chip = () => document.querySelector<HTMLElement>('[data-testid="om-save-chip"]');
  const canvas = () => document.getElementById('om-canvas-root');

  it('shows the bar with Open REV 0.2 and Copy to new number; the canvas is inert and the chip says Read-only', async () => {
    await openSuperseded();
    await until(() => !!bar(), 'the read-only bar');
    expect(bar()!.textContent).toContain('REV 0.1 is superseded by REV 0.2.');
    const openCurrent = bar()!.querySelector<HTMLAnchorElement>('[data-testid="om-superseded-open-current"]')!;
    expect(openCurrent.textContent).toBe('Open REV 0.2');
    expect(openCurrent.getAttribute('href')).toBe('/om-builder?doc=' + encodeURIComponent(CURRENT));
    expect(bar()!.querySelector('[data-testid="om-superseded-copy"]')!.textContent).toBe('Copy to new number');
    expect(canvas()!.hasAttribute('inert')).toBe(true);
    expect(canvas()!.hasAttribute('data-om-readonly')).toBe(true);
    expect(chip()!.dataset.state).toBe('read-only');
  });

  it('nothing saves: Save draft posts nothing and opens no error card; AutoSave posts nothing; nothing is kept in this browser', async () => {
    await openSuperseded();
    await until(() => !!bar(), 'the read-only bar');
    expect(await save()).toEqual({ kind: 'failed', reason: 'read-only' });
    await act(async () => {
      await requestSave({ manual: true });
    });
    localStorage.setItem('mci_carta_autosave', '1');
    await act(async () => {
      window.dispatchEvent(new Event(OM_AUTOSAVE_EVENT));
      window.dispatchEvent(new Event('pagehide'));
    });
    await flush(700);
    expect(posts).toHaveLength(0);
    expect(document.querySelector('[data-testid="om-save-overlay"]')).toBeNull();
    expect(localDraft(S)).toBeNull();
  });

  it('a newer copy kept in this browser is never sent (it is shown read-only with Export; see M2 backstop)', async () => {
    localStorage.setItem(
      'mci_om_draft_' + S,
      JSON.stringify({ documentNumber: S, fields: { r0aField: 'Local edit' }, ctx: { documentNumber: S, projectType: 'PS' }, savedAt: '2026-11-23T12:00:00.000Z' })
    );
    await openSuperseded();
    await until(() => !!bar(), 'the read-only bar');
    await flush(700);
    expect(posts).toHaveLength(0);
    expect(document.body.textContent).not.toContain('Syncing changes');
  });

  it('a Current revision opens as before: no bar, the canvas is editable', async () => {
    getDraft = { fields: {}, ctx: { documentNumber: X, projectType: 'TRT' }, updatedAt: '2026-11-20T12:00:00.000Z' };
    await open(X);
    expect(bar()).toBeNull();
    expect(canvas()!.hasAttribute('inert')).toBe(false);
    expect(chip()!.dataset.state).toBe('saved');
  });
});


describe('a same-number field change rewrites the row: the page saves on the version it left (not a false newer-copy refusal)', () => {
  const V1 = '2026-11-18T09:00:00.000Z';
  const V2 = '2026-11-18T09:05:00.000Z';
  const openAt = async (version: string) => {
    getDraft = { fields: { r0aField: 'server copy' }, ctx: { documentNumber: X, projectType: 'TRT' }, updatedAt: version, serverVersion: version };
    await open(X);
  };
  const lastBase = () => (posts[posts.length - 1] as { baseVersion?: string }).baseVersion;

  it('the next save sends the version the field change left', async () => {
    await openAt(V1);
    await act(async () => {
      announceServerVersion({ documentNumber: X, version: V2, updatedAt: V2 });
    });
    await act(async () => {
      await requestSave({ manual: true });
    });
    expect(lastBase()).toBe(V2);
  });

  it("another book's version is ignored", async () => {
    await openAt(V1);
    await act(async () => {
      announceServerVersion({ documentNumber: X + '.9', version: V2, updatedAt: V2 });
    });
    await act(async () => {
      await requestSave({ manual: true });
    });
    expect(lastBase()).toBe(V1);
  });

  it('a save asked for while the field change is being written waits for it, then goes on the new version', async () => {
    await openAt(V1);
    const end = beginVersionWrite();
    let done = false;
    const saving = requestSave({ manual: true }).then((r) => {
      done = true;
      return r;
    });
    await flush(700);
    expect(posts.length).toBe(0);
    expect(done).toBe(false);
    await act(async () => {
      announceServerVersion({ documentNumber: X, version: V2, updatedAt: V2 });
      end();
    });
    await act(async () => {
      await saving;
    });
    expect(posts.length).toBe(1);
    expect(lastBase()).toBe(V2);
  });
});
