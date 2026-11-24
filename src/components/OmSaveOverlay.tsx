'use client';

/**
 * The save overlay (Designer spec rev1): a scrim and a centred card while a manual save runs.
 * Timing lives in om-save-overlay; this draws the view it is given and handles focus and keys.
 * Editor only: print and PDF output never include it.
 */
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { OM_SAVE_RESULT_EVENT, OM_SAVE_START_EVENT, type SaveResult } from '@/lib/om-save-command';
import {
  HIDDEN_VIEW,
  SAVED_LABEL,
  SAVE_ERROR_LABEL,
  SAVE_ERROR_SUBLINE,
  SAVING_LABEL,
  STILL_SAVING_SUBLINE,
  saveOverlaySubline,
  type SaveOverlayStore,
  type SaveOverlayView,
} from '@/lib/om-save-overlay';

const BLOCKED_EVENTS = ['keydown', 'keypress', 'keyup', 'beforeinput', 'paste', 'cut', 'drop'] as const;

const focusRing = 'focus:outline focus:outline-2 focus:outline-offset-2 focus:outline-[#1565A3]';

export function OmSaveOverlay({
  view,
  onRetry,
  onClose,
  editorId,
  errorSubline,
  onReload,
}: {
  view: SaveOverlayView;
  onRetry: () => void;
  onClose: () => void;
  /** A refused empty save: the primary action is Reload book (Retry would be refused again). */
  onReload?: () => void;
  /** The error card's own words when the general line would be wrong (a refused empty save). */
  errorSubline?: string;
  /** The editor element that gets aria-busy while saving. */
  editorId?: string;
}) {
  const { phase } = view;
  const visible = phase !== 'hidden';
  const cardRef = useRef<HTMLDivElement>(null);
  const retryRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const labelId = useId();
  const sublineId = useId();

  // Where focus was when the overlay opened; it goes back there when the overlay closes.
  const wasVisible = useRef(false);
  if (visible && !wasVisible.current && typeof document !== 'undefined') {
    const a = document.activeElement;
    returnTo.current = a instanceof HTMLElement && a !== document.body ? a : null;
  }
  wasVisible.current = visible;

  const restoreFocus = () => {
    const el = returnTo.current;
    if (el && el.isConnected) el.focus({ preventScroll: true });
  };

  useEffect(() => {
    if (phase === 'error') retryRef.current?.focus();
    else if (phase === 'hidden' || phase === 'saving') {
      // Back from the error card (Close or Retry), or the overlay closed: focus returns where it was.
      const a = document.activeElement;
      if (!a || a === document.body || cardRef.current?.contains(a) || !a.isConnected) restoreFocus();
    }
  }, [phase]);

  // Saving: the editor is busy; input to it waits until the save ends.
  useEffect(() => {
    if (!editorId) return;
    const el = document.getElementById(editorId);
    if (!el) return;
    if (phase === 'saving') el.setAttribute('aria-busy', 'true');
    else el.removeAttribute('aria-busy');
    return () => el.removeAttribute('aria-busy');
  }, [phase, editorId]);

  useEffect(() => {
    if (!visible) return;
    const block = (e: Event) => {
      // The error card takes its own keys (Tab trap, Esc, its buttons); nothing else gets input.
      if (phase === 'error' && cardRef.current?.contains(e.target as Node)) return;
      e.preventDefault();
      e.stopPropagation();
    };
    for (const type of BLOCKED_EVENTS) document.addEventListener(type, block, true);
    return () => {
      for (const type of BLOCKED_EVENTS) document.removeEventListener(type, block, true);
    };
  }, [visible, phase]);

  if (!visible) return null;

  const onErrorKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      const next = document.activeElement === retryRef.current ? closeRef.current : retryRef.current;
      next?.focus();
    }
  };

  const error = phase === 'error';
  const saved = phase === 'saved' || phase === 'closing';

  return (
    <div
      data-testid="om-save-overlay"
      data-phase={phase}
      className={`fixed inset-0 z-[10000] flex items-center justify-center bg-[rgba(17,24,39,0.24)] print:hidden transition-opacity duration-150 motion-reduce:transition-none ${
        phase === 'closing' ? 'opacity-0' : 'opacity-100'
      }`}
      onMouseDown={(e) => {
        if (!cardRef.current?.contains(e.target as Node)) e.preventDefault();
      }}
    >
      <div
        ref={cardRef}
        data-testid="om-save-overlay-card"
        {...(error
          ? { role: 'alertdialog', 'aria-modal': true, 'aria-labelledby': labelId, 'aria-describedby': sublineId, onKeyDown: onErrorKey }
          : { role: 'status', 'aria-live': 'polite' as const })}
        className={`${onReload ? 'w-[340px] max-w-[calc(100vw-32px)]' : 'w-[280px]'} ${error ? '' : 'min-h-[140px]'} bg-white border border-[#D0D7DE] rounded-[6px] p-6 shadow-[0_8px_24px_rgba(0,0,0,0.12)] flex flex-col items-center gap-3 text-center`}
      >
        {error ? (
          <ErrorIcon />
        ) : (
          <span className="relative block w-8 h-8" aria-hidden="true">
            <span
              className={`absolute inset-0 transition-opacity duration-[120ms] motion-reduce:transition-none ${saved ? 'opacity-0' : 'opacity-100'}`}
            >
              <Spinner />
            </span>
            <span
              className={`absolute inset-0 transition-opacity duration-[120ms] motion-reduce:transition-none ${saved ? 'opacity-100' : 'opacity-0'}`}
            >
              <Check />
            </span>
          </span>
        )}
        <p id={labelId} className="text-[14px] leading-5 font-semibold text-mci-charcoal">
          {error ? SAVE_ERROR_LABEL : saved ? SAVED_LABEL : SAVING_LABEL}
        </p>
        {error ? (
          <p id={sublineId} className="text-[12px] leading-[17px] text-mci-grey">
            {errorSubline || SAVE_ERROR_SUBLINE}
          </p>
        ) : phase === 'saving' && view.stillSaving ? (
          <p className="text-[12px] leading-[17px] text-mci-grey">{STILL_SAVING_SUBLINE}</p>
        ) : null}
        {error ? (
          <div className="flex items-center justify-center gap-6">
            <button
              ref={retryRef}
              type="button"
              onClick={onReload || onRetry}
              className={`${onReload ? 'px-3' : 'w-[84px]'} h-7 rounded-[4px] bg-[#1565A3] text-white text-[12px] font-semibold ${focusRing}`}
            >
              {onReload ? 'Reload book' : 'Retry'}
            </button>
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              className={`w-[84px] h-7 rounded-[4px] bg-white border border-[#C9D1D9] text-mci-charcoal text-[12px] font-semibold ${focusRing}`}
            >
              Close
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function Spinner() {
  return (
    <svg
      data-testid="om-save-spinner"
      width="32"
      height="32"
      viewBox="0 0 32 32"
      className="block animate-[spin_800ms_linear_infinite] motion-reduce:animate-none"
    >
      <circle cx="16" cy="16" r="14.5" fill="none" stroke="#DDE3EA" strokeWidth="3" />
      <path d="M16 1.5 A14.5 14.5 0 0 1 30.5 16" fill="none" stroke="#1565A3" strokeWidth="3" />
    </svg>
  );
}

function Check() {
  return (
    <svg data-testid="om-save-check" width="32" height="32" viewBox="0 0 32 32" className="block">
      <circle cx="16" cy="16" r="16" className="fill-success" />
      <polyline points="8,16 14,22 25,10" fill="none" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ErrorIcon() {
  return (
    <svg data-testid="om-save-error-icon" width="32" height="32" viewBox="0 0 32 32" className="block" aria-hidden="true">
      <circle cx="16" cy="16" r="16" fill="#C41230" />
      <rect x="14.5" y="8" width="3" height="11" rx="1" fill="#FFFFFF" />
      <circle cx="16" cy="24" r="2" fill="#FFFFFF" />
    </svg>
  );
}

/** The overlay bound to a save-overlay store: only this re-renders as the save moves along. */
export function OmSaveOverlayHost({
  store,
  onRetry,
  onReloadBook,
  editorId,
}: {
  store: SaveOverlayStore;
  onRetry: () => void;
  /** Opens the saved copy of this book; offered instead of Retry after a refused empty save. */
  onReloadBook?: () => void;
  editorId?: string;
}) {
  const view = useSyncExternalStore(store.subscribe, store.getView, () => HIDDEN_VIEW);
  // The last save's result picks the error card's subline; a new save clears it.
  const [errorSubline, setErrorSubline] = useState<string | undefined>(undefined);
  useEffect(() => {
    const onStart = () => setErrorSubline(undefined);
    const onResult = (e: Event) => setErrorSubline(saveOverlaySubline((e as CustomEvent<SaveResult>).detail));
    window.addEventListener(OM_SAVE_START_EVENT, onStart);
    window.addEventListener(OM_SAVE_RESULT_EVENT, onResult);
    return () => {
      window.removeEventListener(OM_SAVE_START_EVENT, onStart);
      window.removeEventListener(OM_SAVE_RESULT_EVENT, onResult);
    };
  }, []);
  return (
    <OmSaveOverlay
      view={view}
      onRetry={onRetry}
      onClose={store.controller.close}
      editorId={editorId}
      errorSubline={errorSubline}
      onReload={errorSubline && onReloadBook ? onReloadBook : undefined}
    />
  );
}
