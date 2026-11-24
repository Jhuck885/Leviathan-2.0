// @vitest-environment jsdom
// The save status in the editor strip's upper-right corner (VERT 27 Oct): green #1B7A43 after a save
// the server confirmed (Save Draft and AutoSave alike) for 2 s, then a 300 ms fade back (none with
// reduced motion); red #C41230 after a failed save until the next save lands. Place unchanged;
// every colour keeps 4.5:1 on the strip's white.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createSaveToneController, saveToneFor, SAVE_TONE_OK_MS, type SaveTone } from '@/lib/om-save-status-tone';
import { resultFromServerReply, type SaveResult } from '@/lib/om-save-command';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }) }));
vi.mock('next/link', async () => {
  const { createElement: h } = await import('react');
  return { default: ({ href, children, ...p }: { href: string; children?: unknown }) => h('a', { href, ...p }, children as never) };
});
import { OmBuilderToolsSlot } from '@/components/OmBuilderToolsSlot';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const src = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');
const SAVED: SaveResult = { kind: 'saved', drive: false };

describe('saveToneFor', () => {
  it('green only for a server save; red for 409, network and other failures; nothing when no save was tried', () => {
    expect(saveToneFor(SAVED)).toBe('ok');
    expect(saveToneFor({ kind: 'saved-text-only' })).toBe('ok');
    expect(saveToneFor(resultFromServerReply({ ok: false, status: 409, data: { error: 'Conflict' } }))).toBe('error');
    expect(saveToneFor({ kind: 'browser-only', reason: 'The server could not be reached.' })).toBe('error');
    expect(saveToneFor({ kind: 'failed', reason: 'missing-on-server' })).toBe('error');
    expect(saveToneFor({ kind: 'failed', reason: 'busy' })).toBeNull();
    expect(saveToneFor({ kind: 'failed', reason: 'no-context' })).toBeNull();
    expect(saveToneFor({ kind: 'needs-sign-in' })).toBeNull();
    expect(saveToneFor({ kind: 'held' })).toBeNull();
  });
});

// The strip as the builder drives it: each finished save sets the status text (as postDraft does)
// and reports to the tone controller (as OmBuilder's postDraft wrapper does).
let finish: (r: SaveResult, text: string) => void = () => {};
let begin: () => void = () => {};
function Strip() {
  const [text, setText] = useState('');
  const [tone, setTone] = useState<SaveTone>(null);
  const [ctl] = useState(() => createSaveToneController({ onChange: setTone }));
  finish = (r, t) => {
    setText(t);
    ctl.report(r);
  };
  // A save starting, as OmBuilder's save command does: the line empties and green ends.
  begin = () => {
    setText('');
    ctl.begin();
  };
  return createElement(OmBuilderToolsSlot, {
    fixed: [],
    fields: {},
    customSections: {},
    sectionOverrides: {} as never,
    sectionGroups: [],
    extraMajors: [],
    documentNumber: 'MCI\u2013PS-9999997\u2013E2E\u2013TONE\u2013OMM\u2013REV0.1',
    setOpenMajors: () => {},
    setOpenSubs: () => {},
    draftStatus: text,
    draftTone: tone,
  });
}

let root: Root | null = null;
const status = () => document.querySelector('#om-doc-strip span[aria-live="polite"]') as HTMLElement;
const phoneStatus = () => document.querySelector('#om-doc-strip div[aria-live="polite"]') as HTMLElement;
const run = (r: SaveResult, t: string) => act(() => finish(r, t));

