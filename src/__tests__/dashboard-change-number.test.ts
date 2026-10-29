// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';
import { createElement } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

type Row = Record<string, unknown> & { id: string; documentNumber: string };

const db = vi.hoisted(() => ({
  rows: new Map<string, Row>(),
  seq: 0,
  blindFind: '',
}));
const drive = vi.hoisted(() => ({ save: vi.fn(), del: vi.fn(), load: vi.fn(), findId: vi.fn() }));
const reg = vi.hoisted(() => ({
  issue: vi.fn(async (x: { documentNumber: string }) => ({ documentNumber: x.documentNumber })),
}));
const files = vi.hoisted(() => ({ list: [] as { id: string; name: string }[], configured: false }));

const { omManualDraft } = vi.hoisted(() => {
function p2002() {
  return Object.assign(new Error('Unique constraint failed on the fields: (`documentNumber`)'), { code: 'P2002' });
}

  const omManualDraft = {
  findUnique: async ({ where }: { where: { documentNumber: string } }) =>
    db.blindFind === where.documentNumber ? null : db.rows.get(where.documentNumber) ?? null,
  create: async ({ data }: { data: Record<string, unknown> }) => {
    const n = String(data.documentNumber);
    if (db.rows.has(n)) throw p2002();
    const now = new Date();
    const row = { id: 'r' + ++db.seq, createdAt: now, updatedAt: now, ...data, documentNumber: n } as Row;
    db.rows.set(n, row);
    return row;
  },
  upsert: async ({ where, create, update }: { where: { documentNumber: string }; create: Record<string, unknown>; update: Record<string, unknown> }) => {
    const prev = db.rows.get(where.documentNumber);
    if (!prev) return omManualDraft.create({ data: create });
    const row = { ...prev, ...update, updatedAt: new Date() } as Row;
    db.rows.set(where.documentNumber, row);
    return row;
  },
  // Renumbering in place (moveFull): the row keeps its id and createdAt.
  update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
    const prev = [...db.rows.values()].find((r) => r.id === where.id);
    if (!prev) throw new Error('Record to update not found.');
    const n = String(data.documentNumber ?? prev.documentNumber);
    if (n !== prev.documentNumber && db.rows.has(n)) throw p2002();
    const row = { ...prev, ...data, documentNumber: n, updatedAt: new Date() } as Row;
    db.rows.delete(prev.documentNumber);
    db.rows.set(n, row);
    return row;
  },
  deleteMany: async ({ where }: { where: { documentNumber: string } }) => {
    const had = db.rows.delete(where.documentNumber);
    return { count: had ? 1 : 0 };
  },
};
  return { omManualDraft };
});

const who = vi.hoisted(() => ({ email: 'writer@motorcontrols.com' }));
vi.mock('next-auth', () => ({ getServerSession: async () => ({ user: { email: who.email } }) }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@/lib/prisma', () => ({
  isDatabaseConfigured: () => true,
  prisma: {
    omManualDraft,
    // Stand-in for the loose book-number query (same shape as drafts-post-ambiguous).
    $queryRaw: async (...args: unknown[]) => {
      const values = args.slice(1);
      const key = String(values[values.length - 1] || '');
      const norm = (s: string) => s.replace(/[\u2010-\u2015\u2212-]/g, '-').toUpperCase();
      const hits = [...db.rows.values()]
        .filter((r) => norm(String(r.documentNumber)) === key)
        .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
      return hits.map((r) => ({ documentNumber: r.documentNumber, id: r.id }));
    },
    // Interactive transaction with rollback: restore the snapshot if the callback throws.
    $transaction: async (fn: (tx: {
      omManualDraft: typeof omManualDraft;
      $queryRaw: (...a: unknown[]) => Promise<unknown>;
    }) => Promise<unknown>) => {
      const snapshot = new Map(db.rows);
      const queryRaw = async (...args: unknown[]) => {
        const values = args.slice(1);
        const key = String(values[values.length - 1] || '');
        const norm = (s: string) => s.replace(/[\u2010-\u2015\u2212-]/g, '-').toUpperCase();
        const hits = [...db.rows.values()]
          .filter((r) => norm(String(r.documentNumber)) === key)
          .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
        return hits.map((r) => ({ documentNumber: r.documentNumber, id: r.id }));
      };
      try {
        return await fn({ omManualDraft, $queryRaw: queryRaw });
      } catch (err) {
        db.rows = snapshot;
        throw err;
      }
    },
  },
}));
vi.mock('@/lib/drive-drafts', () => ({
  driveDraftsConfigured: () => files.configured,
  saveDraftToDrive: (...a: unknown[]) => drive.save(...a),
  deleteDraftFromDrive: (...a: unknown[]) => drive.del(...a),
  findDraftFileId: (...a: unknown[]) => drive.findId(...a),
  loadDraftFromDrive: (...a: unknown[]) => drive.load(...a),
  listDraftsFromDrive: async () => [],
}));
vi.mock('@/repositories/implementations/prisma-document-register-repository', () => ({
  getPrismaDocumentRegisterRepository: () => ({
    getByDocumentNumber: async () => null,
    getCurrentByBaseKey: async () => null,
    // A move to a new number adds its Current row.
    add: async (e: Record<string, unknown>) => ({ id: 'reg-' + String(e.documentNumber), ...e }),
    remove: async () => {},
    issueNextRevision: (x: { documentNumber: string }) => reg.issue(x),
  }),
}));

