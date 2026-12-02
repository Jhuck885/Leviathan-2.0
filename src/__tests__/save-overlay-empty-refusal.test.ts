// @vitest-environment jsdom
// A refused empty save (empty-over-content) shows its own words on the error card, not the general
// "Check your connection… Your changes are still here." Every other failure keeps the general line.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createSaveOverlayStore, SAVE_ERROR_SUBLINE, saveOverlaySubline } from '@/lib/om-save-overlay';
import { OM_SAVE_RESULT_EVENT, OM_SAVE_START_EVENT, type SaveResult } from '@/lib/om-save-command';
import { EMPTY_SAVE_MESSAGE } from '@/lib/book-body-content';
import { OmSaveOverlayHost } from '@/components/OmSaveOverlay';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('saveOverlaySubline', () => {
  it('is the refusal message for empty-over-content only', () => {
    expect(saveOverlaySubline({ kind: 'failed', reason: 'empty-over-content' })).toBe(EMPTY_SAVE_MESSAGE);
    expect(saveOverlaySubline({ kind: 'failed', reason: 'error' })).toBeUndefined();
    expect(saveOverlaySubline({ kind: 'failed', reason: 'busy' })).toBeUndefined();
    expect(saveOverlaySubline({ kind: 'browser-only', reason: 'x' })).toBeUndefined();
  });
});

describe('error card text', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });
  const save = async (store: ReturnType<typeof createSaveOverlayStore>, result: SaveResult) => {
    // The builder's order: start event, then finish, then the result event.
    await act(async () => {
      window.dispatchEvent(new CustomEvent(OM_SAVE_START_EVENT));
      const id = store.controller.start();
      store.controller.finish('error', id);
      window.dispatchEvent(new CustomEvent(OM_SAVE_RESULT_EVENT, { detail: result }));
    });
  };
  const card = () => document.querySelector('[data-testid="om-save-overlay-card"]')?.textContent || '';
  const buttons = () => [...document.querySelectorAll('[data-testid="om-save-overlay-card"] button')].map((b) => b.textContent);
  it('refused empty save: Reload book (primary) and Close, no Retry; Reload book opens the saved copy', async () => {
    const store = createSaveOverlayStore();
    let retries = 0;
    let reloads = 0;
    await act(async () => root.render(createElement(OmSaveOverlayHost, { store, onRetry: () => void (retries += 1), onReloadBook: () => void (reloads += 1) })));
    await save(store, { kind: 'failed', reason: 'empty-over-content' });
    expect(buttons()).toEqual(['Reload book', 'Close']);
    expect(document.activeElement?.textContent).toBe('Reload book');
    // Wider card (340px) so the four-line message does not leave one word on its last line.
    expect(document.querySelector('[data-testid="om-save-overlay-card"]')?.className).toContain('w-[340px]');
    await act(async () => (document.querySelector('[data-testid="om-save-overlay-card"] button') as HTMLButtonElement).click());
    expect(reloads).toBe(1);
    expect(retries).toBe(0);
  });

  it('shows the refusal message, not "check your connection"', async () => {
    const store = createSaveOverlayStore();
    await act(async () => root.render(createElement(OmSaveOverlayHost, { store, onRetry: () => {}, onReloadBook: () => {} })));
    await save(store, { kind: 'failed', reason: 'empty-over-content' });
    expect(card()).toContain(EMPTY_SAVE_MESSAGE);
    expect(card()).not.toContain(SAVE_ERROR_SUBLINE);
    // The next failed save that is not a refusal goes back to the general line.
    await act(async () => store.controller.close());
    await save(store, { kind: 'failed', reason: 'error' });
    expect(card()).toContain(SAVE_ERROR_SUBLINE);
    expect(card()).not.toContain(EMPTY_SAVE_MESSAGE);
  });
  it('a general failure keeps the general line', async () => {
    const store = createSaveOverlayStore();
    await act(async () => root.render(createElement(OmSaveOverlayHost, { store, onRetry: () => {} })));
    await save(store, { kind: 'browser-only', reason: 'The server could not be reached.' });
    expect(card()).toContain(SAVE_ERROR_SUBLINE);
    expect(buttons()).toEqual(['Retry', 'Close']);
    expect(document.querySelector('[data-testid="om-save-overlay-card"]')?.className).toContain('w-[280px]');
  });
});
