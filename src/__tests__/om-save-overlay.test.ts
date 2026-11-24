// @vitest-environment jsdom
// Save overlay (Designer spec rev1, save-overlay/spec-rev1.md): only a save the user asked for
// (Save Draft, Ctrl/Cmd+S, Retry) opens it; AutoSave and the other saves never do. Nothing shows
// for 300 ms; once shown "Saving…" stays at least 600 ms; after 10 s a subline asks to keep the page
// open; Saved holds 800 ms then fades 150 ms (none with reduced motion) and focus goes back;
// any failure (a 409 or a network error included) is the error card with Retry (focused) and Close.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import postcss from 'postcss';
import tailwind from 'tailwindcss';
import tailwindConfig from '../../tailwind.config';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, createElement, useEffect, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  createSaveOverlayController,
  createSaveOverlayStore,
  HIDDEN_VIEW,
  saveOverlayOutcome,
  STILL_SAVING_SUBLINE,
  type SaveOverlayView,
} from '@/lib/om-save-overlay';
import { resultFromServerReply, type SaveResult } from '@/lib/om-save-command';
import { createSaveNowResponder, requestSave } from '@/lib/om-open-book-save';
import { OmSaveOverlayHost } from '@/components/OmSaveOverlay';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const src = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');

describe('timing (fake timers)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const make = (reduced = false) => {
    const phases: string[] = [];
    let view: SaveOverlayView = HIDDEN_VIEW;
    const c = createSaveOverlayController({
      onChange: (v) => {
        view = v;
        phases.push(v.phase + (v.stillSaving ? '+still' : ''));
      },
      reducedMotion: () => reduced,
    });
    return { c, phases, view: () => view };
  };

  it('a save that succeeds under 300 ms shows nothing at all (no flash, no Saved)', () => {
    const { c, phases, view } = make();
    const id = c.start();
    vi.advanceTimersByTime(299);
    c.finish('saved', id);
    vi.advanceTimersByTime(5000);
    expect(phases.filter((p) => p !== 'hidden')).toEqual([]);
    expect(view().phase).toBe('hidden');
  });

  it('shown at 300 ms, Saving stays at least 600 ms, Saved holds 800 ms, then fades 150 ms', () => {
    const { c, view } = make();
    const id = c.start();
    vi.advanceTimersByTime(300);
    expect(view().phase).toBe('saving');
    vi.advanceTimersByTime(50); // the server answers 50 ms after the overlay showed
    c.finish('saved', id);
    expect(view().phase).toBe('saving');
    vi.advanceTimersByTime(549);
    expect(view().phase).toBe('saving');
    vi.advanceTimersByTime(1);
    expect(view().phase).toBe('saved'); // 600 ms after it showed
    vi.advanceTimersByTime(799);
    expect(view().phase).toBe('saved');
    vi.advanceTimersByTime(1);
    expect(view().phase).toBe('closing');
    vi.advanceTimersByTime(150);
    expect(view().phase).toBe('hidden');
  });

  it('a save longer than 600 ms of showing goes to Saved as soon as it ends', () => {
    const { c, view } = make();
    const id = c.start();
    vi.advanceTimersByTime(2000);
    c.finish('saved', id);
    expect(view().phase).toBe('saved');
  });

  it('after 10 s still saving the subline appears', () => {
    const { c, view } = make();
    c.start();
    vi.advanceTimersByTime(9999);
    expect(view()).toEqual({ phase: 'saving', stillSaving: false });
    vi.advanceTimersByTime(1);
    expect(view()).toEqual({ phase: 'saving', stillSaving: true });
  });

  it('a failure under 300 ms still shows the error card; after showing it waits out the 600 ms', () => {
    const a = make();
    const id = a.c.start();
    vi.advanceTimersByTime(100);
    a.c.finish('error', id);
    expect(a.view().phase).toBe('error');
    vi.advanceTimersByTime(60_000);
    expect(a.view().phase).toBe('error'); // no auto-dismiss

    const b = make();
    const id2 = b.c.start();
    vi.advanceTimersByTime(400);
    b.c.finish('error', id2);
    expect(b.view().phase).toBe('saving');
    vi.advanceTimersByTime(500);
    expect(b.view().phase).toBe('error');
  });

  it('Retry from the error card shows Saving at once and keeps it 600 ms', () => {
    const { c, view } = make();
    c.finish('error', c.start());
    expect(view().phase).toBe('error');
    const id = c.start();
    expect(view().phase).toBe('saving');
    c.finish('saved', id);
    expect(view().phase).toBe('saving');
    vi.advanceTimersByTime(600);
    expect(view().phase).toBe('saved');
  });

  it('reduced motion: no fade (states swap at once), Saved still holds 800 ms', () => {
    const { c, phases, view } = make(true);
    const id = c.start();
    vi.advanceTimersByTime(1000);
    c.finish('saved', id);
    vi.advanceTimersByTime(799);
    expect(view().phase).toBe('saved');
    vi.advanceTimersByTime(1);
    expect(view().phase).toBe('hidden');
    expect(phases).not.toContain('closing');
  });

  it('a save that ends at sign-in closes the overlay quietly', () => {
    const { c, view } = make();
    const id = c.start();
    vi.advanceTimersByTime(500);
    c.finish('quiet', id);
    expect(view().phase).toBe('hidden');
  });
});