import { POST } from '@/app/api/drafts/rename/route';
import { POST as REVISE } from '@/app/api/drafts/revise/route';
import { RegisterRevisionError, REVISION_FROM_AMBIGUOUS_CODE, REVISION_FROM_MISSING_CODE } from '@/lib/draft-number-guard';
import { RenameDocumentDialog, saveSameNumberParameters } from '@/components/RenameDocumentDialog';
import { SessionContext } from 'next-auth/react';
import {
  markOwedServerSave,
  owedServerSaveKey,
  OWED_SAVE_OPEN_HERE_MESSAGE,
  OWED_SAVE_WAITING_MESSAGE,
} from '@/lib/om-save-command';
import {
  answerOpenBookProbes,
  createSaveNowResponder,
  markBookOpenedHere,
  MAYBE_OPEN_IN_OTHER_TAB_CONFIRM,
  OPEN_BOOK_SAVE_EVENT,
  OPEN_BOOK_SAVE_FAILED_MESSAGE,
  OPEN_IN_OTHER_TAB_MESSAGE,
  probeOpenBook,
  requestOpenBookSave,
  sameDocNumber,
  whenIdle,
} from '@/lib/om-open-book-save';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const A = 'MCI-PS-9999997-E2E-OMM-REV0';
const B = 'MCI-PS-9999997-E2E-OMM-REV0.1';
const TRT = 'MCI-TRT-9999997-E2E-OMM-REV0';

function seed(n: string, marker: string, projectType = 'PS') {
  const now = new Date('2026-01-01T00:00:00Z');
  db.rows.set(n, {
    id: 'seed-' + n,
    documentNumber: n,
    templateId: 'ps-go-by',
    ctx: { documentNumber: n, projectType },
    fields: { marker },
    customSections: {},
    mediaMap: {},
    cover: {},
    revisionRows: [],
    status: 'draft',
    createdBy: 'seed@motorcontrols.com',
    updatedBy: 'seed@motorcontrols.com',
    createdAt: now,
    updatedAt: now,
  });
}


// Browser fetch for the dialog: /api/drafts/rename goes to the real route handler in-process.
const calls: string[] = [];
const fetchToRoute = vi.fn(async (url: string, init?: RequestInit) => {
  // The read-only close-register-number lookup the dialog makes while typing: nothing close here.
  if (String(url).startsWith('/api/register/near?')) return new Response('{"suggestion":null}', { status: 200 });
  calls.push(String(url));
  if (String(url) === '/api/drafts/revise') {
    return REVISE(new Request('http://localhost/api/drafts/revise', init) as unknown as NextRequest);
  }
  if (String(url) !== '/api/drafts/rename') return new Response('{}', { status: 404 });
  return POST(new Request('http://localhost/api/drafts/rename', init) as unknown as NextRequest);
});

let root: Root | null = null;
let host: HTMLDivElement;
const onRenamed = vi.fn();
const onClose = vi.fn();

async function openDialog(from: string, initialCtx: Record<string, unknown> = {}) {
  await act(async () => {
    root!.render(createElement(RenameDocumentDialog, { open: true, from, initialCtx, onRenamed, onClose }));
  });
}
const button = (name: string) =>
  [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === name) as HTMLButtonElement;
