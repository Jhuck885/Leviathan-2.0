'use client';

import { OmPopupClose } from './OmPopupClose';
import { EXPORT_WORKING_COPY_LABEL, EXPORT_WORKING_COPY_TITLE } from '@/lib/om-official-snapshot';

type Props = {
  open: boolean;
  busy?: boolean;
  onSave: () => void;
  onDiscard: () => void;
  onCancel: () => void;
  /** Set when Save did not let the page go: the reason, then [Stay] [Leave anyway]. */
  notice?: { message: string; offerExport: boolean } | null;
  onExport?: () => void;
};

const BTN_QUIET =
  'text-xs font-semibold uppercase tracking-wide px-3.5 py-2 rounded border border-gray-300 text-gray-700 bg-white hover:bg-gray-100 disabled:opacity-50';

const BTN_PRIMARY =
  'text-xs font-semibold uppercase tracking-wide px-3.5 py-2 rounded border border-[#1565A3] bg-[#1565A3] text-white hover:bg-[#0F4F82] disabled:opacity-60';

export function LeaveSaveDialog({ open, busy, onSave, onDiscard, onCancel, notice, onExport }: Props) {
  if (!open) return null;
  // The manual is gone from the server: its own title, plain text, and Export as the primary button.
  const missing = !!(notice?.offerExport && onExport);

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="leave-save-title"
    >
      <div className="absolute inset-0 bg-black/45" onClick={busy ? undefined : onCancel} />
      <div className="relative w-full max-w-md bg-white rounded-lg shadow-xl border border-mci-border overflow-hidden">
        <OmPopupClose onClick={onCancel} label="Close" />
        <div className="px-5 pt-5 pb-3 pr-10">
          <h2 id="leave-save-title" className="text-base font-bold text-mci-charcoal">
            {missing ? 'Manual missing on server' : 'Save your progress?'}
          </h2>
          {notice ? (
            <p role="alert" className={`text-sm mt-2 leading-relaxed ${missing ? 'text-gray-700' : 'text-amber-900'}`}>
              {notice.message}
            </p>
          ) : (
            <p className="text-sm text-gray-600 mt-2 leading-relaxed">
              You have unsaved changes on this O&M draft. Save before leaving, or discard and continue.
            </p>
          )}
        </div>
        {notice ? (
          <div className="px-5 py-4 bg-gray-50 border-t border-gray-100 flex flex-wrap justify-end gap-2">
            {missing ? null : (
              <button type="button" onClick={onCancel} className={BTN_QUIET}>
                Stay
              </button>
            )}
            {missing ? (
              <button type="button" onClick={onExport} title={EXPORT_WORKING_COPY_TITLE} className={BTN_PRIMARY}>
                {EXPORT_WORKING_COPY_LABEL}
              </button>
            ) : null}
            <button type="button" onClick={onDiscard} className={BTN_QUIET}>
              Leave anyway
            </button>
          </div>
        ) : (
        <div className="px-5 py-4 bg-gray-50 border-t border-gray-100 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="text-xs font-semibold uppercase tracking-wide px-3.5 py-2 rounded border border-gray-300 text-gray-600 bg-white hover:bg-gray-100 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onDiscard}
            className="text-xs font-semibold uppercase tracking-wide px-3.5 py-2 rounded border border-gray-300 text-gray-700 bg-white hover:bg-gray-100 disabled:opacity-50"
          >
            Don&apos;t save
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onSave}
            className="text-xs font-semibold uppercase tracking-wide px-3.5 py-2 rounded bg-mci-red text-white border border-mci-red hover:bg-mci-red-dark disabled:opacity-60"
          >
            {busy ? 'Saving…' : 'Save draft'}
          </button>
        </div>
        )}
      </div>
    </div>
  );
}
