// @vitest-environment jsdom
// Ribbon R0a in the UI: Save & Close, Copy to new number, Ctrl+S, the Leave dialog and the unsaved
// banner all use the one save command (no lookup of the Save Draft button by its text), and
// "Manual not found" offers Export working copy (.json). The label is renamed on both surfaces.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { SaveResult } from '@/lib/om-save-command';
import {
  LEGACY_PENDING_SERVER_SAVE_KEY,
  markOwedServerSave,
  MISSING_ON_SERVER_MESSAGE,
  OM_CONTENT_EDITED_EVENT,
  OM_REQUEST_LEAVE_EVENT,
  OM_SAVE_RESULT_EVENT,
  OM_SAVE_START_EVENT,
} from '@/lib/om-save-command';
import { downloadOfficialSnapshot } from '@/lib/om-official-snapshot';
import { captureDownloads, GOLDEN_DRAFT, GOLDEN_NAME, GOLDEN_SHA256, sha256 } from './fixtures/export-working-copy';

const nav = vi.hoisted(() => ({ push: vi.fn(), close: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: nav.push }) }));
vi.mock('@/lib/om-open-session', () => ({ closeOmSession: nav.close }));
vi.mock('@/components/AppNav', async () => {
  const { createElement: h } = await import('react');
  return { AppNav: () => h('header', null, h('a', { href: '/dashboard' }, 'Dashboard')) };
});
// Stand-in builder: a button labelled like the real one, so a text lookup would find it.
const builder = vi.hoisted(() => ({ clicks: 0 }));
vi.mock('@/components/OmBuilder', async () => {
  const { createElement: h } = await import('react');
  return { OmBuilder: () => h('button', { type: 'button', onClick: () => (builder.clicks += 1) }, 'Save Draft') };
});

import { OmSaveCloseButton } from '@/components/OmSaveCloseButton';
import { OmCopyBookButton } from '@/components/OmCopyBookButton';
import { OmDownloadSnapshotButton } from '@/components/OmDownloadSnapshotButton';
import { OmMissingManual, NO_LOCAL_COPY_REASON } from '@/components/OmMissingManual';
import { LeaveSaveDialog } from '@/components/LeaveSaveDialog';
import OmBuilderClient from '@/app/om-builder/OmBuilderClient';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
const mount = async (el: React.ReactElement) => {
  const host = document.createElement('div');
  document.body.appendChild(host);
  await act(async () => {
    root = createRoot(host);
    root.render(el);
  });
  return host;
};
const click = (el: Element) =>
  act(async () => {
    (el as HTMLElement).click();
  });
const button = (host: ParentNode, text: string) =>
  [...host.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === text) as HTMLButtonElement | undefined;

/** A builder answering the save command with `result`; counts the requests. */
let answer: ((e: Event) => void) | null = null;
const builderAnswers = (result: SaveResult) => {
  const calls = { n: 0 };
  answer = (e: Event) => {
    e.preventDefault();
    calls.n += 1;
    (e as CustomEvent<{ done: (r: SaveResult) => void }>).detail.done(result);
  };
  window.addEventListener('mci-om-save-draft-now', answer);
  return calls;
};

beforeEach(() => {
  builder.clicks = 0;
  localStorage.clear();
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  if (answer) window.removeEventListener('mci-om-save-draft-now', answer);
  vi.unstubAllGlobals();
  answer = null;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  nav.push.mockReset();
  nav.close.mockReset();
});

