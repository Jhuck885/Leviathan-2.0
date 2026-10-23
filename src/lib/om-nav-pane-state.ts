'use client';

// Shared open/closed state, so the toggle (in the bar today, the document strip later) and the
// pane can live in different parts of the tree. Remembered per browser.

import { useEffect, useState, useSyncExternalStore } from 'react';
import { NAV_W_DEFAULT, OM_NAV_PANE_ENABLED, clampNavWidth, navPaneFlagOn, navPaneInitiallyOpen } from './om-nav-pane';

export const NAV_OPEN_KEY = 'mci_om_nav_pane_open';
export const NAV_WIDTH_KEY = 'mci_om_nav_pane_w';
export const NAV_PANE_ID = 'om-nav-pane';
export const NAV_TOGGLE_ID = 'om-nav-pane-toggle';

type State = { open: boolean; ready: boolean };
let state: State = { open: false, ready: false };
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // No storage: the state still holds for this page.
  }
}

export function initNavPaneState() {
  if (state.ready || typeof window === 'undefined') return;
  state = { open: navPaneInitiallyOpen(window.innerWidth, read(NAV_OPEN_KEY)), ready: true };
  emit();
}

/** remember: false for the overlay and drawer, so a phone never reloads into an open drawer. */
export function setNavPaneOpen(open: boolean, remember = true) {
  if (state.open === open && state.ready) return;
  state = { open, ready: true };
  if (remember) write(NAV_OPEN_KEY, open ? '1' : '0');
  emit();
}

export function useNavPaneOpen(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state.open,
    () => false
  );
}

export function readNavWidth(): number {
  const raw = read(NAV_WIDTH_KEY);
  return raw ? clampNavWidth(Number(raw)) : NAV_W_DEFAULT;
}

export function writeNavWidth(w: number) {
  write(NAV_WIDTH_KEY, String(clampNavWidth(w)));
}

/** The feature flag, read after mount (localStorage and the URL are client-only). */
export function useNavPaneFlag(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let storage: Storage | null = null;
    try {
      storage = window.localStorage;
    } catch {
      storage = null;
    }
    setOn(navPaneFlagOn(OM_NAV_PANE_ENABLED, storage, window.location.search));
  }, []);
  return on;
}

/** Test-only reset. */
export function resetNavPaneStateForTests() {
  state = { open: false, ready: false };
  emit();
}
