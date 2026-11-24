// #227 review follow-ups: chip names the cause and offers Export when Retry can't work (S5), the
// remaining save messages are chip states (S7), one glyph per meaning (N1), announce only what matters
// (N5), the revision tail always shows (S4), the read-only CSS leaves fields alone (M1), and the
// AutoSave toggle is off and disabled on a read-only revision (S2).
// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { act, createElement as h } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  CHIP_GAVE_UP,
  CHIP_MISSING,
  CHIP_NOT_SAVED,
  CHIP_REFUSED,
  CHIP_SUPERSEDED,
  CHIP_TEXT_ONLY,
  saveChipView,
  type SaveChipView,
} from '@/lib/om-save-state';
import { resultFromServerReply, type SaveResult } from '@/lib/om-save-command';
import { splitRevisionTail } from '@/lib/om-doc-number-tail';
import { CHIP_GLYPH, OmSaveStateChip } from '@/components/OmSaveStateChip';
import { OmAutosaveToggle } from '@/components/OmAutosaveToggle';
import { AUTOSAVE_READ_ONLY_TITLE, isOmAutosaveOn, setOmReadOnlyRevision } from '@/lib/om-builder-autosave';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const fmt = (iso: string) => (iso ? '9:41 PM' : '');
const base = { dirty: false, saving: false, last: null as SaveResult | null, savedAt: '2026-11-24T03:41:00.000Z' };
const reply = (status: number, data: Record<string, unknown>) => resultFromServerReply({ ok: false, status, data });

let root: Root | null = null;
let host: HTMLDivElement | null = null;
const mount = (node: Parameters<Root['render']>[0]) => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(node));
};
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  setOmReadOnlyRevision(false);
});

describe('chip: the cause, and Export when Retry cannot work (S5)', () => {
  it('superseded names the cause and offers Export, not Retry', () => {
    const v = saveChipView({ ...base, dirty: true, last: reply(409, { error: 'Superseded by REV B.', code: 'SUPERSEDED' }) }, fmt);
    expect(v).toMatchObject({ state: 'not-saved', label: CHIP_SUPERSEDED, retry: false, exportCopy: true, danger: true });
  });
  it('a book gone from the server names that and offers Export', () => {
    const v = saveChipView({ ...base, dirty: true, last: { kind: 'failed', reason: 'missing-on-server' } }, fmt);
    expect(v.label).toBe(CHIP_MISSING);
    expect(v.exportCopy).toBe(true);
  });
  it('a server that refused for a reason says so', () => {
    const v = saveChipView({ ...base, dirty: true, last: reply(400, { error: 'Bad book' }) }, fmt);
    expect([CHIP_REFUSED, CHIP_NOT_SAVED]).toContain(v.label);
    if (!v.retry) expect(v.label).toBe(CHIP_REFUSED);
  });
  it('a network failure keeps the plain label with Retry and no Export', () => {
    const v = saveChipView({ ...base, dirty: true, last: { kind: 'browser-only', reason: 'The server could not be reached.' } }, fmt);
    expect(v).toMatchObject({ label: CHIP_NOT_SAVED, retry: true });
    expect(v.exportCopy).toBeFalsy();
  });
  it('the rendered chip shows Export in Retry\u2019s place and calls it', () => {
    let exported = 0;
    const v = saveChipView({ ...base, dirty: true, last: reply(409, { error: 'x', code: 'SUPERSEDED' }) }, fmt);
    mount(h(OmSaveStateChip, { view: v, onRetry: () => undefined, onExport: () => void (exported += 1) }));
    expect(host!.querySelector('[data-testid="om-save-chip-retry"]')).toBeNull();
    const btn = host!.querySelector<HTMLButtonElement>('[data-testid="om-save-chip-export"]')!;
    expect(btn.className).toContain('focus-visible:outline-[#1565A3]');
    act(() => btn.click());
    expect(exported).toBe(1);
  });
});

describe('chip: the last status-line save messages are chip states (S7)', () => {
  it('another save was running: red, named, with Retry', () => {
    expect(saveChipView({ ...base, gaveUp: true }, fmt)).toMatchObject({ state: 'not-saved', label: CHIP_GAVE_UP, retry: true, danger: true });
  });
  it('text saved but pictures stayed here: Saved \u00b7 text only, not red, says why in the tooltip', () => {
    const v = saveChipView({ ...base, last: { kind: 'saved', drive: false }, picturesHere: true }, fmt);
    expect(v).toMatchObject({ state: 'saved-text-only', label: CHIP_TEXT_ONLY, danger: false });
    expect(v.title).toContain('stayed in this browser');
    expect(saveChipView({ ...base, last: { kind: 'saved-text-only' } }, fmt).state).toBe('saved-text-only');
  });
  it('held for the server: Not saved, kept in this browser', () => {
    const v = saveChipView({ ...base, dirty: true, last: { kind: 'held' } }, fmt);
    expect(v).toMatchObject({ state: 'not-saved', danger: true });
  });
});

