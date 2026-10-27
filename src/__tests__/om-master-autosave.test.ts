/**
 * Masters never autosave (PLAN §2b / spec §7.1 / Designer #131 Must 1).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  isMasterAutosaveLocked,
  isOmAutosaveOn,
  setMasterAutosaveLocked,
  setOmAutosaveOn,
  OM_AUTOSAVE_KEY,
} from '@/lib/om-builder-autosave';

const src = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');

afterEach(() => {
  setMasterAutosaveLocked(false);
  try {
    localStorage.removeItem(OM_AUTOSAVE_KEY);
  } catch {
    /* ignore */
  }
});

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

  it('OmBuilder skips silent /api/drafts posts on a Master and locks autosave while open', () => {
    const b = src('src/components/OmBuilder.tsx');
    expect(b).toMatch(
      /if \(silent && bookRole\(ctx\.documentNumber, ctx\) === 'master'\) return \{ kind: 'none' \}/
    );
    expect(b).toMatch(/setMasterAutosaveLocked\(isMaster\)/);
    expect(b).toMatch(/if \(unsaved\) setDraftStatus\('Unsaved changes'\)/);
  });

  it('OmAutosaveToggle is disabled while a Master lock is on', () => {
    const t = src('src/components/OmAutosaveToggle.tsx');
    expect(t).toMatch(/isMasterAutosaveLocked/);
    expect(t).toMatch(/disabled=\{locked\}/);
    expect(t).toMatch(/Autosave is off on Masters/);
  });
});