async function correctTo(next: string) {
  await act(async () => button('Correct this draft').click());
  const input = host.querySelector('input[type=text]') as HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  await act(async () => {
    setter.call(input, next);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const started = Date.now();
  await act(async () => button('Save corrected number').click());
  // The other-tab probe waits up to 1 s for an answer.
  for (let i = 0; i < 300 && !onClose.mock.calls.length && !host.querySelector('p.text-red-700'); i++) {
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
  }
  return Date.now() - started;
}
async function waitForOutcome() {
  for (let i = 0; i < 300 && !onClose.mock.calls.length && !host.querySelector('p.text-red-700'); i++) {
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
  }
}
const shownError = () => host.querySelector('p.text-red-700')?.textContent?.trim() || '';

beforeEach(() => {
  db.rows = new Map();
  db.seq = 0;
  db.blindFind = '';
  files.list = [];
  files.configured = false;
  drive.findId.mockReset().mockResolvedValue(null);
  drive.save.mockReset();
  drive.del.mockReset().mockResolvedValue(false);
  drive.load.mockReset().mockResolvedValue(null);
  calls.length = 0;
  reg.issue.mockReset().mockImplementation(async (x: { documentNumber: string }) => ({ documentNumber: x.documentNumber }));
  onRenamed.mockReset();
  onClose.mockReset();
  vi.stubGlobal('fetch', fetchToRoute);
  localStorage.clear();
  sessionStorage.clear();
  window.history.replaceState({}, '', '/dashboard');
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  host.remove();
  vi.unstubAllGlobals();
});

describe('requestOpenBookSave', () => {
  it('reports none at once when no builder is open', async () => {
    const t = Date.now();
    expect(await requestOpenBookSave()).toBe('none');
    expect(Date.now() - t).toBeLessThan(100);
  });
  it('waits for a builder that claims the request', async () => {
    const onSave = (e: Event) => {
      e.preventDefault();
      setTimeout(() => (e as CustomEvent<{ done: (ok: boolean) => void }>).detail.done(true), 20);
    };
    window.addEventListener(OPEN_BOOK_SAVE_EVENT, onSave);
    try {
      expect(await requestOpenBookSave()).toBe('saved');
    } finally {
      window.removeEventListener(OPEN_BOOK_SAVE_EVENT, onSave);
    }
  });
  it('reports a failed save at once, and a silent builder after the backstop', async () => {
    const fail = (e: Event) => {
      e.preventDefault();
      (e as CustomEvent<{ done: (ok: boolean) => void }>).detail.done(false);
    };
    window.addEventListener(OPEN_BOOK_SAVE_EVENT, fail);
    const t = Date.now();
    expect(await requestOpenBookSave()).toBe('failed');
    expect(Date.now() - t).toBeLessThan(100);
    window.removeEventListener(OPEN_BOOK_SAVE_EVENT, fail);
    const silent = (e: Event) => e.preventDefault();
    window.addEventListener(OPEN_BOOK_SAVE_EVENT, silent);
    expect(await requestOpenBookSave({ timeoutMs: 30 })).toBe('failed');
    window.removeEventListener(OPEN_BOOK_SAVE_EVENT, silent);
  });
});

describe('Change # from the dashboard (no builder open)', () => {
  it('renames straight away through the server route', async () => {
    seed(A, 'a');
    await openDialog(A, { projectType: 'PS' });
    const ms = await correctTo(B);
    expect(shownError()).toBe('');
    expect(ms).toBeLessThan(2000);
    expect(calls).toEqual(['/api/drafts/rename']);
    expect(db.rows.has(A)).toBe(false);
    expect((db.rows.get(B)?.fields as { marker?: string })?.marker).toBe('a');
    expect(onRenamed).toHaveBeenCalledWith(expect.objectContaining({ to: B }));
    // The dashboard stays on the dashboard.
    expect(window.location.pathname).toBe('/dashboard');
  });

  it('shows the server 400 for a division mismatch and writes nothing', async () => {
    // A TRT manual under an older key that is not an MCI number; the dashboard row gives the
    // dialog no division, so only the server can catch the mismatch.
    seed('LEGACY-9999997-E2E', 'p', 'TRT');
    const before = JSON.stringify([...db.rows]);
    await openDialog('LEGACY-9999997-E2E', {});
    await correctTo('MCI-PS-9999997-E2E-OMM-REV0');
    const direct = await POST(
      new Request('http://localhost/api/drafts/rename', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: 'LEGACY-9999997-E2E', to: 'MCI-PS-9999997-E2E-OMM-REV0', ctx: {} }),
      }) as unknown as NextRequest
    );
    const body = (await direct.json()) as { error: string };
    expect(direct.status).toBe(400);
    expect(shownError()).toBe(body.error);
    expect(body.error).toBe('This number is for division PS, but this manual is TRT. Use a TRT number.');
    expect(calls).toEqual(['/api/drafts/rename']);
    expect(JSON.stringify([...db.rows])).toBe(before);
    expect(onRenamed).not.toHaveBeenCalled();
  });

  it('keeps the same refusals as before: same division check, BOOK_EXISTS', async () => {
    seed(A, 'a');
    seed(B, 'b');
    await openDialog(A, { projectType: 'PS' });
    await correctTo(TRT);
    expect(shownError()).toMatch(/division TRT, but this manual is PS/);
    expect(calls).toEqual([]);
    await correctTo(B);
    expect(shownError()).toMatch(/already has a saved book|already/i);
    expect((db.rows.get(A)?.fields as { marker?: string })?.marker).toBe('a');
    expect((db.rows.get(B)?.fields as { marker?: string })?.marker).toBe('b');
  });
});

