// @vitest-environment jsdom
// Restore all's Undo (SuperGrok r2 S1): Undo, Restore and Restore all mark the page unsaved (they fire
// no input event), and the Undo ends on any later change to sections, overrides, text or images.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { markBuilderEdited, OM_BUILDER_EDITED } from '@/lib/om-builder-edited';
import { restoreUndoStillValid } from '@/lib/om-restore-removed';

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
});
