'use client';

import { useEffect, useRef } from 'react';
import { clearHeldCopyNotice, heldCopyFile, type HeldCopyKind } from '@/lib/om-local-book-cache';

export const HELD_COPY_TITLE = 'Browser copy set aside';
export const HELD_COPY_MESSAGE =
  'This browser had a copy of this book. The saved book opened instead. ' +
  "Your browser copy wasn't saved over it, and it's still kept in this browser.";
export const HELD_COPY_FAILED_MESSAGE =
  'This browser had a copy of this book. The saved book opened instead. ' +
  "Your browser copy wasn't saved over it. This browser could not keep a copy of it.";

/** The same book, same template: this browser's newer unsaved work. Keep my version puts it in the editor, unsaved. */
export const KEEP_COPY_TITLE = 'Unsaved changes found in this browser';
export const KEEP_COPY_MESSAGE =
  'This browser had newer changes to this book that were never saved. The saved book opened instead. ' +
  "Your changes weren't saved over it, and they're still kept in this browser.";
export const KEEP_COPY_FAILED_MESSAGE =
  'This browser had newer changes to this book that were never saved. The saved book opened instead. ' +
  "Your changes weren't saved over it. This browser could not keep a second copy, so keep them now or download a copy.";
export const KEEP_COPY_HELP = 'Puts them back here, unsaved';

const BTN =
  'rounded border border-[#1565A3] px-3 py-1.5 text-sm font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#1565A3]';
const BTN_SECONDARY = `${BTN} bg-white text-[#1565A3] hover:bg-blue-50`;
const BTN_PRIMARY = `${BTN} bg-[#1565A3] text-white hover:bg-[#0F4F82]`;

/** Starts a download of the exact held bytes. Does not apply the copy onto the book. */
export function downloadHeldCopy(heldBytes: string, documentNumber: string): { name: string; body: string } {
  const file = heldCopyFile(heldBytes, documentNumber);
  const url = URL.createObjectURL(new Blob([file.body], { type: file.type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  a.click();
  URL.revokeObjectURL(url);
  return file;
}

/**
 * Shown when the book opened from the server copy because this browser had a copy that was not
 * applied (another template, or unsaved changes). The copy was put aside, not applied or saved.
 */
export function OmHeldCopyNotice({
  kind,
  documentNumber,
  heldBytes,
  onDismiss,
  onDownloaded,
  canKeep = false,
  onKeep,
}: {
  kind: HeldCopyKind;
  documentNumber: string;
  /** Exact bytes of the set-aside copy, if this visit still has them. */
  heldBytes: string | null;
  onDismiss: () => void;
  onDownloaded?: () => void;
  /** The copy is this book's own (same template identity): offer Keep my version. */
  canKeep?: boolean;
  /** Puts the copy into the editor as unsaved edits. Never saves. */
  onKeep?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: false });
  }, []);
  const canDownload = typeof heldBytes === 'string' && heldBytes.length > 0;
  const keepOffered = canKeep && canDownload && typeof onKeep === 'function';
  const title = keepOffered ? KEEP_COPY_TITLE : HELD_COPY_TITLE;
  const body = keepOffered
    ? kind === 'failed'
      ? KEEP_COPY_FAILED_MESSAGE
      : KEEP_COPY_MESSAGE
    : kind === 'failed'
      ? HELD_COPY_FAILED_MESSAGE
      : HELD_COPY_MESSAGE;

  function handleDownload() {
    if (!canDownload || heldBytes === null) return;
    downloadHeldCopy(heldBytes, documentNumber);
    // A file is not a way back into the editor: while Keep my version is offered, the notice stays.
    if (keepOffered) return;
    try {
      clearHeldCopyNotice(localStorage, documentNumber);
    } catch {
      // The file was already offered; the mark may still be here.
    }
    onDownloaded?.();
  }

  function handleKeep() {
    if (!keepOffered) return;
    onKeep?.();
  }

  function handleDismiss() {
    if (kind === 'failed' && !canDownload) {
      try {
        clearHeldCopyNotice(localStorage, documentNumber);
      } catch {
        // no localStorage
      }
    }
    onDismiss();
  }

  return (
    <div
      ref={ref}
      role="alert"
      aria-labelledby="om-held-copy-title"
      aria-describedby="om-held-copy-body"
      tabIndex={-1}
      data-testid="om-held-copy"
      data-kind={kind}
      className="mb-3 flex flex-wrap items-start gap-x-6 gap-y-2 rounded border border-amber-400 bg-amber-50 px-4 py-3 text-sm text-amber-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
    >
      <div className="min-w-[16rem] flex-1">
        <p id="om-held-copy-title" className="font-semibold">
          {title}
        </p>
        <p id="om-held-copy-body" className="mt-0.5">
          {body}
        </p>
      </div>
      <div className="ml-auto flex items-start gap-3">
        <button type="button" className={BTN_SECONDARY} onClick={handleDismiss}>
          Dismiss
        </button>
        {canDownload ? (
          <button type="button" className={keepOffered ? BTN_SECONDARY : BTN_PRIMARY} onClick={handleDownload}>
            Download copy
          </button>
        ) : null}
        {keepOffered ? (
          <div className="flex flex-col items-center">
            <button type="button" aria-describedby="om-held-keep-help" className={BTN_PRIMARY} onClick={handleKeep}>
              Keep my version
            </button>
            <span id="om-held-keep-help" className="mt-1 text-xs text-amber-900/80">
              {KEEP_COPY_HELP}
            </span>
          </div>
        ) : null}
      </div>
    </div>
  );
}