describe('Change # with the builder open (unchanged)', () => {
  it('saves the open book first, then renames and follows the book', async () => {
    seed(A, 'a');
    window.history.replaceState({}, '', '/om-builder?doc=' + encodeURIComponent(A));
    const order: string[] = [];
    const onSave = (e: Event) => {
      e.preventDefault();
      order.push('save');
      (e as CustomEvent<{ done: (ok: boolean) => void }>).detail.done(true);
    };
    fetchToRoute.mockImplementationOnce(async (url: string, init?: RequestInit) => {
      order.push('rename');
      return POST(new Request('http://localhost' + url, init) as unknown as NextRequest);
    });
    window.addEventListener(OPEN_BOOK_SAVE_EVENT, onSave);
    try {
      await openDialog(A, { projectType: 'PS' });
      await correctTo(B);
    } finally {
      window.removeEventListener(OPEN_BOOK_SAVE_EVENT, onSave);
    }
    expect(order).toEqual(['save', 'rename']);
    expect(db.rows.has(B)).toBe(true);
    expect(window.location.pathname + window.location.search).toBe('/om-builder?doc=' + encodeURIComponent(B));
    expect(localStorage.getItem('mci_om_load_from_server')).toBe(B);
  });

  it('stops promptly with a clear message when the open book cannot be saved', async () => {
    seed(A, 'a');
    const onSave = (e: Event) => {
      e.preventDefault();
      (e as CustomEvent<{ done: (ok: boolean) => void }>).detail.done(false);
    };
    window.addEventListener(OPEN_BOOK_SAVE_EVENT, onSave);
    try {
      await openDialog(A, { projectType: 'PS' });
      const ms = await correctTo(B);
      expect(ms).toBeLessThan(2000);
    } finally {
      window.removeEventListener(OPEN_BOOK_SAVE_EVENT, onSave);
    }
    expect(shownError()).toBe(OPEN_BOOK_SAVE_FAILED_MESSAGE);
    expect(calls).toEqual([]);
    expect(db.rows.has(A)).toBe(true);
    expect(db.rows.has(B)).toBe(false);
  });
});

describe('whenIdle (builder answering a save request during another save)', () => {
  it('waits for the in-flight save, then runs once', async () => {
    let busy = true;
    const ran = vi.fn();
    const gaveUp = vi.fn();
    whenIdle(() => busy, ran, gaveUp, { intervalMs: 5 });
    await new Promise((r) => setTimeout(r, 20));
    expect(ran).not.toHaveBeenCalled();
    busy = false;
    await new Promise((r) => setTimeout(r, 20));
    expect(ran).toHaveBeenCalledTimes(1);
    expect(gaveUp).not.toHaveBeenCalled();
  });
  it('runs at once when idle, and gives up after its tries when the other save never ends', async () => {
    const ran = vi.fn();
    whenIdle(() => false, ran, () => {});
    expect(ran).toHaveBeenCalledTimes(1);
    const gaveUp = vi.fn();
    whenIdle(() => true, ran, gaveUp, { tries: 3, intervalMs: 2 });
    await new Promise((r) => setTimeout(r, 40));
    expect(gaveUp).toHaveBeenCalledTimes(1);
    expect(ran).toHaveBeenCalledTimes(1);
  });
});

describe('whenIdle cancel (builder unmounting)', () => {
  it('stops a pending wait: neither the save nor give-up runs', async () => {
    const ran = vi.fn();
    const gaveUp = vi.fn();
    const cancel = whenIdle(() => true, ran, gaveUp, { tries: 3, intervalMs: 5 });
    cancel();
    await new Promise((r) => setTimeout(r, 40));
    expect(ran).not.toHaveBeenCalled();
    expect(gaveUp).not.toHaveBeenCalled();
  });
});

