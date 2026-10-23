'use client';

import { useEffect, useRef } from 'react';

/**
 * Confirm before a register row is deleted (spec rev2, "× confirm dialog").
 * Copy lives here only, so a wording change is a one-line edit.
 */
export const DELETE_DIALOG_COPY = {
  title: 'Delete register entry?',
  body: "This can't be undone.",
  cancel: 'Cancel',
  confirm: 'Delete',
} as const;

type Props = {
  documentNumber: string;
  onCancel: () => void;
  onConfirm: () => void;
};

export function RegisterDeleteDialog({ documentNumber, onCancel, onConfirm }: Props) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    cancelRef.current?.focus();
  }, []);

  function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onCancel();
      return;
    }
    if (e.key === 'Tab') {
      // Two buttons: Tab and Shift+Tab both move to the other one.
      e.preventDefault();
      const next = document.activeElement === cancelRef.current ? confirmRef.current : cancelRef.current;
      next?.focus();
    }
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#1C1C1C]/40 px-4"
      data-testid="register-delete-scrim"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="register-delete-title"
        aria-describedby="register-delete-body"
        onKeyDown={onKeyDown}
        className="w-full max-w-[440px] rounded-lg bg-white p-6 shadow-lg"
      >
        <h2 id="register-delete-title" className="text-[16px] font-semibold text-[#1C1C1C]">
          {DELETE_DIALOG_COPY.title}
        </h2>
        <div id="register-delete-body" className="mt-3 space-y-2">
          <p className="font-mono text-[14px] text-[#1C1C1C] break-words" data-testid="register-delete-number">
            {documentNumber}
          </p>
          <p className="text-[14px] text-[#4A4A4A]">{DELETE_DIALOG_COPY.body}</p>
        </div>
        <div className="mt-6 flex gap-2 sm:justify-end">
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            className="h-11 flex-1 sm:flex-none rounded border border-[#C9C9C9] bg-white px-4 text-sm font-semibold text-[#1C1C1C] hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-[#1565A3] focus:ring-offset-2"
          >
            {DELETE_DIALOG_COPY.cancel}
          </button>
          <button
            ref={confirmRef}
            type="button"
            onClick={onConfirm}
            className="h-11 flex-1 sm:flex-none rounded bg-[#C41230] px-4 text-sm font-semibold text-white hover:bg-[#9E0E26] focus:outline-none focus:ring-2 focus:ring-[#1565A3] focus:ring-offset-2"
          >
            {DELETE_DIALOG_COPY.confirm}
          </button>
        </div>
      </div>
    </div>
  );
}
