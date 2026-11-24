// @vitest-environment jsdom
// A refused empty save (empty-over-content) shows its own words on the error card, not the general
// "Check your connection… Your changes are still here." Every other failure keeps the general line.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  createSaveOverlayController,
  createSaveOverlayStore,
  HIDDEN_VIEW,
  SAVE_ERROR_SUBLINE,
  saveOverlaySubline,
  type SaveOverlayView,
} from '@/lib/om-save-overlay';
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

describe('controller carries the subline to the error card', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const make = () => {
    let view: SaveOverlayView = HIDDEN_VIEW;
    const c = createSaveOverlayController({ onChange: (v) => (view = v) });
    return { c, view: () => view };
  };
  it('fast refusal (under 300 ms)', () => {
    const { c, view } = make();
    const id = c.start();
    c.finish('error', id, EMPTY_SAVE_MESSAGE);
    expect(view()).toEqual({ phase: 'error', stillSaving: false, subline: EMPTY_SAVE_MESSAGE });
  });
  it('refusal after the card showed', () => {
    const { c, view } = make();
    const id = c.start();
    vi.advanceTimersByTime(400);
    c.finish('error', id, EMPTY_SAVE_MESSAGE);
    vi.advanceTimersByTime(1000);
    expect(view().phase).toBe('error');
    expect(view().subline).toBe(EMPTY_SAVE_MESSAGE);
  });
  it('a general failure has no subline', () => {
    const { c, view } = make();
    const id = c.start();
    c.finish('error', id);
    expect(view()).toEqual({ phase: 'error', stillSaving: false });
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
  const card = () => document.querySelector('[data-testid="om-save-overlay-card"]')?.textContent || '';
  it('shows the refusal message, not "check your connection"', async () => {
    const store = createSaveOverlayStore();
    await act(async () => root.render(createElement(OmSaveOverlayHost, { store, onRetry: () => {} })));
    await act(async () => store.controller.finish('error', store.controller.start(), EMPTY_SAVE_MESSAGE));
    expect(card()).toContain(EMPTY_SAVE_MESSAGE);
    expect(card()).not.toContain(SAVE_ERROR_SUBLINE);
  });
  it('a general failure keeps the general line', async () => {
    const store = createSaveOverlayStore();
    await act(async () => root.render(createElement(OmSaveOverlayHost, { store, onRetry: () => {} })));
    await act(async () => store.controller.finish('error', store.controller.start()));
    expect(card()).toContain(SAVE_ERROR_SUBLINE);
  });
});