describe('outcome', () => {
  const r = (x: SaveResult) => saveOverlayOutcome(x);
  it('Saved only on a server success; 409, network and every other failure are errors', () => {
    expect(r({ kind: 'saved', drive: true })).toBe('saved');
    expect(r({ kind: 'saved-text-only' })).toBe('saved');
    expect(r(resultFromServerReply({ ok: false, status: 409, data: { error: 'Conflict' } }))).toBe('error');
    expect(r(resultFromServerReply({ ok: true, status: 200, data: { ok: false } }))).toBe('error');
    expect(r({ kind: 'browser-only', reason: 'Failed to fetch' })).toBe('error');
    expect(r({ kind: 'failed', reason: 'error' })).toBe('error');
    expect(r({ kind: 'failed', reason: 'timeout' })).toBe('error');
    expect(r({ kind: 'failed', reason: 'busy' })).toBe('error');
    expect(r({ kind: 'held' })).toBe('error');
    expect(r({ kind: 'needs-sign-in' })).toBe('quiet');
  });
});

// A builder wired like OmBuilder: the save-now responder runs the save command; a manual request
// starts the overlay, the result finishes it. `post` stands in for the real POST /api/drafts.
let post: ReturnType<typeof vi.fn<() => Promise<SaveResult>>>;
function Builder() {
  const [store] = useState(() => createSaveOverlayStore({ reducedMotion: () => reduced }));
  useEffect(() => {
    const r = createSaveNowResponder(
      () => false,
      async ({ manual }) => {
        const id = manual ? store.controller.start() : undefined;
        let res: SaveResult = { kind: 'failed', reason: 'error' };
        try {
          res = await post();
          return res;
        } catch {
          return res;
        } finally {
          if (id !== undefined) store.controller.finish(saveOverlayOutcome(res), id);
        }
      }
    );
    window.addEventListener('mci-om-save-draft-now', r.onSaveNow);
    return () => window.removeEventListener('mci-om-save-draft-now', r.onSaveNow);
  }, [store]);
  return createElement(
    'div',
    null,
    createElement('div', { id: 'om-canvas-root' }, createElement('input', { 'data-testid': 'field', defaultValue: 'my edit' })),
    createElement(OmSaveOverlayHost, { store, onRetry: () => void requestSave({ manual: true }), editorId: 'om-canvas-root' })
  );
}

