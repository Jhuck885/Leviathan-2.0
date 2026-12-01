'use client';

import { useEffect, useRef } from 'react';
import { clearHeldCopyNotice, heldCopyFile, type HeldCopyKind } from '@/lib/om-local-book-cache';

export const HELD_COPY_TITLE = 'Browser copy set aside';
export const HELD_COPY_MESSAGE =
  'This browser had a copy of this book made with a different template. The saved book opened instead. ' +
  "Your browser copy wasn't saved over it, and it's still kept in this browser.";
export const HELD_COPY_FAILED_MESSAGE =
  'This browser had a copy of this book made with a different template. The saved book opened instead. ' +
  "Your browser copy wasn't saved over it. This browser could not keep a copy of it.";

const BTN =
  'rounded border border-[#1565A3] px-3 py-1.5 text-sm font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1565A3]';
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
 * Shown when the book opened from the server copy because this browser's copy had another template
 * identity (om-book-identity): the copy was put aside, not applied or saved.
 */
export function OmHeldCopyNotice({
  kind,
  documentNumber,
  heldBytes,
  onDismiss,
  onDownloaded,
}: {
  kind: HeldCopyKind;
  documentNumber: string;
  /** Exact bytes of the set-aside copy, if this visit still has them. */
  heldBytes: string | null;
  onDismiss: () => void;
  onDownloaded?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: false });
  }, []);
  const canDownload = typeof heldBytes === 'string' && heldBytes.length > 0;
  const body = kind === 'failed' ? HELD_COPY_FAILED_MESSAGE : HELD_COPY_MESSAGE;

  function handleDownload() {
    if (!canDownload || heldBytes === null) return;
    downloadHeldCopy(heldBytes, documentNumber);
    try {
      clearHeldCopyNotice(localStorage, documentNumber);
    } catch {
      // The file was already offered; the mark may still be here.
    }
    onDownloaded?.();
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
          {HELD_COPY_TITLE}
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
          <button type="button" className={BTN_PRIMARY} onClick={handleDownload}>
            Download copy
          </button>
        ) : null}
      </div>
    </div>
  );
}
