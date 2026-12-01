'use client';

export const HELD_COPY_TITLE = 'Browser copy set aside';
export const HELD_COPY_MESSAGE =
  'This browser had a copy of this book made with a different template. The saved book opened instead, ' +
  'and the browser copy was kept aside without saving it.';

/**
 * Shown when the book opened from the server copy because this browser's copy had another template
 * identity (om-book-identity): the copy was put aside, not applied or saved.
 */
export function OmHeldCopyNotice({ onDismiss }: { onDismiss: () => void }) {
  return (
    <div
      role="status"
      aria-labelledby="om-held-copy-title"
      aria-describedby="om-held-copy-body"
      data-testid="om-held-copy"
      className="mb-3 flex flex-wrap items-start gap-x-6 gap-y-2 rounded border border-amber-400 bg-amber-50 px-4 py-3 text-sm text-amber-900"
    >
      <div className="min-w-[16rem] flex-1">
        <p id="om-held-copy-title" className="font-semibold">
          {HELD_COPY_TITLE}
        </p>
        <p id="om-held-copy-body" className="mt-0.5">
          {HELD_COPY_MESSAGE}
        </p>
      </div>
      <button
        type="button"
        className="ml-auto rounded border border-[#1565A3] bg-white px-3 py-1.5 text-sm font-semibold text-[#1565A3] hover:bg-blue-50"
        onClick={onDismiss}
      >
        Dismiss
      </button>
    </div>
  );
}