let reduced = false;
let root: Root | null = null;
let host: HTMLElement;
const overlay = () => document.querySelector('[data-testid="om-save-overlay"]') as HTMLElement | null;
const card = () => document.querySelector('[data-testid="om-save-overlay-card"]') as HTMLElement | null;
const field = () => document.querySelector('[data-testid="field"]') as HTMLInputElement;
const btn = (t: string) => [...document.querySelectorAll('button')].find((b) => b.textContent === t) as HTMLButtonElement;
const tick = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const key = (el: Element, k: string, init: KeyboardEventInit = {}) => {
  const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init });
  act(() => void el.dispatchEvent(e));
  return e;
};
/** A server answer we release by hand. */
const deferred = () => {
  let resolve!: (r: SaveResult) => void;
  let reject!: (e: unknown) => void;
  const p = new Promise<SaveResult>((a, b) => {
    resolve = a;
    reject = b;
  });
  return { p, resolve, reject };
};

describe('the overlay in the builder', () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    reduced = false;
    post = vi.fn<() => Promise<SaveResult>>();
    host = document.createElement('div');
    document.body.appendChild(host);
    await act(async () => {
      root = createRoot(host);
      root.render(createElement(Builder));
    });
    field().focus();
  });
  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    host.remove();
    vi.useRealTimers();
  });

  it('manual save: Saving (status, editor busy, focus kept, input and Esc blocked), Saved, then gone with focus back', async () => {
    const d = deferred();
    post.mockReturnValueOnce(d.p);
    await act(async () => void requestSave({ manual: true }));
    await tick(299);
    expect(overlay()).toBeNull();
    await tick(1);
    expect(overlay()?.dataset.phase).toBe('saving');
    expect(card()?.getAttribute('role')).toBe('status');
    expect(card()?.getAttribute('aria-live')).toBe('polite');
    expect(card()?.textContent).toContain('Saving\u2026');
    expect(document.getElementById('om-canvas-root')?.getAttribute('aria-busy')).toBe('true');
    expect(document.activeElement).toBe(field());
    expect(key(field(), 'a').defaultPrevented).toBe(true); // typing into the editor waits
    expect(key(field(), 'Escape').defaultPrevented).toBe(true);
    expect(overlay()?.dataset.phase).toBe('saving'); // Esc does nothing
    await tick(9700);
    expect(card()?.textContent).toContain(STILL_SAVING_SUBLINE);
    await act(async () => d.resolve({ kind: 'saved', drive: true }));
    expect(overlay()?.dataset.phase).toBe('saved');
    expect(card()?.textContent).toContain('Saved');
    expect(document.querySelector('[data-testid="om-save-check"] circle')?.getAttribute('class')).toBe('fill-success');
    expect(document.getElementById('om-canvas-root')?.hasAttribute('aria-busy')).toBe(false);
    await tick(800);
    expect(overlay()?.dataset.phase).toBe('closing');
    await tick(150);
    expect(overlay()).toBeNull();
    expect(document.activeElement).toBe(field());
    expect(key(field(), 'a').defaultPrevented).toBe(false);
  });

  it('a manual save under 300 ms shows nothing', async () => {
    post.mockResolvedValueOnce({ kind: 'saved', drive: true });
    await act(async () => void requestSave({ manual: true }));
    await tick(5000);
    expect(overlay()).toBeNull();
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('AutoSave and the other saves never open it', async () => {
    const d = deferred();
    post.mockReturnValueOnce(d.p);
    await act(async () => void requestSave()); // Leave dialog, Save & Close, Copy, Rename, owed saves
    await tick(2000);
    expect(overlay()).toBeNull();
    await act(async () => d.resolve({ kind: 'failed', reason: 'error' }));
    await tick(2000);
    expect(overlay()).toBeNull();
  });

  it('409: the error card (alertdialog, Retry focused, Tab trapped); Retry re-runs the save and it saves', async () => {
    post.mockResolvedValueOnce(resultFromServerReply({ ok: false, status: 409, data: { error: 'Conflict' } }));
    await act(async () => void requestSave({ manual: true }));
    await tick(0);
    expect(overlay()?.dataset.phase).toBe('error');
    const c = card()!;
    expect(c.getAttribute('role')).toBe('alertdialog');
    const label = document.getElementById(c.getAttribute('aria-labelledby')!);
    expect(label?.textContent).toBe("Couldn't save.");
    expect(document.getElementById(c.getAttribute('aria-describedby')!)?.textContent).toBe(
      'Check your connection, then select Retry. Your changes are still here.'
    );
    expect(document.activeElement).toBe(btn('Retry'));
    key(btn('Retry'), 'Tab');
    expect(document.activeElement).toBe(btn('Close'));
    key(btn('Close'), 'Tab');
    expect(document.activeElement).toBe(btn('Retry'));
    key(btn('Retry'), 'Tab', { shiftKey: true });
    expect(document.activeElement).toBe(btn('Close'));
    await tick(60_000);
    expect(overlay()?.dataset.phase).toBe('error'); // stays until the user acts

    const d = deferred();
    post.mockReturnValueOnce(d.p);
    await act(async () => btn('Retry').click());
    expect(post).toHaveBeenCalledTimes(2);
    expect(overlay()?.dataset.phase).toBe('saving');
    expect(document.activeElement).toBe(field()); // focus back on the editor during Saving
    await act(async () => d.resolve({ kind: 'saved', drive: false }));
    await tick(600);
    expect(overlay()?.dataset.phase).toBe('saved');
    await tick(950);
    expect(overlay()).toBeNull();
    expect(field().value).toBe('my edit');
  });

  it('network error: error card; Close (and Esc) return to the editor with the changes kept', async () => {
    post.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await act(async () => void requestSave({ manual: true }));
    await tick(0);
    expect(overlay()?.dataset.phase).toBe('error');
    await act(async () => btn('Close').click());
    expect(overlay()).toBeNull();
    expect(document.activeElement).toBe(field());
    expect(field().value).toBe('my edit');

    post.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await act(async () => void requestSave({ manual: true }));
    await tick(0);
    expect(document.activeElement).toBe(btn('Retry'));
    key(btn('Retry'), 'Escape');
    expect(overlay()).toBeNull();
    expect(document.activeElement).toBe(field());
    expect(field().value).toBe('my edit');
    expect(post).toHaveBeenCalledTimes(2);
  });

  it('reduced motion: static ring, no fades, states swap at once; Saved still holds 800 ms', async () => {
    reduced = true;
    const d = deferred();
    post.mockReturnValueOnce(d.p);
    await act(async () => void requestSave({ manual: true }));
    await tick(300);
    const spin = document.querySelector('[data-testid="om-save-spinner"]')!;
    expect(spin.getAttribute('class')).toContain('motion-reduce:animate-none');
    expect(overlay()!.className).toContain('motion-reduce:transition-none');
    await act(async () => d.resolve({ kind: 'saved', drive: true }));
    await tick(600);
    expect(overlay()?.dataset.phase).toBe('saved');
    await tick(799);
    expect(overlay()?.dataset.phase).toBe('saved');
    await tick(1);
    expect(overlay()).toBeNull();
  });
});