describe('Change # from the dashboard while another tab has the book open', () => {
  it('compares numbers ignoring case and the kind of dash', () => {
    expect(sameDocNumber('mci\u2013ps-9999997-e2e-omm-rev0', A)).toBe(true);
    expect(sameDocNumber(B, A)).toBe(false);
    expect(sameDocNumber('', '')).toBe(false);
  });

  it('refuses the rename and writes nothing when a builder in another tab answers', async () => {
    seed(A, 'a');
    const before = JSON.stringify([...db.rows]);
    // The other tab's builder holds the number with an en dash and lower case.
    const stop = answerOpenBookProbes(() => 'mci\u2013ps-9999997-e2e-omm-rev0');
    try {
      await openDialog(A, { projectType: 'PS' });
      await correctTo(B);
    } finally {
      stop();
    }
    expect(shownError()).toBe(OPEN_IN_OTHER_TAB_MESSAGE);
    expect(calls).toEqual([]);
    expect(JSON.stringify([...db.rows])).toBe(before);
    expect(onRenamed).not.toHaveBeenCalled();
    expect(window.location.pathname).toBe('/dashboard');
  });

  it('refuses assigning a number to an unnumbered manual open in another tab', async () => {
    const U = 'UNNUMBERED-' + 'a'.repeat(20);
    seed(U, 'u');
    const stop = answerOpenBookProbes(() => U);
    try {
      await openDialog(U, { projectType: 'PS' });
      const input = host.querySelector('input[type=text]') as HTMLInputElement;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      await act(async () => {
        setter.call(input, A);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await act(async () => button('Assign number').click());
      await waitForOutcome();
    } finally {
      stop();
    }
    expect(shownError()).toBe(OPEN_IN_OTHER_TAB_MESSAGE);
    expect(calls).toEqual([]);
    expect(db.rows.has(U)).toBe(true);
    expect(db.rows.has(A)).toBe(false);
  });

  it('renames without asking when no tab answers and the stored context is another book', async () => {
    seed(A, 'a');
    localStorage.setItem('mci_om_context', JSON.stringify({ documentNumber: TRT }));
    const confirm = vi.fn(() => true);
    vi.stubGlobal('confirm', confirm);
    const stop = answerOpenBookProbes(() => TRT);
    try {
      await openDialog(A, { projectType: 'PS' });
      await correctTo(B);
    } finally {
      stop();
    }
    expect(confirm).not.toHaveBeenCalled();
    expect(shownError()).toBe('');
    expect(db.rows.has(B)).toBe(true);
  });

  it('asks before renaming when no tab answers but the stored context is this book; Cancel changes nothing', async () => {
    seed(A, 'a');
    // A frozen or discarded builder tab cannot answer; the stored context still names this book.
    localStorage.setItem('mci_om_context', JSON.stringify({ documentNumber: A.toLowerCase() }));
    const confirm = vi.fn(() => false);
    vi.stubGlobal('confirm', confirm);
    const before = JSON.stringify([...db.rows]);
    await openDialog(A, { projectType: 'PS' });
    await act(async () => button('Correct this draft').click());
    const input = host.querySelector('input[type=text]') as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      setter.call(input, B);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => button('Save corrected number').click());
    for (let i = 0; i < 300 && !confirm.mock.calls.length; i++) {
      await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    }
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(confirm).toHaveBeenCalledWith(MAYBE_OPEN_IN_OTHER_TAB_CONFIRM);
    expect(shownError()).toBe('');
    expect(calls).toEqual([]);
    expect(JSON.stringify([...db.rows])).toBe(before);
    expect(onRenamed).not.toHaveBeenCalled();
    // The dialog is ready again.
    expect(button('Save corrected number').disabled).toBe(false);
  });

  it('renames after OK on that question', async () => {
    seed(A, 'a');
    localStorage.setItem('mci_om_context', JSON.stringify({ documentNumber: A }));
    const confirm = vi.fn(() => true);
    vi.stubGlobal('confirm', confirm);
    await openDialog(A, { projectType: 'PS' });
    await correctTo(B);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(shownError()).toBe('');
    expect(calls).toEqual(['/api/drafts/rename']);
    expect(db.rows.has(B)).toBe(true);
  });

  it('refuses outright, without asking, when a tab answers', async () => {
    seed(A, 'a');
    localStorage.setItem('mci_om_context', JSON.stringify({ documentNumber: A }));
    const confirm = vi.fn(() => true);
    vi.stubGlobal('confirm', confirm);
    const stop = answerOpenBookProbes(() => A);
    try {
      await openDialog(A, { projectType: 'PS' });
      await correctTo(B);
    } finally {
      stop();
    }
    expect(confirm).not.toHaveBeenCalled();
    expect(shownError()).toBe(OPEN_IN_OTHER_TAB_MESSAGE);
    expect(db.rows.has(A)).toBe(true);
  });

  it('probeOpenBook: open / maybe / no, waiting up to about 1 s for an answer', async () => {
    localStorage.setItem('mci_om_context', JSON.stringify({ documentNumber: A }));
    // A builder that answers late (busy tab) still counts within the 1 s window.
    const ch = new BroadcastChannel('mci-om-open-books');
    ch.onmessage = (e: MessageEvent<{ type: string; id: string }>) => {
      if (e.data.type === 'probe') setTimeout(() => ch.postMessage({ type: 'open', id: e.data.id }), 400);
    };
    try {
      expect(await probeOpenBook(A)).toBe('open');
    } finally {
      ch.close();
    }
    const t = Date.now();
    expect(await probeOpenBook(A)).toBe('maybe');
    expect(Date.now() - t).toBeGreaterThanOrEqual(900);
    expect(await probeOpenBook(B, { timeoutMs: 20 })).toBe('no');
  });

  it('without BroadcastChannel, the stored builder context decides between maybe and no', async () => {
    vi.stubGlobal('BroadcastChannel', undefined);
    localStorage.setItem('mci_om_context', JSON.stringify({ documentNumber: A.toLowerCase() }));
    expect(await probeOpenBook(A)).toBe('maybe');
    localStorage.setItem('mci_om_context', JSON.stringify({ documentNumber: TRT }));
    expect(await probeOpenBook(A)).toBe('no');
  });
});

describe('Issue next revision from the dashboard (no builder open)', () => {
  it('copies the book forward with a 200 and leaves the URL alone', async () => {
    seed(A, 'a');
    await openDialog(A, { projectType: 'PS' });
    const started = Date.now();
    await act(async () => button('Issue revision').click());
    await waitForOutcome();
    expect(Date.now() - started).toBeLessThan(2000);
    expect(shownError()).toBe('');
    expect(calls).toEqual(['/api/drafts/revise']);
    const res = fetchToRoute.mock.results.at(-1)!.value as Promise<Response>;
    expect((await res).status).toBe(200);
    expect(db.rows.has(A)).toBe(true);
    expect((db.rows.get(B)?.fields as { marker?: string })?.marker).toBe('a');
    expect(onRenamed).toHaveBeenCalledWith(expect.objectContaining({ to: B }));
    expect(window.location.pathname + window.location.search).toBe('/dashboard');
  });
});

describe('saveSameNumberParameters with no builder open', () => {
  it('saves the fields and does not rewrite the URL', async () => {
    seed(A, 'a');
    const r = await saveSameNumberParameters(A, { projectNumber: '9999997', client: 'E2E', description: 'Test' });
    expect(r.ok).toBe(true);
    expect(calls).toEqual(['/api/drafts/rename']);
    expect(window.location.pathname + window.location.search).toBe('/dashboard');
  });
});

describe('#34 follow-ups', () => {
  async function typeAndSubmit(value: string, label: string) {
    const input = host.querySelector('input[type=text]') as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      setter.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => button(label).click());
  }

  it('does not ask when this tab opened the book (builder -> dashboard in the same tab)', async () => {
    seed(A, 'a');
    localStorage.setItem('mci_om_context', JSON.stringify({ documentNumber: A }));
    markBookOpenedHere(A);
    const confirm = vi.fn(() => true);
    vi.stubGlobal('confirm', confirm);
    await openDialog(A, { projectType: 'PS' });
    await correctTo(B);
    expect(confirm).not.toHaveBeenCalled();
    expect(shownError()).toBe('');
    expect(db.rows.has(B)).toBe(true);
  });

  it('asks when another tab opened the book', async () => {
    seed(A, 'a');
    localStorage.setItem('mci_om_context', JSON.stringify({ documentNumber: A }));
    localStorage.setItem('mci_om_opened_by', JSON.stringify({ documentNumber: A, openedBy: 'other-tab' }));
    const confirm = vi.fn(() => true);
    vi.stubGlobal('confirm', confirm);
    await openDialog(A, { projectType: 'PS' });
    await correctTo(B);
    expect(confirm).toHaveBeenCalledWith(MAYBE_OPEN_IN_OTHER_TAB_CONFIRM);
    expect(db.rows.has(B)).toBe(true);
  });

  it('after OK, re-probes and refuses if the other tab answers now', async () => {
    seed(A, 'a');
    localStorage.setItem('mci_om_context', JSON.stringify({ documentNumber: A }));
    let stop = () => {};
    // The other tab wakes while the question is open.
    const confirm = vi.fn(() => {
      stop = answerOpenBookProbes(() => A);
      return true;
    });
    vi.stubGlobal('confirm', confirm);
    const before = JSON.stringify([...db.rows]);
    try {
      await openDialog(A, { projectType: 'PS' });
      await correctTo(B);
    } finally {
      stop();
    }
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(shownError()).toBe(OPEN_IN_OTHER_TAB_MESSAGE);
    expect(calls).toEqual([]);
    expect(JSON.stringify([...db.rows])).toBe(before);
  });

  it('Cancel on the question while assigning a number changes nothing and shows no error', async () => {
    const U = 'UNNUMBERED-' + 'b'.repeat(20);
    seed(U, 'u');
    localStorage.setItem('mci_om_context', JSON.stringify({ documentNumber: U }));
    const confirm = vi.fn(() => false);
    vi.stubGlobal('confirm', confirm);
    const before = JSON.stringify([...db.rows]);
    await openDialog(U, { projectType: 'PS' });
    await typeAndSubmit(A, 'Assign number');
    for (let i = 0; i < 300 && !confirm.mock.calls.length; i++) {
      await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    }
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(confirm).toHaveBeenCalledWith(MAYBE_OPEN_IN_OTHER_TAB_CONFIRM);
    expect(shownError()).toBe('');
    expect(calls).toEqual([]);
    expect(JSON.stringify([...db.rows])).toBe(before);
    expect(onRenamed).not.toHaveBeenCalled();
    expect(button('Assign number').disabled).toBe(false);
  });

  it('builder unmount reports a save-now request still waiting as not saved, at once, without saving', async () => {
    const target = new EventTarget();
    const save = vi.fn(async () => true);
    const responder = createSaveNowResponder(() => true, save); // another save stays in flight
    target.addEventListener(OPEN_BOOK_SAVE_EVENT, responder.onSaveNow);
    const t = Date.now();
    const pending = requestOpenBookSave({ target });
    await new Promise((r) => setTimeout(r, 30));
    responder.dispose();
    expect(await pending).toBe('failed');
    expect(Date.now() - t).toBeLessThan(500);
    expect(save).not.toHaveBeenCalled();
  });

  it('the responder saves once the in-flight save ends', async () => {
    const target = new EventTarget();
    let busy = true;
    const save = vi.fn(async () => true);
    const responder = createSaveNowResponder(() => busy, save);
    target.addEventListener(OPEN_BOOK_SAVE_EVENT, responder.onSaveNow);
    const pending = requestOpenBookSave({ target });
    setTimeout(() => (busy = false), 50);
    expect(await pending).toBe('saved');
    expect(save).toHaveBeenCalledTimes(1);
  });
});

