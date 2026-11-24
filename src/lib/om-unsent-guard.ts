'use client';

import { useSyncExternalStore } from 'react';
import { downloadOfficialSnapshot, readOpenBuilderDraft } from './om-official-snapshot';

/**
 * Edits that never reached the server on a page that went read-only (its revision was superseded):
 * the one state the superseded bar, the Leave dialog and the unload prompt share. While the edits are
 * unsent and not exported, Open REV, Copy, header links and unload ask first (Export / Leave / Cancel).
 * The edits are also kept in this browser's copy of the book (persistOmDraftLocal), so a reload shows
 * them again; this state only decides what asks before leaving.
 */
export const UNSENT_TEXT = "Your last changes weren't saved.";
export const UNSENT_EXPORTED_TEXT = 'Your last changes were exported.';
export const UNSENT_LEAVE_QUESTION = 'Export them before you leave?';
export const EXPORT_REFUSED_PREFIX = 'Export refused.';

export type UnsentState = {
  /** The page went read-only with edits the server never got. */
  unsent: boolean;
  /** Those edits were exported to a file: nothing asks before leaving any more. */
  exported: boolean;
  busy: boolean;
  /** The last export's message (success, or the refusal). */
  msg: string;
  /** A leave is waiting on the question (the dialog is open). */
  asking: boolean;
};

const EMPTY: UnsentState = { unsent: false, exported: false, busy: false, msg: '', asking: false };
let state: UnsentState = EMPTY;
let pending: (() => void) | null = null;
const listeners = new Set<() => void>();
const set = (next: Partial<UnsentState>) => {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
};

export function getUnsentState(): UnsentState {
  return state;
}
export function subscribeUnsent(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}
export function useUnsentState(): UnsentState {
  return useSyncExternalStore(subscribeUnsent, getUnsentState, () => EMPTY);
}

/** Leaving would lose the edits: they are unsent and not exported. */
export function unsentGuardActive(): boolean {
  return state.unsent && !state.exported;
}

export function markUnsent(): void {
  if (!state.unsent) set({ unsent: true, exported: false, msg: '' });
}

/** A new page or book: nothing unsent. */
export function resetUnsent(): void {
  pending = null;
  state = EMPTY;
  listeners.forEach((l) => l());
}

/** Export the open book (the live page, unsent edits included). True when the file was made. */
export async function exportUnsent(): Promise<boolean> {
  if (state.busy) return false;
  set({ busy: true, msg: '' });
  let msg = '';
  try {
    msg = await downloadOfficialSnapshot(readOpenBuilderDraft());
  } catch {
    msg = 'Export failed.';
  }
  const ok = msg.startsWith('Working copy exported');
  set({ busy: false, msg, exported: state.exported || ok });
  return ok;
}

/**
 * Run `go` now when nothing would be lost; otherwise hold it and ask (the Leave dialog).
 * Returns true when it was held.
 */
export function guardLeave(go: () => void): boolean {
  if (!unsentGuardActive()) {
    go();
    return false;
  }
  pending = go;
  set({ asking: true, msg: state.msg.startsWith(EXPORT_REFUSED_PREFIX) ? state.msg : '' });
  return true;
}

/** The dialog's [Leave without them]: go without the edits (this browser's copy still has them). */
export function leaveWithoutUnsent(): void {
  const go = pending;
  pending = null;
  set({ asking: false });
  go?.();
}

/** The dialog's [Cancel]: stay on the page. */
export function cancelLeave(): void {
  pending = null;
  set({ asking: false });
}

/** The dialog's [Export working copy]: export, then go. A refused export stays and says why. */
export async function exportThenLeave(): Promise<void> {
  if (!(await exportUnsent())) return;
  leaveWithoutUnsent();
}

/** The native unload prompt while leaving would lose the edits. */
export function onUnsentBeforeUnload(e: BeforeUnloadEvent): void {
  if (!unsentGuardActive()) return;
  e.preventDefault();
  e.returnValue = '';
}