describe('label: Export working copy (.json)', () => {
  it('the bottom bar shows the new label and the tooltip', async () => {
    const host = await mount(createElement(OmDownloadSnapshotButton));
    const b = host.querySelector('button')!;
    expect(b.textContent).toBe('Export working copy (.json)');
    expect(b.title).toBe('Saves the manual as it is now, including unsaved changes, to your computer. Not an official copy.');
  });

  it('export status: "Working copy exported…" with 1 section / 2 sections', async () => {
    captureDownloads();
    const one = { ...GOLDEN_DRAFT, fields: { s1_1: 'Only text', s1_2: '' } };
    expect(await downloadOfficialSnapshot(one)).toBe('Working copy exported. It matches the open book (1 section).');
    expect(await downloadOfficialSnapshot(GOLDEN_DRAFT)).toBe('Working copy exported. It matches the open book (2 sections).');
    const empty = { ...GOLDEN_DRAFT, fields: { s1_1: '  ' } };
    expect(await downloadOfficialSnapshot(empty)).toBe('Export refused. The open book has no section text.');
    const answer = (e: Event) => {
      (e as CustomEvent<{ draft?: unknown }>).detail.draft = one;
    };
    window.addEventListener('mci-om-snapshot', answer);
    try {
      const host = await mount(createElement(OmDownloadSnapshotButton));
      await click(host.querySelector('button')!);
      expect(host.textContent).toContain('Working copy exported. It matches the open book (1 section).');
    } finally {
      window.removeEventListener('mci-om-snapshot', answer);
    }
  });

  it('no app text still says "Download official snapshot"', () => {
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f);
        if (statSync(p).isDirectory()) {
          if (f !== '__tests__') walk(p);
        } else if (/\.(tsx?|css)$/.test(f) && readFileSync(p, 'utf8').includes('Download official snapshot')) hits.push(p);
      }
    };
    walk(join(process.cwd(), 'src'));
    expect(hits).toEqual([]);
  });
});

describe('Save & Close', () => {
  it('closes only after the save reports saved, and never clicks a Save Draft button', async () => {
    const calls = builderAnswers({ kind: 'saved', drive: false });
    const host = await mount(createElement('div', null, createElement('button', { onClick: () => (builder.clicks += 1) }, 'Save Draft'), createElement(OmSaveCloseButton)));
    await click(button(host, 'Save & Close')!);
    expect(calls.n).toBe(1);
    expect(nav.close).toHaveBeenCalledTimes(1);
    expect(builder.clicks).toBe(0);
  });

  it('browser-only: stays and shows the reason; failed: "Save failed · Retry" with the reason', async () => {
    builderAnswers({ kind: 'browser-only', reason: 'Server said 500.' });
    let host = await mount(createElement(OmSaveCloseButton));
    await click(button(host, 'Save & Close')!);
    expect(nav.close).not.toHaveBeenCalled();
    expect(host.querySelector('[role=status]')!.textContent).toBe('Saved in this browser only. Server said 500.');
    act(() => root?.unmount());
    window.removeEventListener('mci-om-save-draft-now', answer!);
    builderAnswers({ kind: 'failed', reason: 'timeout' });
    host = await mount(createElement(OmSaveCloseButton));
    await click(button(host, 'Save & Close')!);
    expect(nav.close).not.toHaveBeenCalled();
    expect(host.querySelector('[role=status]')!.textContent).toBe('Save failed · Retry. Saving took too long. Your work is kept in this browser. Try again.');
    expect(host.querySelector('[role=status]')!.className).toContain('text-red-700');
  });

  it('saved-text-only asks first and closes only on "Close anyway"', async () => {
    builderAnswers({ kind: 'saved-text-only' });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    const host = await mount(createElement(OmSaveCloseButton));
    await click(button(host, 'Save & Close')!);
    expect(confirm.mock.calls[0][0]).toMatch(/only in this browser.*Close anyway\?$/);
    expect(nav.close).not.toHaveBeenCalled();
    await click(button(host, 'Save & Close')!);
    expect(nav.close).toHaveBeenCalledTimes(1);
  });

  it('needs-sign-in: no second navigation and no message', async () => {
    builderAnswers({ kind: 'needs-sign-in' });
    const host = await mount(createElement(OmSaveCloseButton));
    await click(button(host, 'Save & Close')!);
    expect(nav.close).not.toHaveBeenCalled();
    expect(host.querySelector('[role=status]')).toBeNull();
  });

  it('Close and Save & Close with no edits leave without a save', async () => {
    const calls = builderAnswers({ kind: 'saved', drive: false });
    const host = await mount(createElement(OmSaveCloseButton, { dirty: false }));
    await click(button(host, 'Close')!);
    expect(calls.n).toBe(0);
    expect(nav.close).toHaveBeenCalledTimes(1);
    await click(button(host, 'Save & Close')!);
    expect(calls.n).toBe(0);
    expect(nav.close).toHaveBeenCalledTimes(2);
  });

  it('Close with edits asks through the Leave dialog, and Cancel stays in the book', async () => {
    const calls = builderAnswers({ kind: 'saved', drive: false });
    const host = await mount(createElement(OmSaveCloseButton, { dirty: true }));
    await click(button(host, 'Close')!);
    expect(calls.n).toBe(0);
    expect(nav.close).not.toHaveBeenCalled();
    const page = await mount(createElement(OmBuilderClient));
    await act(async () => {
      page.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 5));
    });
    await act(async () => {
      window.dispatchEvent(new CustomEvent(OM_REQUEST_LEAVE_EVENT, { detail: { href: '/dashboard' } }));
    });
    expect(document.querySelector('[role=dialog]')).not.toBeNull();
    expect(document.querySelector('#leave-save-title')!.textContent).toBe('Save your progress?');
    await click(button(document, 'Cancel')!);
    expect(document.querySelector('[role=dialog]')).toBeNull();
    expect(nav.push).not.toHaveBeenCalled();
    expect(nav.close).not.toHaveBeenCalled();
    expect(page.textContent).toContain('Unsaved changes');
  });
});