describe('revise route and the register row it supersedes', () => {
  const revise = (from: string) =>
    REVISE(
      new Request('http://localhost/api/drafts/revise', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, revision: '0.1', ctx: {} }),
      }) as unknown as NextRequest
    );

  it("an exact spelling keeps the old behaviour for an unregistered number (onMissingFrom 'create')", async () => {
    seed(A, 'a');
    expect((await revise(A)).status).toBe(200);
    expect(reg.issue).toHaveBeenCalledWith(expect.objectContaining({ fromNumber: A, onMissingFrom: 'create' }));
  });

  it("a spelling that differs from the saved book asks the register to refuse a missing row", async () => {
    // Drive's loose match loads the book saved as A for a lower-case request.
    files.configured = true;
    drive.load.mockImplementation(async (n: string) => (n.toUpperCase() === A ? { ...db.rows.get(A), savedAt: '2026-01-02T00:00:00.000Z' } : null));
    drive.save.mockResolvedValue({ fileId: 'f', name: 'x', folderId: 'd' });
    seed(A, 'a');
    await revise(A.toLowerCase());
    expect(reg.issue).toHaveBeenCalledWith(expect.objectContaining({ onMissingFrom: 'refuse' }));
  });

  it('a register refusal maps to 409 (ambiguous) or 404 (missing) and rolls the copied book back', async () => {
    seed(A, 'a');
    reg.issue.mockRejectedValueOnce(new RegisterRevisionError(REVISION_FROM_AMBIGUOUS_CODE, 'More than one register entry matches.'));
    const amb = await revise(A);
    expect(amb.status).toBe(409);
    expect((await amb.json()).code).toBe(REVISION_FROM_AMBIGUOUS_CODE);
    expect(db.rows.has(B)).toBe(false);
    reg.issue.mockRejectedValueOnce(new RegisterRevisionError(REVISION_FROM_MISSING_CODE, 'No register entry matches.'));
    const miss = await revise(A);
    expect(miss.status).toBe(404);
    expect(db.rows.has(B)).toBe(false);
    expect([...db.rows.keys()]).toEqual([A]);
  });
});

