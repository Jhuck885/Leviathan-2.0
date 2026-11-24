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
// The page hands its unsaved flag to the builder, whose save-state chip shows it ("Unsaved changes").
vi.mock('@/components/OmBuilder', () => ({
  OmBuilder: ({ unsaved }: { unsaved?: boolean }) =>
    createElement(
      'div',
      null,
      createElement('button', { type: 'button', onClick: () => markBuilderEdited() }, 'Undo'),
      unsaved ? createElement('span', null, 'Unsaved changes') : null
    ),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
});

describe('Restore all Undo: unsaved flag and lifetime', () => {
  it('a builder button that calls markBuilderEdited turns on the unsaved flag the save chip shows and the leave warning', async () => {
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
    const after = { customs: {}, overrides: {} };
    const undo = { count: 3, after };
    const sent = after;
    expect(restoreUndoAfterSave(undo, { silent: false, kept: true, sent })).toBeNull();
    expect(restoreUndoAfterSave(undo, { silent: false, kept: false, sent })).toBe(undo);
    expect(restoreUndoAfterSave(undo, { silent: true, kept: true, sent })).toBe(undo);
    expect(restoreUndoAfterSave(undo, { silent: true, kept: false, sent })).toBe(undo);
    expect(restoreUndoAfterSave(null, { silent: false, kept: true, sent })).toBeNull();
  });

  it('a kept Save Draft that sent the book from before Restore all (in flight when it was clicked) keeps the Undo (SuperGrok r5 S1)', () => {
    const before = { customs: { 4: [] }, overrides: { hidden: ['s5'] } };
    const after = { customs: { 4: [], 5: [] }, overrides: { hidden: [] } };
    const undo = { count: 2, customs: before.customs, overrides: before.overrides, after };
    // The race: the save carried the pre-restore sections and overrides; the server holds that book.
    expect(restoreUndoAfterSave(undo, { silent: false, kept: true, sent: before })).toBe(undo);
    // Either one stale is enough to keep it: by identity, the saved book is not the restored one.
    expect(restoreUndoAfterSave(undo, { silent: false, kept: true, sent: { customs: after.customs, overrides: before.overrides } })).toBe(undo);
    expect(restoreUndoAfterSave(undo, { silent: false, kept: true, sent: { customs: before.customs, overrides: after.overrides } })).toBe(undo);
    // Undo before its `after` mark is set (the render right after Restore all): keep it.
    expect(restoreUndoAfterSave({ count: 2 } as { count: number; after?: typeof after }, { silent: false, kept: true, sent: after })).toEqual({ count: 2 });
    // The next Save Draft, which sends the restored book, ends it.
    expect(restoreUndoAfterSave(undo, { silent: false, kept: true, sent: { customs: after.customs, overrides: after.overrides } })).toBeNull();
  });

  it('the builder decides after the server answers: postDraft no longer drops the Undo before sending', () => {
    const src = readFileSync(join(process.cwd(), 'src/components/OmBuilder.tsx'), 'utf8');
    const body = src.slice(src.indexOf('const postDraftToServer = useCallback('), src.indexOf('const postDraftRef'));
    const send = body.indexOf("await send(serverPayload)");
    expect(send).toBeGreaterThan(0);
    expect(body.slice(0, send)).not.toMatch(/setRestoreAllUndo\(null\)/);
    // The finally passes what this save sent: the same customSections / sectionOverrides the payload was built from.
    expect(body.slice(body.lastIndexOf('finally {'))).toMatch(
      /setRestoreAllUndo\(\(undo\) => restoreUndoAfterSave\(undo, \{ silent, kept, sent: \{ customs: customSections, overrides: sectionOverrides \} \}\)\)/
    );
    expect(body).toMatch(/customSections: rebucketCustomSections\(customSections\),[\s\S]*?\n\s+sectionOverrides,\n/);
    expect(body).not.toMatch(/const (customSections|sectionOverrides)\b/);
    expect((body.match(/kept = true;/g) || []).length).toBe(2);
  });
});