describe('Copy to new number', () => {
  const FROM = 'MCI\u2013TRT-9999997\u2013OLD\u2013DESC\u2013OMM\u2013REV0.1';
  const typeInto = async (input: HTMLInputElement, v: string) => {
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, v);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };
  const run = async (result: SaveResult, reply: { ok: boolean; status?: number; body: unknown } = { ok: false, status: 400, body: { error: 'stop here' } }) => {
    builderAnswers(result);
    const prompt = vi.spyOn(window, 'prompt');
    const confirm = vi.spyOn(window, 'confirm');
    const fetchMock = vi.fn(async () => ({ ok: reply.ok, status: reply.status ?? 200, json: async () => reply.body }));
    vi.stubGlobal('fetch', fetchMock);
    const host = await mount(createElement(OmCopyBookButton, { documentNumber: FROM }));
    await click(button(host, 'Copy to new number')!);
    const input = document.getElementById('copy-book-number') as HTMLInputElement;
    await typeInto(input, 'MCI-TRT-9999998-NEW-DESC-OMM-REV0.1');
    await click(button(document.body, 'Make copy')!);
    return { fetchMock, prompt, confirm, dialog: document.querySelector('[role=dialog]') };
  };

  it('opens its own dialog, never the browser prompt', async () => {
    const host = await mount(createElement(OmCopyBookButton, { documentNumber: FROM }));
    const prompt = vi.spyOn(window, 'prompt');
    await click(button(host, 'Copy to new number')!);
    expect(prompt).not.toHaveBeenCalled();
    expect(document.querySelector('#copy-book-title')!.textContent).toBe('Copy this book to a new number');
    expect(document.querySelector('[data-testid=copy-from]')!.textContent).toBe(FROM);
    const input = document.getElementById('copy-book-number') as HTMLInputElement;
    expect(input.value).toBe(FROM);
    expect(button(document.body, 'Make copy')!.disabled).toBe(true);
    await click(button(document.body, 'Cancel')!);
    expect(document.querySelector('[role=dialog]')).toBeNull();
    await click(button(host, 'Copy to new number')!);
    expect(document.querySelector('[role=dialog]')).not.toBeNull();
    await act(async () => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(document.querySelector('[role=dialog]')).toBeNull();
  });

  it('saves, then sends the number with en dashes, and uses no browser box', async () => {
    const r = await run({ kind: 'saved', drive: false });
    expect(r.fetchMock).toHaveBeenCalledWith('/api/drafts/copy', expect.objectContaining({ method: 'POST' }));
    const body = JSON.parse((r.fetchMock.mock.calls[0] as unknown as [string, { body: string }])[1].body);
    expect(body).toEqual({ from: FROM, to: 'MCI\u2013TRT-9999998\u2013NEW\u2013DESC\u2013OMM\u2013REV0.1' });
    expect(r.prompt).not.toHaveBeenCalled();
    expect(r.confirm).not.toHaveBeenCalled();
  });

  it('two clicks fired together send one save and one copy request', async () => {
    const saves = builderAnswers({ kind: 'saved', drive: false });
    const fetchMock = vi.fn(
      () => new Promise((resolve) => setTimeout(() => resolve({ ok: true, status: 200, json: async () => ({ to: 'MCI\u2013TRT-9999998\u2013NEW\u2013DESC\u2013OMM\u2013REV0.1' }) }), 30))
    );
    vi.stubGlobal('fetch', fetchMock);
    const host = await mount(createElement(OmCopyBookButton, { documentNumber: FROM }));
    await click(button(host, 'Copy to new number')!);
    await typeInto(document.getElementById('copy-book-number') as HTMLInputElement, 'MCI-TRT-9999998-NEW-DESC-OMM-REV0.1');
    const make = button(document.body, 'Make copy')!;
    act(() => {
      make.click();
      make.click();
      make.click();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 5));
    });
    expect(button(document.body, 'Copying…')?.disabled).toBe(true);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 120));
    });
    vi.unstubAllGlobals();
    expect(saves.n).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('Tab and Shift+Tab stay in the dialog, and focus returns to the opener on close', async () => {
    const host = await mount(createElement(OmCopyBookButton, { documentNumber: FROM }));
    const opener = button(host, 'Copy to new number')!;
    opener.focus();
    await click(opener);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 40));
    });
    const input = document.getElementById('copy-book-number') as HTMLInputElement;
    expect(document.activeElement).toBe(input);
    const tab = async (shift = false) =>
      act(async () => {
        document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: shift, bubbles: true, cancelable: true }));
      });
    const cancel = button(document.body, 'Cancel')!;
    cancel.focus();
    await tab();
    expect(document.activeElement).toBe(input);
    await tab(true);
    expect(document.activeElement).toBe(cancel);
    await tab(true);
    expect(document.activeElement).toBe(button(document.body, 'Cancel'));
    await click(button(document.body, 'Cancel')!);
    expect(document.querySelector('[role=dialog]')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('keeps the dialog open and shows a refused number in red', async () => {
    const r = await run({ kind: 'saved', drive: false }, { ok: false, status: 409, body: { error: 'X already has a book. Open that number or pick a different one.' } });
    expect(r.dialog!.textContent).toContain('That number already has a book.');
    expect(r.dialog!.querySelector('[role=alert]')).not.toBeNull();
  });

  it('stops with the reason in the dialog on any other save result (held, browser-only, missing)', async () => {
    for (const res of [{ kind: 'held' }, { kind: 'browser-only', reason: 'Server said 500.' }, { kind: 'failed', reason: 'missing-on-server' }] as SaveResult[]) {
      const r = await run(res);
      expect(r.fetchMock).not.toHaveBeenCalled();
      expect(r.dialog!.textContent).toContain('This book did not save. No copy was made.');
      act(() => root?.unmount());
      document.body.innerHTML = '';
      window.removeEventListener('mci-om-save-draft-now', answer!);
      vi.restoreAllMocks();
    }
  });

  it('saved-text-only asks in the dialog and copies only after Copy anyway', async () => {
    const r = await run({ kind: 'saved-text-only' });
    expect(r.fetchMock).not.toHaveBeenCalled();
    expect(r.confirm).not.toHaveBeenCalled();
    expect(r.dialog!.textContent).toContain('Copy anyway?');
    const anyway = button(document.body, 'Copy anyway')!;
    expect(anyway).toBeDefined();
    await click(anyway);
    expect(r.fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('builder page: Ctrl+S, unsaved banner, Leave dialog', () => {
  const BANNER = 'Unsaved changes';
  const page = async () => {
    const host = await mount(createElement(OmBuilderClient));
    await act(async () => {
      host.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 5));
    });
    expect(host.textContent).toContain(BANNER);
    return host;
  };
  const start = () =>
    act(async () => {
      window.dispatchEvent(new CustomEvent(OM_SAVE_START_EVENT));
    });
  const finish = (r: SaveResult) =>
    act(async () => {
      window.dispatchEvent(new CustomEvent(OM_SAVE_RESULT_EVENT, { detail: r }));
    });
  /** A whole save with no edit while it runs. */
  const result = async (r: SaveResult) => {
    await start();
    await finish(r);
  };
  const edit = (host: HTMLElement) =>
    act(async () => {
      host.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 5));
    });
  const leave = async (host: HTMLElement) => {
    // The stand-in builder does not compute a fingerprint. A real edit sends this.
    window.dispatchEvent(new CustomEvent(OM_CONTENT_EDITED_EVENT, { detail: true }));
    await click(host.querySelector('header a')!);
    expect(document.querySelector('[role=dialog]')).not.toBeNull();
    await click(button(document, 'Save draft')!);
  };

  it('Ctrl+S runs the save command, not a click on the Save Draft button', async () => {
    const calls = builderAnswers({ kind: 'saved', drive: false });
    await page();
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true }));
    });
    expect(calls.n).toBe(1);
    expect(builder.clicks).toBe(0);
  });

  it('the unsaved banner clears from the save result: saved and saved-text-only, not browser-only / held / failed', async () => {
    const host = await page();
    for (const r of [{ kind: 'browser-only', reason: 'x' }, { kind: 'held' }, { kind: 'failed', reason: 'busy' }, { kind: 'none' }] as SaveResult[]) {
      await result(r);
      expect(host.textContent).toContain(BANNER);
    }
    await result({ kind: 'saved-text-only' });
    expect(host.textContent).not.toContain(BANNER);
  });

  it('M2: an edit made while a save is running keeps the banner; the next save clears it', async () => {
    const host = await page();
    await start();
    await edit(host);
    await finish({ kind: 'saved', drive: false });
    expect(host.textContent).toContain(BANNER);
    await result({ kind: 'saved', drive: false });
    expect(host.textContent).not.toContain(BANNER);
  });

  it('M2: a result with no save start (no copy taken) does not clear the banner', async () => {
    const host = await page();
    await finish({ kind: 'saved', drive: false });
    expect(host.textContent).toContain(BANNER);
  });

  it("M1': a save still owed to the server for this book shows the banner after a reload, before any edit", async () => {
    const doc = 'MCI-PS-9999997-R0A-UNIT-OMM-REV0';
    window.history.replaceState({}, '', '/om-builder?doc=' + doc);
    markOwedServerSave(doc, localStorage);
    try {
      const host = await mount(createElement(OmBuilderClient));
      expect(host.textContent).toContain(BANNER);
      await result({ kind: 'saved', drive: false });
      expect(host.textContent).not.toContain(BANNER);
      act(() => root?.unmount());
      localStorage.clear();
      markOwedServerSave('MCI-PS-9999997-OTHER-OMM-REV0', localStorage);
      const other = await mount(createElement(OmBuilderClient));
      expect(other.textContent).not.toContain(BANNER);
    } finally {
      window.history.replaceState({}, '', '/');
    }
  });

  it("M1' T15b: another book held later in the same tab does not drop this book's banner", async () => {
    const x = 'MCI-PS-9999997-R0A-UNIT-X-OMM-REV0';
    const y = 'MCI-PS-9999997-R0A-UNIT-Y-OMM-REV0';
    markOwedServerSave(x, localStorage);
    markOwedServerSave(y, localStorage);
    try {
      window.history.replaceState({}, '', '/om-builder?doc=' + x);
      const host = await mount(createElement(OmBuilderClient));
      expect(host.textContent).toContain(BANNER);
    } finally {
      window.history.replaceState({}, '', '/');
    }
  });

  it("M1' T15c: a new tab (empty sessionStorage) still shows the banner; the old per-tab value still counts", async () => {
    const doc = 'MCI-PS-9999997-R0A-UNIT-T15C-OMM-REV0';
    sessionStorage.clear();
    markOwedServerSave(doc, localStorage);
    try {
      window.history.replaceState({}, '', '/om-builder?doc=' + doc);
      const host = await mount(createElement(OmBuilderClient));
      expect(host.textContent).toContain(BANNER);
      act(() => root?.unmount());
      localStorage.clear();
      sessionStorage.setItem(LEGACY_PENDING_SERVER_SAVE_KEY, doc);
      const legacy = await mount(createElement(OmBuilderClient));
      expect(legacy.textContent).toContain(BANNER);
    } finally {
      sessionStorage.clear();
      window.history.replaceState({}, '', '/');
    }
  });

  it('clicking a button labelled Save Draft no longer clears the banner by itself', async () => {
    const host = await page();
    await click(button(host, 'Save Draft')!);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 900));
    });
    expect(host.textContent).toContain(BANNER);
  });

  it('Leave dialog: saved navigates', async () => {
    builderAnswers({ kind: 'saved', drive: false });
    const host = await page();
    await leave(host);
    expect(nav.push).toHaveBeenCalledWith('/dashboard');
    expect(builder.clicks).toBe(0);
  });

  it('Leave dialog: browser-only stays with the reason and [Stay] [Leave anyway]', async () => {
    builderAnswers({ kind: 'browser-only', reason: 'Server said 500.' });
    const host = await page();
    await leave(host);
    expect(nav.push).not.toHaveBeenCalled();
    expect(document.querySelector('[role=alert]')!.textContent).toBe('Saved in this browser only. Server said 500. Leave anyway?');
    expect(button(document, 'Stay')).toBeTruthy();
    expect(button(document, 'Export working copy (.json)')).toBeUndefined();
    expect(document.querySelector('#leave-save-title')!.textContent).toBe('Save your progress?');
    expect(document.querySelector('[role=alert]')!.className).toContain('text-amber-900');
    await click(button(document, 'Leave anyway')!);
    expect(nav.push).toHaveBeenCalledWith('/dashboard');
  });

  it('Leave dialog: missing on the server offers [Export working copy (.json)] [Leave anyway]', async () => {
    builderAnswers({ kind: 'failed', reason: 'missing-on-server' });
    const snap = (e: Event) => {
      (e as CustomEvent<{ draft?: unknown }>).detail.draft = GOLDEN_DRAFT;
    };
    window.addEventListener('mci-om-snapshot', snap);
    try {
      const host = await page();
      await leave(host);
      expect(document.querySelector('[role=alert]')!.textContent).toBe(MISSING_ON_SERVER_MESSAGE + ' Leave anyway?');
      expect(button(document, 'Stay')).toBeUndefined();
      // Own title, plain (not warning) text, Export primary and Leave anyway secondary.
      expect(document.querySelector('#leave-save-title')!.textContent).toBe('Manual missing on server');
      const alertCls = document.querySelector('[role=alert]')!.className;
      expect(alertCls).toContain('text-gray-700');
      expect(alertCls).not.toMatch(/amber|red/);
      expect(button(document, 'Export working copy (.json)')!.className).toContain('bg-[#1565A3]');
      expect(button(document, 'Leave anyway')!.className).toContain('bg-white');
      expect(button(document, 'Leave anyway')!.className).not.toContain('#1565A3');
      const files = captureDownloads();
      await click(button(document, 'Export working copy (.json)')!);
      expect(files.map((f) => f.name)).toEqual([GOLDEN_NAME]);
      expect(nav.push).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener('mci-om-snapshot', snap);
    }
  });

  it('the plain Leave dialog is unchanged', async () => {
    const host = await mount(createElement(LeaveSaveDialog, { open: true, onSave: () => {}, onDiscard: () => {}, onCancel: () => {} }));
    expect(host.textContent).toContain('You have unsaved changes on this O&M draft.');
    expect(host.querySelector('#leave-save-title')!.textContent).toBe('Save your progress?');
    expect(button(host, 'Save draft')).toBeTruthy();
    expect(button(host, "Don't save")).toBeTruthy();
    expect(button(host, 'Cancel')).toBeTruthy();
  });
});

