'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { COPY_FAILED_MESSAGE, copyNumberExample, copyNumberProblem, copyNumberStart } from '@/lib/om-copy-number';
import { uiDocNumber } from '@/lib/om-unnumbered';

export type CopyOutcome =
  | { kind: 'done'; to: string }
  | { kind: 'error'; message: string }
  /** Only a text copy was saved; the person decides whether to copy anyway. */
  | { kind: 'ask'; question: string };

type Props = {
  open: boolean;
  from: string;
  onClose: () => void;
  onSubmit: (typed: string, allowTextOnly: boolean) => Promise<CopyOutcome>;
  onDone: (to: string) => void;
};

const INPUT_BASE = 'mt-1 w-full rounded border px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-offset-2';
const INPUT_OK = 'border-gray-300 focus:ring-[#1565A3]';
const INPUT_BAD = 'border-[#C41230] focus:ring-[#C41230]';

/** Copy this book to a new number: replaces the browser's own prompt and confirm boxes. */
export function OmCopyBookDialog({ open, from, onClose, onSubmit, onDone }: Props) {
  const [value, setValue] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState('');
  const [ask, setAsk] = useState('');
  const [madeTo, setMadeTo] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLFormElement>(null);
  /** In flight, set before any await, so fast repeat clicks send one request. */
  const inFlight = useRef(false);
  const openerRef = useRef<HTMLElement | null>(null);
  const start = copyNumberStart(from);
  const example = copyNumberExample(from);

  useEffect(() => {
    if (!open) return;
    openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    inFlight.current = false;
    setValue(start?.value ?? '');
    setTouched(false);
    setBusy(false);
    setServerError('');
    setAsk('');
    setMadeTo('');
    const id = window.requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      if (start) el.setSelectionRange(start.selStart, start.selEnd);
    });
    return () => {
      window.cancelAnimationFrame(id);
      const opener = openerRef.current;
      // The File menu item that opened it is gone once its menu closes; the File button is what is left.
      const fileButton = [...document.querySelectorAll<HTMLElement>('button[aria-haspopup="menu"]')].find((b) => (b.textContent || '').trim() === 'File');
      const back = opener?.isConnected && opener !== document.body ? opener : fileButton;
      back?.focus();
    };
    // `start` is derived from `from`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, from]);

  // On the document, so Esc works even after a click leaves focus on the (briefly disabled) button.
  // Tab and Shift+Tab stay inside the dialog (same trap as ChangePasswordDialog).
  const locked = busy || !!madeTo;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (!locked) onClose();
        return;
      }
      if (e.key !== 'Tab' || !panelRef.current) return;
      const focusables = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])')
      );
      if (!focusables.length) {
        e.preventDefault();
        panelRef.current.focus();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (!panelRef.current.contains(active)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, locked, onClose]);

  if (!open) return null;

  const problem = copyNumberProblem(from, value);
  const untouchedPrefill = !!start && value === start.value;
  const shownProblem = serverError || (touched && !untouchedPrefill && problem ? problem : '');

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    if (inFlight.current || madeTo) return;
    setTouched(true);
    if (problem) return;
    inFlight.current = true;
    setBusy(true);
    setServerError('');
    try {
      const out = await onSubmit(value, !!ask);
      if (out.kind === 'done') {
        setMadeTo(out.to);
        onDone(out.to);
        return;
      }
      if (out.kind === 'ask') setAsk(out.question);
      else {
        setAsk('');
        setServerError(out.message);
      }
    } catch {
      setAsk('');
      setServerError(COPY_FAILED_MESSAGE);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  const label = madeTo ? 'Copy made' : busy ? 'Copying\u2026' : ask ? 'Copy anyway' : 'Make copy';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="copy-book-title"
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4 print:hidden"
    >
      <form
        ref={panelRef}
        tabIndex={-1}
        onSubmit={(e) => void submit(e)}
        className="w-full max-w-lg rounded-lg bg-white shadow-xl border border-gray-200 p-5"
      >
        <h2 id="copy-book-title" className="text-base font-semibold text-[#1C1C1C]">
          Copy this book to a new number
        </h2>
        <p className="mt-1 text-sm text-[#4A4A4A]">
          Makes a new book with all the same sections and content. The original stays unchanged.
        </p>
        <div className="mt-4 text-sm font-medium text-[#1C1C1C]">Copying from</div>
        <div className="mt-1 break-all rounded bg-gray-50 border border-gray-200 px-3 py-2 font-mono text-sm text-[#4A4A4A]" data-testid="copy-from">
          {uiDocNumber(from) || 'This book'}
        </div>
        <label className="mt-3 block text-sm font-medium text-[#1C1C1C]" htmlFor="copy-book-number">
          New document number
        </label>
        <input
          id="copy-book-number"
          ref={inputRef}
          className={`${INPUT_BASE} ${shownProblem ? INPUT_BAD : INPUT_OK}`}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setServerError('');
            setAsk('');
          }}
          onBlur={() => setTouched(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') setTouched(true);
          }}
          disabled={busy || !!madeTo}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={shownProblem ? true : undefined}
          aria-describedby="copy-book-help"
        />
        <p id="copy-book-help" className="mt-1 text-xs text-[#4A4A4A]">
          {start
            ? 'Type the new project number over the highlighted part. Plain hyphens are fine.'
            : 'Plain hyphens are fine.'}{' '}
          Example: <span className="font-mono break-all">{example}</span>
        </p>
        {shownProblem ? (
          <p role="alert" className="mt-2 rounded border border-red-200 bg-red-50 px-2.5 py-2 text-sm text-[#C41230]">
            {shownProblem}
          </p>
        ) : null}
        {ask && !shownProblem ? (
          <p role="alert" className="mt-2 rounded border border-amber-300 bg-amber-50 px-2.5 py-2 text-sm text-amber-900">
            {ask}
          </p>
        ) : null}
        {madeTo ? (
          <p role="status" className="mt-2 rounded border border-green-200 bg-green-50 px-2.5 py-2 text-sm text-green-900">
            Copy made: <span className="font-mono break-all">{madeTo}</span>. Opening it now.
          </p>
        ) : null}
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            className="h-9 px-3 rounded border border-gray-300 text-sm font-medium text-[#1C1C1C] hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-[#2B6CB0] disabled:opacity-60"
            onClick={onClose}
            disabled={busy || !!madeTo}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="h-9 px-3 rounded bg-[#2B6CB0] text-sm font-medium text-white hover:bg-[#255ea0] disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-[#1565A3] focus:ring-offset-2"
            disabled={busy || !!madeTo || !!problem}
          >
            {label}
          </button>
        </div>
      </form>
    </div>
  );
}