describe('chip: glyphs (N1) and what screen readers hear (N5)', () => {
  it('pending and failed never share a glyph', () => {
    expect(CHIP_GLYPH.unsaved).not.toBe(CHIP_GLYPH['not-saved']);
    expect(CHIP_GLYPH['not-saved']).toBe('\u2715');
  });
  it('AutoSave landing, typing and saving are quiet; a manual save and a failure are announced', () => {
    expect(saveChipView({ ...base, last: { kind: 'saved', drive: false }, lastManual: false }, fmt).announce).toBe(false);
    expect(saveChipView({ ...base, dirty: true }, fmt).announce).toBe(false);
    expect(saveChipView({ ...base, saving: true }, fmt).announce).toBe(false);
    expect(saveChipView({ ...base, last: { kind: 'saved', drive: false }, lastManual: true }, fmt).announce).toBe(true);
    expect(saveChipView({ ...base, dirty: true, last: { kind: 'browser-only', reason: 'x' } }, fmt).announce).toBe(true);
  });
  it('the live region stays empty for quiet changes and speaks the announced ones', () => {
    const quiet: SaveChipView = saveChipView({ ...base, dirty: true }, fmt);
    mount(h(OmSaveStateChip, { view: quiet }));
    const live = () => host!.querySelector('[data-testid="om-save-chip-live"]')!;
    expect(live().getAttribute('role')).toBe('status');
    expect(live().textContent).toBe('');
    act(() => root!.render(h(OmSaveStateChip, { view: saveChipView({ ...base, dirty: true, last: { kind: 'browser-only', reason: 'x' } }, fmt) })));
    expect(live().textContent).toBe(CHIP_NOT_SAVED);
    // The visible chip itself is not a live region (no announcement for every AutoSave).
    expect(host!.querySelector('[data-testid="om-save-chip"]')!.getAttribute('aria-live')).toBeNull();
  });
});

describe('document strip: the revision tail always shows (S4)', () => {
  it('splits the REV suffix off the number', () => {
    expect(splitRevisionTail('MCI\u2013PS-9999997\u2013AUDITFIX\u2013PUMP STATION\u2013WSP\u2013REV0.2')).toEqual({
      head: 'MCI\u2013PS-9999997\u2013AUDITFIX\u2013PUMP STATION\u2013WSP',
      tail: '\u2013REV0.2',
    });
    expect(splitRevisionTail('MCI-OM-1-REV_1').tail).toBe('-REV_1');
    expect(splitRevisionTail('MCI-OM-1')).toEqual({ head: 'MCI-OM-1', tail: '' });
    expect(splitRevisionTail('')).toEqual({ head: '', tail: '' });
  });
});

describe('read-only CSS (M1, S1)', () => {
  const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8');
  const ro = css.split('\n').filter((l) => l.includes('[data-om-readonly]'));
  it('no background override on fields, so table header cells keep their own colours', () => {
    const block = css.slice(css.indexOf('[data-om-readonly]'), css.indexOf('}', css.lastIndexOf('[data-om-readonly]')) + 1);
    expect(block).not.toMatch(/background/);
    expect(ro.some((l) => /\[data-om-readonly\]\s+(input|textarea|select|\[contenteditable\])\s*[,{]/.test(l))).toBe(false);
  });
  it('the hide rule covers edit buttons but lets a view-only control opt out', () => {
    expect(ro.some((l) => l.includes('button:not([data-om-readonly-keep])'))).toBe(true);
    expect(ro.some((l) => /\[data-om-readonly\] button\s*,/.test(l))).toBe(false);
  });
});

describe('AutoSave toggle on a read-only revision (S2)', () => {
  it('shows off and disabled with the reason, and comes back when the revision closes', () => {
    mount(h(OmAutosaveToggle));
    const sw = () => host!.querySelector<HTMLButtonElement>('button[role="switch"]')!;
    expect(sw().disabled).toBe(false);
    act(() => setOmReadOnlyRevision(true));
    expect(sw().disabled).toBe(true);
    expect(sw().getAttribute('aria-checked')).toBe('false');
    expect(sw().title).toBe(AUTOSAVE_READ_ONLY_TITLE);
    expect(sw().className).toContain('opacity-50');
    expect(isOmAutosaveOn()).toBe(false);
    act(() => setOmReadOnlyRevision(false));
    expect(sw().disabled).toBe(false);
  });
});