describe('PR #79 r5 M1: Change # and Issue revision wait for a save owed to the server', () => {
  async function openDialogAs(email: string, from: string, initialCtx: Record<string, unknown> = {}) {
    const value = { data: { user: { email }, expires: '2099-01-01T00:00:00.000Z' }, status: 'authenticated' as const, update: async () => null };
    await act(async () => {
      root!.render(
        createElement(SessionContext.Provider, { value }, createElement(RenameDocumentDialog, { open: true, from, initialCtx, onRenamed, onClose }))
      );
    });
  }

  it('Correct this draft is refused while the book owes the server a save; nothing moves; it works once the save has landed', async () => {
    seed(A, 'a');
    localStorage.setItem('mci_om_draft_' + A, JSON.stringify({ documentNumber: A, fields: { marker: 'held edit' } }));
    markOwedServerSave(A, localStorage, 1);
    await openDialog(A, { projectType: 'PS' });
    await correctTo(B);
    expect(shownError()).toBe(OWED_SAVE_WAITING_MESSAGE);
    expect(OWED_SAVE_WAITING_MESSAGE).toBe('This book has a save waiting for the server. Open it and click Save Draft so it saves first.');
    expect(calls).toEqual([]);
    expect(db.rows.has(A)).toBe(true);
    expect(db.rows.has(B)).toBe(false);
    expect(localStorage.getItem('mci_om_draft_' + A)).toContain('held edit');
    expect(localStorage.getItem('mci_om_draft_' + B)).toBeNull();
    expect(localStorage.getItem(owedServerSaveKey(A))).toBe('1');
    expect(onRenamed).not.toHaveBeenCalled();
    // Opening the book ran its save (the key is gone): the same Change # now goes through.
    localStorage.removeItem(owedServerSaveKey(A));
    await act(async () => button('Save corrected number').click());
    await waitForOutcome();
    expect(shownError()).toBe('');
    expect(calls).toEqual(['/api/drafts/rename']);
    expect(db.rows.has(B)).toBe(true);
  });

  it('the old per-tab owed value naming the book refuses too', async () => {
    seed(A, 'a');
    sessionStorage.setItem('mci_om_pending_server_save', A);
    await openDialog(A, { projectType: 'PS' });
    await correctTo(B);
    expect(shownError()).toBe(OWED_SAVE_WAITING_MESSAGE);
    expect(calls).toEqual([]);
  });

  it('another book owing a save does not block this one', async () => {
    seed(A, 'a');
    markOwedServerSave(TRT, localStorage, 1);
    await openDialog(A, { projectType: 'PS' });
    await correctTo(B);
    expect(shownError()).toBe('');
    expect(db.rows.has(B)).toBe(true);
  });

  it('Issue revision is refused while the book owes the server a save; no revision is issued', async () => {
    seed(A, 'a');
    markOwedServerSave(A, localStorage, 1);
    await openDialog(A, { projectType: 'PS' });
    await act(async () => button('Issue revision').click());
    await waitForOutcome();
    expect(shownError()).toBe(OWED_SAVE_WAITING_MESSAGE);
    expect(calls).toEqual([]);
    expect(reg.issue).not.toHaveBeenCalled();
    expect(db.rows.has(B)).toBe(false);
    expect(onRenamed).not.toHaveBeenCalled();
    localStorage.removeItem(owedServerSaveKey(A));
    await act(async () => button('Issue revision').click());
    await waitForOutcome();
    expect(shownError()).toBe('');
    expect(calls).toEqual(['/api/drafts/revise']);
    expect(db.rows.has(B)).toBe(true);
  });

  it("S2: any person's owed save blocks Change # here (nobody's held edit is moved away)", async () => {
    seed(A, 'a');
    markOwedServerSave(A, localStorage, 1, 'someone.else@motorcontrols.com');
    await openDialogAs('writer@motorcontrols.com', A, { projectType: 'PS' });
    await correctTo(B);
    expect(shownError()).toBe(OWED_SAVE_WAITING_MESSAGE);
    expect(calls).toEqual([]);
    expect(db.rows.has(B)).toBe(false);
  });
});

