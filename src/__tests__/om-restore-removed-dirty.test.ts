// @vitest-environment jsdom
// Restore all's Undo (SuperGrok r2 S1): Undo, Restore and Restore all mark the page unsaved (they fire
// no input event), and the Undo ends on any later change to sections, overrides, text or images.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { markBuilderEdited, OM_BUILDER_EDITED } from '@/lib/om-builder-edited';
import { restoreUndoAfterSave, restoreUndoStillValid } from '@/lib/om-restore-removed';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/components/AppNav', () => ({ AppNav: () => createElement('header', null, createElement('a', { href: '/dashboard' }, 'Dashboard')) }));
vi.mock('@/components/OmBuilder', () => ({
  OmBuilder: () => createElement('button', { type: 'button', onClick: () => markBuilderEdited() }, 'Undo'),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
});

describe('Restore all Undo: unsaved flag and lifetime', () => {
  it('a builder button that calls markBuilderEdited turns on the unsaved-changes banner and the leave warning', async () => {
    const { default: OmBuilderClient } = await import('@/app/om-builder/OmBuilderClient');
    const host = document.createElement('div');
    document.body.appendChild(host);
    await act(async () => {
      root = createRoot(host);
      root.render(createElement(OmBuilderClient));
    });
    expect(host.textContent).not.toMatch(/Unsaved changes/);
    // Leaving by the header with nothing unsaved: no dialog.
    const undo = [...host.querySelectorAll('button')].find((b) => b.textContent === 'Undo')!;
    await act(async () => {
      undo.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 5));
    });
    expect(host.textContent).toMatch(/Unsaved changes/);
    const link = host.querySelector('header a')!;
    await act(async () => {
      link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    expect(document.body.textContent).toMatch(/You have unsaved changes/);
  });

  it('markBuilderEdited fires OM_BUILDER_EDITED on the document', () => {
    const seen = vi.fn();
    document.addEventListener(OM_BUILDER_EDITED, seen);
    markBuilderEdited();
    document.removeEventListener(OM_BUILDER_EDITED, seen);
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it('the Undo stays only while sections, overrides, text and images are the same objects as right after Restore all', () => {
    const after = { customs: {}, overrides: {}, fields: {}, mediaMap: {} };
    expect(restoreUndoStillValid(after, { ...after })).toBe(true);
    for (const key of ['customs', 'overrides', 'fields', 'mediaMap'] as const) {
      expect(restoreUndoStillValid(after, { ...after, [key]: {} })).toBe(false);
    }
  });

  it('a Save Draft ends the Undo only when the server kept the book; a failed save and an AutoSave keep it (SuperGrok r4 nit)', () => {
    const undo = { count: 3 };
    expect(restoreUndoAfterSave(undo, { silent: false, kept: true })).toBeNull();
    expect(restoreUndoAfterSave(undo, { silent: false, kept: false })).toBe(undo);
    expect(restoreUndoAfterSave(undo, { silent: true, kept: true })).toBe(undo);
    expect(restoreUndoAfterSave(undo, { silent: true, kept: false })).toBe(undo);
    expect(restoreUndoAfterSave(null, { silent: false, kept: true })).toBeNull();
  });

  it('the builder decides after the server answers: postDraft no longer drops the Undo before sending', () => {
    const src = readFileSync(join(process.cwd(), 'src/components/OmBuilder.tsx'), 'utf8');
    const body = src.slice(src.indexOf('const postDraft = useCallback('), src.indexOf('const postDraftRef'));
    const send = body.indexOf("await send(serverPayload)");
    expect(send).toBeGreaterThan(0);
    expect(body.slice(0, send)).not.toMatch(/setRestoreAllUndo\(null\)/);
    expect(body.slice(body.lastIndexOf('finally {'))).toMatch(/setRestoreAllUndo\(\(undo\) => restoreUndoAfterSave\(undo, \{ silent, kept \}\)\)/);
    expect((body.match(/kept = true;/g) || []).length).toBe(2);
  });
});