describe('the status line colour', () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    const host = document.createElement('div');
    document.body.appendChild(host);
    await act(async () => {
      root = createRoot(host);
      root.render(createElement(Strip));
    });
  });
  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  it('Save Draft: green, back to normal after 2 s with a 300 ms fade', () => {
    expect(SAVE_TONE_OK_MS).toBe(2000);
    run(SAVED, 'Draft saved. Open this number again any time.');
    expect(status().textContent).toBe('Draft saved. Open this number again any time.');
    expect(status().className).toContain('text-success');
    expect(phoneStatus().className).toContain('text-success');
    // Green comes on at once; only the way back fades.
    expect(status().className).toContain('transition-none');
    expect(status().className).not.toContain('transition-colors');
    act(() => void vi.advanceTimersByTime(SAVE_TONE_OK_MS - 1));
    expect(status().className).toContain('text-success');
    act(() => void vi.advanceTimersByTime(1));
    expect(status().className).not.toContain('text-success');
    expect(status().className).toContain('transition-colors duration-300 motion-reduce:transition-none');
    expect(status().className).toContain('text-[#4A4A4A]');
    expect(status().textContent).toBe('Draft saved. Open this number again any time.');
  });

  it('AutoSave: green the same way', () => {
    run(SAVED, 'AutoSaved');
    expect(status().textContent).toBe('AutoSaved');
    expect(status().className).toContain('text-success');
    act(() => void vi.advanceTimersByTime(SAVE_TONE_OK_MS));
    expect(status().className).toContain('text-[#4A4A4A]');
  });

  it('a failed save (409 or network): red until the next save lands, which turns it green', () => {
    run(resultFromServerReply({ ok: false, status: 409, data: { error: 'Conflict' } }), "Couldn't save. Saved in this browser only. Conflict");
    expect(status().className).toContain('text-[#C41230]');
    act(() => void vi.advanceTimersByTime(60_000));
    expect(status().className).toContain('text-[#C41230]');
    run({ kind: 'failed', reason: 'busy' }, 'Saved in this browser only. Another save was still running; click Save Draft.');
    expect(status().className).toContain('text-[#C41230]'); // nothing was tried: still red
    run({ kind: 'browser-only', reason: 'The server could not be reached.' }, "Couldn't save. Saved in this browser only (server unreachable).");
    expect(status().className).toContain('text-[#C41230]');
    run(SAVED, 'AutoSaved');
    expect(status().className).toContain('text-success');
    act(() => void vi.advanceTimersByTime(SAVE_TONE_OK_MS));
    expect(status().className).toContain('text-[#4A4A4A]');
  });

  it('green 2 s: the saved text is there AND green the whole window', () => {
    run(SAVED, 'Draft saved. Open this number again any time.');
    for (let at = 0; at < SAVE_TONE_OK_MS; at += 250) {
      expect(status().textContent).toBe('Draft saved. Open this number again any time.');
      expect(status().className).toContain('text-success');
      act(() => void vi.advanceTimersByTime(250));
    }
    expect(status().className).toContain('text-[#4A4A4A]');
  });

  it('a save starting during the green 2 s ends the green; a held save after it is not green', () => {
    run(SAVED, 'AutoSaved');
    act(() => void vi.advanceTimersByTime(500));
    act(() => begin());
    expect(status().className).not.toContain('text-success');
    run({ kind: 'held' }, 'Saved in this browser only. The server is busy; it will save when it is back.');
    expect(status().className).toContain('text-[#4A4A4A]');
    // Red is not ended by a save starting; only a save that lands turns it.
    run({ kind: 'browser-only', reason: 'x' }, "Couldn't save. Saved in this browser only. x");
    act(() => begin());
    run({ kind: 'failed', reason: 'busy' }, "Couldn't save. Saved in this browser only. x");
    expect(status().className).toContain('text-[#C41230]');
  });

  it('a failure during the green 2 s turns it red and it stays red', () => {
    run(SAVED, 'AutoSaved');
    act(() => void vi.advanceTimersByTime(1000));
    run({ kind: 'browser-only', reason: 'x' }, "Couldn't save. Saved in this browser only. x");
    act(() => void vi.advanceTimersByTime(SAVE_TONE_OK_MS * 2));
    expect(status().className).toContain('text-[#C41230]');
  });

  it('reduced motion: the colour changes at once (no ease); timing unchanged', () => {
    run(SAVED, 'AutoSaved');
    expect(status().className).toContain('transition-none');
    expect(phoneStatus().className).toContain('transition-none');
    act(() => void vi.advanceTimersByTime(SAVE_TONE_OK_MS));
    expect(status().className).toContain('text-[#4A4A4A]');
    expect(status().className).toContain('motion-reduce:transition-none');
    expect(phoneStatus().className).toContain('motion-reduce:transition-none');
  });
});

describe('wiring and contrast', () => {
  it('every server save goes through the toned postDraft: Save Draft (save command) and AutoSave', () => {
    const b = src('src/components/OmBuilder.tsx');
    expect(b).toMatch(/const result = await postDraftToServer\(silent\);\s*saveToneCtl\.report\(result\);/);
    expect(b).toMatch(/postDraftRef\.current = postDraft;/);
    expect(b).toMatch(/post: \(\) => postDraftRef\.current\(false\)/);
    expect(b).toMatch(/const result = await postDraft\(true\);/); // AutoSave (through autoSave)
    expect(b).toMatch(/draftTone=\{saveTone\}/);
    expect(src('src/components/OmBuilderToolsSlot.tsx')).toMatch(/className="om-doc-strip sticky z-40 bg-white/);
  });

  it('the tone classes live in a Tailwind content path, so the built CSS has them', () => {
    const tw = src('tailwind.config.ts');
    expect(tw).toContain("'./src/components/**/*.{js,ts,jsx,tsx,mdx}'");
    expect(tw).not.toContain('./src/lib/');
    const slot = src('src/components/OmBuilderToolsSlot.tsx');
    for (const c of ['text-success', "text-[#C41230]", 'transition-colors', 'duration-300', 'motion-reduce:transition-none']) expect(slot).toContain(c);
    // No class names in src/lib (not scanned by Tailwind).
    expect(src('src/lib/om-save-status-tone.ts')).not.toMatch(/text-success|transition-colors|duration-\d/);
  });

  it('one clear timer for the status line: a newer message is never wiped by an older save\'s timer', () => {
    const b = src('src/components/OmBuilder.tsx');
    expect(b).not.toMatch(/setTimeout\(\(\) => setDraftStatus\(''\)/);
    expect(b).toMatch(/const setDraftStatus = useCallback\(\(text: string\) => \{\s*window\.clearTimeout\(draftStatusTimerRef\.current\);/);
  });

  it('green, red and the normal grey all keep at least 4.5:1 on the white strip', () => {
    const lum = (hex: string) => {
      const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    };
    for (const c of ['#1B7A43', '#C41230', '#4A4A4A']) expect(1.05 / (lum(c) + 0.05)).toBeGreaterThanOrEqual(4.5);
  });
});