describe('PR #79 r6 M1: the book is open here when Change # or Assign number asks', () => {
  const THEM = 'someone.else@motorcontrols.com';
  // A builder in this tab answering the save request: its save lands; `carried` says whether that
  // save carried the held work (the real builder then clears the mark, see om-builder-save-wiring).
  function openBuilderHere(doc: string, carried: boolean) {
    const onSave = (e: Event) => {
      e.preventDefault();
      if (carried) localStorage.removeItem(owedServerSaveKey(doc));
      (e as CustomEvent<{ done: (r: unknown) => void }>).detail.done({ kind: 'saved', drive: false });
    };
    window.addEventListener(OPEN_BOOK_SAVE_EVENT, onSave);
    return () => window.removeEventListener(OPEN_BOOK_SAVE_EVENT, onSave);
  }
  async function assignTo(next: string) {
    const input = host.querySelector('input[type=text]') as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      setter.call(input, next);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => button('Assign number').click());
    await waitForOutcome();
  }

  it('Assign number on the unnumbered book open here: a mark the save here did not clear asks only for Save Draft here (not "Open it")', async () => {
    const U = 'UNNUMBERED-' + 'r'.repeat(20);
    seed(U, 'u');
    markOwedServerSave(U, localStorage, 1, THEM);
    const stop = openBuilderHere(U, false);
    try {
      await openDialog(U, { projectType: 'PS' });
      await assignTo(A);
    } finally {
      stop();
    }
    expect(shownError()).toBe(OWED_SAVE_OPEN_HERE_MESSAGE);
    expect(calls).toEqual([]);
    expect(db.rows.has(U)).toBe(true);
    expect(db.rows.has(A)).toBe(false);
  });

  it('Assign number on the unnumbered book open here: its save carried the held work, so it goes through', async () => {
    const U = 'UNNUMBERED-' + 's'.repeat(20);
    seed(U, 'u');
    markOwedServerSave(U, localStorage, 1, THEM);
    const stop = openBuilderHere(U, true);
    // Unnumbered books are the owner's.
    who.email = 'jhuckabee@motorcontrols.com';
    try {
      await openDialog(U, { projectType: 'PS' });
      await assignTo(A);
    } finally {
      stop();
      who.email = 'writer@motorcontrols.com';
    }
    expect(shownError()).toBe('');
    expect(calls).toEqual(['/api/drafts/rename']);
    expect(db.rows.has(A)).toBe(true);
  });

  it('Change # and Issue revision with the book open here and an uncarried mark: the same plain reason', async () => {
    seed(A, 'a');
    markOwedServerSave(A, localStorage, 1, THEM);
    const stop = openBuilderHere(A, false);
    try {
      await openDialog(A, { projectType: 'PS' });
      await correctTo(B);
      expect(shownError()).toBe(OWED_SAVE_OPEN_HERE_MESSAGE);
      await act(async () => button('Issue next revision').click());
      await act(async () => button('Issue revision').click());
      await waitForOutcome();
      expect(shownError()).toBe(OWED_SAVE_OPEN_HERE_MESSAGE);
    } finally {
      stop();
    }
    expect(calls).toEqual([]);
    expect(reg.issue).not.toHaveBeenCalled();
    expect(db.rows.has(B)).toBe(false);
  });
});
