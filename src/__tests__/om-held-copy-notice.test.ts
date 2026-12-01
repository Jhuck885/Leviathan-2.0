// @vitest-environment jsdom
// The set-aside notice: wording, Download copy (exact held bytes, never applied), the mark until
// download, the quota-failure copy, alert role and focus, and the focus-visible ring.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  HELD_COPY_FAILED_MESSAGE,
  HELD_COPY_MESSAGE,
  HELD_COPY_TITLE,
  OmHeldCopyNotice,
} from '@/components/OmHeldCopyNotice';
import { heldCopyNotice, setAsideLocalCopy } from '@/lib/om-local-book-cache';

const DOC = 'MCI–PS-9999997–HELDNOTICE–OMM–REV0.1';
const DRAFT = JSON.stringify({ documentNumber: DOC, ctx: { psTemplateId: 'ps-wtp' }, fields: { s1: 'Foreign stock text' } });


function blobText(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error ?? new Error('read'));
    r.readAsText(b);
  });
}

function mount(props: Parameters<typeof OmHeldCopyNotice>[0]) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  let root: Root;
  act(() => {
    root = createRoot(el);
    root.render(createElement(OmHeldCopyNotice, props));
  });
  return {
    el,
    unmount() {
      act(() => root.unmount());
      el.remove();
    },
  };
}

describe('OmHeldCopyNotice', () => {
  const store = new Map<string, string>();
  const memory: Storage = {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    key: (i) => [...store.keys()][i] ?? null,
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => void store.set(k, String(v)),
    removeItem: (k) => void store.delete(k),
  };

  afterEach(() => {
    store.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  it('kept: the wording says the work is still kept, Download gives the exact held bytes, and the mark stays until download', async () => {
    vi.stubGlobal('localStorage', memory);
    memory.setItem('mci_om_draft_' + DOC, DRAFT);
    const outcome = setAsideLocalCopy(memory, DOC);
    if (!outcome || outcome.stored !== 'kept') throw new Error('expected the copy to be kept');
    const clicks: { name: string; body: string }[] = [];
    const blobs: Blob[] = [];
    vi.stubGlobal('URL', {
      createObjectURL: (b: Blob) => {
        blobs.push(b);
        return 'blob:held-copy';
      },
      revokeObjectURL: () => undefined,
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicks.push({ name: this.download, body: '' });
    });
    const dismissed: string[] = [];
    const downloaded: string[] = [];
    const view = mount({
      kind: 'kept',
      documentNumber: DOC,
      heldBytes: outcome.held,
      onDismiss: () => dismissed.push('dismiss'),
      onDownloaded: () => downloaded.push('downloaded'),
    });
    const root = view.el.querySelector('[data-testid="om-held-copy"]') as HTMLElement;
    expect(root.getAttribute('role')).toBe('alert');
    expect(root.tabIndex).toBe(-1);
    expect(document.activeElement).toBe(root);
    expect(root.className).toContain('focus-visible:ring-2');
    expect(root.className).toContain('focus-visible:ring-amber-500');
    expect(root.textContent).toContain(HELD_COPY_TITLE);
    expect(root.textContent).toContain(HELD_COPY_MESSAGE);
    expect(root.textContent).not.toContain('without saving it');
    const buttons = [...root.querySelectorAll('button')];
    expect(buttons.map((b) => b.textContent)).toEqual(['Dismiss', 'Download copy']);
    for (const b of buttons) {
      expect(b.className).toContain('focus-visible:ring-2');
      expect(b.className).toContain('focus-visible:ring-[#1565A3]');
    }

    act(() => buttons[0].click());
    expect(dismissed).toEqual(['dismiss']);
    expect(downloaded).toEqual([]);
    expect(heldCopyNotice(memory, DOC)).toBe('kept');
    expect(memory.getItem('mci_om_draft_' + DOC)).toBeNull();

    act(() => buttons[1].click());
    expect(clicks).toHaveLength(1);
    expect(blobs).toHaveLength(1);
    expect(await blobText(blobs[0])).toBe(outcome.held);
    expect(clicks[0].name).toMatch(/browser-copy\.json$/);
    expect(downloaded).toEqual(['downloaded']);
    expect(heldCopyNotice(memory, DOC)).toBeNull();
    expect(memory.getItem('mci_om_draft_' + DOC)).toBeNull();
    view.unmount();
  });

  it('quota failure: the copy does not say the work was kept, and Download still offers the exact bytes from this visit', async () => {
    const clicks: string[] = [];
    const blobs: Blob[] = [];
    vi.stubGlobal('URL', {
      createObjectURL: (b: Blob) => {
        blobs.push(b);
        return 'blob:held-failed';
      },
      revokeObjectURL: () => undefined,
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicks.push(this.download);
    });
    const held = JSON.stringify({ documentNumber: DOC, heldAt: '2026-12-01T18:00:00.000Z', keys: { 'mci_om_draft_': DRAFT } });
    const view = mount({
      kind: 'failed',
      documentNumber: DOC,
      heldBytes: held,
      onDismiss: () => undefined,
    });
    const root = view.el.querySelector('[data-testid="om-held-copy"]') as HTMLElement;
    expect(root.getAttribute('data-kind')).toBe('failed');
    expect(root.textContent).toContain(HELD_COPY_FAILED_MESSAGE);
    expect(root.textContent).not.toContain('still kept');
    expect(root.textContent).not.toContain('without saving it');
    const download = [...root.querySelectorAll('button')].find((b) => b.textContent === 'Download copy');
    expect(download).toBeTruthy();
    act(() => download!.click());
    expect(await blobText(blobs[0])).toBe(held);
    view.unmount();
  });

  it('quota failure with nothing left to download has no Download copy control', () => {
    const view = mount({
      kind: 'failed',
      documentNumber: DOC,
      heldBytes: null,
      onDismiss: () => undefined,
    });
    const root = view.el.querySelector('[data-testid="om-held-copy"]') as HTMLElement;
    expect(root.textContent).toContain(HELD_COPY_FAILED_MESSAGE);
    expect(root.textContent).not.toContain('still kept');
    expect([...root.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Dismiss']);
    view.unmount();
  });
});