describe('"Manual not found": Export working copy (.json) primary, Dashboard secondary', () => {
  it('mid-session: says the work is in this browser and exports the manual still loaded (golden bytes)', async () => {
    const files = captureDownloads();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-21T17:00:00.000Z'));
    try {
      const host = await mount(createElement(OmMissingManual, { documentNumber: GOLDEN_DRAFT.documentNumber, live: GOLDEN_DRAFT }));
      expect(host.querySelector('h1')!.textContent).toBe('Manual not found');
      expect(host.textContent).toContain('There is no saved manual under ' + GOLDEN_DRAFT.documentNumber);
      expect(host.textContent).toContain(MISSING_ON_SERVER_MESSAGE);
      const exp = button(host, 'Export working copy (.json)')!;
      expect(exp.disabled).toBe(false);
      expect(exp.className).toContain('bg-[#1565A3]');
      const dash = host.querySelector('a[href="/dashboard"]')!;
      expect(dash.className).toContain('bg-white');
      expect(exp.compareDocumentPosition(dash) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      await click(exp);
      expect(files.map((f) => f.name)).toEqual([GOLDEN_NAME]);
      expect(await sha256(files[0].blob)).toBe(GOLDEN_SHA256);
    } finally {
      vi.useRealTimers();
    }
  });

  it("at boot: exports this browser's copy of that manual", async () => {
    const doc = 'MCI-TRT-9999997-BOOT-OMM-REV0';
    localStorage.setItem('mci_om_context', JSON.stringify({ documentNumber: 'MCI-PS-9999997-OTHER-OMM-REV0', projectType: 'PS' }));
    localStorage.setItem('mci_om_draft_' + doc, JSON.stringify({ fields: { s1_1: 'Kept here' }, ctx: { projectType: 'TRT', docType: 'OMM' } }));
    const files = captureDownloads();
    const host = await mount(createElement(OmMissingManual, { documentNumber: doc, live: null }));
    expect(host.textContent).toContain(MISSING_ON_SERVER_MESSAGE);
    await click(button(host, 'Export working copy (.json)')!);
    expect(files.map((f) => f.name)).toEqual([doc + '-TEMPLATE-SNAPSHOT.json']);
    const body = JSON.parse(await new Promise<string>((res) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result));
      r.readAsText(files[0].blob);
    }));
    expect(body).toMatchObject({ sourceDocumentNumber: doc, fields: { s1_1: 'Kept here' } });
  });

  it('at boot with no copy here: no Export button, Dashboard is the primary action, and the "saved in this browser" line is not shown', async () => {
    const host = await mount(createElement(OmMissingManual, { documentNumber: 'MCI-TRT-9999997-GONE-OMM-REV0', live: null }));
    expect(button(host, 'Export working copy (.json)')).toBeFalsy();
    expect(host.querySelectorAll('button')).toHaveLength(0);
    expect(host.textContent).toContain(NO_LOCAL_COPY_REASON);
    expect(host.textContent).not.toContain('Your latest work is saved in this browser');
    const dash = host.querySelector('a[href="/dashboard"]')!;
    expect(dash.className).toContain('bg-[#1565A3]');
  });
});