describe('the Saved check once the cross-fade ends (styles from this build\'s Tailwind)', () => {
  // The app's own Tailwind utilities for the overlay, so getComputedStyle sees the real classes.
  beforeAll(async () => {
    const css = (
      await postcss([tailwind({ ...(tailwindConfig as object), content: [join(process.cwd(), 'src/components/OmSaveOverlay.tsx')] } as never)]).process(
        '@tailwind utilities;',
        { from: undefined }
      )
    ).css;
    const st = document.createElement('style');
    st.textContent = css;
    document.head.appendChild(st);
  });
  beforeEach(async () => {
    vi.useFakeTimers();
    reduced = false;
    post = vi.fn<() => Promise<SaveResult>>();
    host = document.createElement('div');
    document.body.appendChild(host);
    await act(async () => {
      root = createRoot(host);
      root.render(createElement(Builder));
    });
  });
  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    host.remove();
    vi.useRealTimers();
  });
  /** Opacity the element is painted with: its own times every ancestor's. */
  const paintedOpacity = (el: Element | null) => {
    let o = 1;
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
      const v = getComputedStyle(e).opacity;
      o *= v === '' ? 1 : Number(v);
    }
    return o;
  };

  it('after the 120 ms cross-fade the check is #1B7A43 at full opacity, on the white card (not under the scrim)', async () => {
    const d = deferred();
    post.mockReturnValueOnce(d.p);
    await act(async () => void requestSave({ manual: true }));
    await tick(300);
    await act(async () => d.resolve({ kind: 'saved', drive: true }));
    await tick(600);
    expect(overlay()?.dataset.phase).toBe('saved');
    await tick(120); // the spinner/check cross-fade is 120 ms
    expect(overlay()?.dataset.phase).toBe('saved');
    const circle = document.querySelector('[data-testid="om-save-check"] circle')!;
    expect(getComputedStyle(circle).fill.toUpperCase()).toBe('#1B7A43');
    expect(paintedOpacity(circle)).toBe(1);
    expect(paintedOpacity(document.querySelector('[data-testid="om-save-spinner"]'))).toBe(0);
    // The scrim is the backdrop behind the card; the card itself is opaque white.
    expect(getComputedStyle(card()!).backgroundColor).toMatch(/^rgb\(255 255 255( \/ var\(--tw-bg-opacity, ?1\))?\)$/);
    // Still full until the 800 ms hold ends (the fade-out starts at closing).
    await tick(670);
    expect(overlay()?.dataset.phase).toBe('saved');
    expect(paintedOpacity(circle)).toBe(1);
  });
});

