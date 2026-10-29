/**
 * Superseded open: AutoSave locked, no save attempts / quiet overlay; masters/link skipped for
 * numbered docs; media mirror warns once on full quota; getFull matches case loosely.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  isOmAutosaveOn,
  isSupersededAutosaveLocked,
  setOmAutosaveOn,
  setSupersededAutosaveLocked,
} from '@/lib/om-builder-autosave';
import { mastersLinkApplies } from '@/lib/om-book-role';
import { saveOverlayOutcome } from '@/lib/om-save-overlay';
import {
  resetLocalMediaMirrorQuotaWarn,
  saveLocalMediaMirror,
} from '@/lib/om-local-media';
import { SUPERSEDED_CODE, SupersededBookError, supersededMessage } from '@/lib/draft-number-guard';

describe('mastersLinkApplies', () => {
  it('only Working and Master hit /api/masters/link (numbered docs do not → no 400)', () => {
    expect(mastersLinkApplies('working')).toBe(true);
    expect(mastersLinkApplies('master')).toBe(true);
    expect(mastersLinkApplies('document')).toBe(false);
  });
});

describe('superseded autosave lock', () => {
  afterEach(() => {
    setSupersededAutosaveLocked(false);
    setOmAutosaveOn(true);
  });

  it('forces AutoSave off while a superseded revision is open', () => {
    setOmAutosaveOn(true);
    expect(isOmAutosaveOn()).toBe(true);
    setSupersededAutosaveLocked(true);
    expect(isSupersededAutosaveLocked()).toBe(true);
    expect(isOmAutosaveOn()).toBe(false);
    setSupersededAutosaveLocked(false);
    expect(isOmAutosaveOn()).toBe(true);
  });
});

describe('superseded save → quiet overlay (no connection-error modal)', () => {
  it('kind none (what postDraft returns after SUPERSEDED) is quiet, not error', () => {
    expect(saveOverlayOutcome({ kind: 'none' })).toBe('quiet');
    // Contrast: a plain browser-only failure still errors (connection modal).
    expect(saveOverlayOutcome({ kind: 'browser-only', reason: 'down' })).toBe('error');
  });

  it('SupersededBookError carries currentDocumentNumber for the Open action', () => {
    const err = new SupersededBookError('0.2', 'FLOBOY-CORTEX-OMM-REV0.2');
    expect(err.code).toBe(SUPERSEDED_CODE);
    expect(err.currentRevision).toBe('0.2');
    expect(err.currentDocumentNumber).toBe('FLOBOY-CORTEX-OMM-REV0.2');
    expect(err.message).toBe(supersededMessage('0.2'));
  });
});

describe('local media mirror quota', () => {
  beforeEach(() => {
    resetLocalMediaMirrorQuotaWarn();
    vi.stubGlobal('window', { dispatchEvent: () => true });
    const map = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (_k: string, _v: string) => {
        const err = new Error('QuotaExceededError');
        (err as Error).name = 'QuotaExceededError';
        throw err;
      },
      removeItem: (k: string) => {
        map.delete(k);
      },
      clear: () => map.clear(),
      key: () => null,
      get length() {
        return map.size;
      },
    });
    // writeWithRoom walks localStorage keys; provide a minimal Storage shape
    Object.defineProperty(globalThis.localStorage, 'length', { get: () => map.size });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    resetLocalMediaMirrorQuotaWarn();
  });

  it('warns once when the store is full, never spams', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const map = { s1: { images: [{ dataUrl: 'data:image/png;base64,xx', name: 'a' }] } } as never;
    saveLocalMediaMirror('MCI-FB-9999997-E2E-OMM-REV0.1', map);
    saveLocalMediaMirror('MCI-FB-9999997-E2E-OMM-REV0.1', map);
    saveLocalMediaMirror('MCI-FB-9999997-E2E-OMM-REV0.1', map);
    expect(warn.mock.calls.filter((c) => String(c[0]).includes('Local media mirror')).length).toBe(1);
    warn.mockRestore();
  });
});