describe('wiring in the app', () => {
  it('Save Draft, Ctrl/Cmd+S and Retry ask for the overlay; AutoSave posts without the save command', () => {
    const b = src('src/components/OmBuilder.tsx');
    expect(b).toMatch(/const saveDraft = \(\) => \{\s*void requestSave\(\{ manual: true \}\);/);
    expect(b).toMatch(/onRetry=\{\(\) => void requestSave\(\{ manual: true \}\)\}/);
    expect(b).toMatch(/const overlayId = req\?\.manual \? saveOverlay\.controller\.start\(\) : undefined;/);
    // AutoSave: preference gate, then structural baseline vs open snapshot, then silent post.
    // Saves on real edits (fingerprint differs); open-time identity never POSTs.
    expect(b).toMatch(/if \(!isOmAutosaveOn\(\)\) return;/);
    expect(b).toMatch(/const baseline = loadedBaselineRef\.current;/);
    expect(b).toMatch(/persistableDraftFingerprint\(/);
    expect(b).toMatch(/if \(now === baseline\) return;/);
    // AutoSave posts silently through autoSave (postDraft(true)), which only announces start and result.
    expect(b).toMatch(/const result = await postDraft\(true\);/);
    expect(b).toMatch(/void autoSave\(\);/);
    const client = src('src/app/om-builder/OmBuilderClient.tsx');
    expect(client).toMatch(/e\.key === 's' \|\| e\.key === 'S'\)\) \{\s*e\.preventDefault\(\);\s*void requestSave\(\{ manual: true \}\);/);
    // The Leave dialog's Save keeps its own flow (no overlay).
    expect(client).toMatch(/leaveActionFor\(await requestSave\(\)\)/);
  });

  it('the success token is #1B7A43 (5.4:1 on white, at least 4.5:1)', () => {
    expect(src('tailwind.config.ts')).toMatch(/success: '#1B7A43'/);
    const lum = (hex: string) => {
      const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    };
    expect(1.05 / (lum('#1B7A43') + 0.05)).toBeGreaterThanOrEqual(4.5);
  });
});
