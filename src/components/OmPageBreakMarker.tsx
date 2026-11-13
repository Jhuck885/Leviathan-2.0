'use client';

/**
 * Editor-only mark above a section, figure or table with its page break on: a dashed rule and
 * "Page break". Never printed (print HTML is built from the book, not from the editor).
 * With onClear, an × turns the break off.
 */
export function OmPageBreakMarker({ onClear }: { onClear?: () => void }) {
  return (
    <div data-om-page-break-marker="" role="note" aria-label="Page break: starts on a new page" className="flex items-center gap-1.5 my-1 print:hidden">
      <span aria-hidden className="flex-1 min-w-0 border-t border-dashed border-[#1565A3]" />
      <span className="text-[10px] font-semibold uppercase tracking-wider leading-none text-[#1565A3] shrink-0">Page break</span>
      {onClear ? (
        <button
          type="button"
          aria-label="Remove page break"
          title="Remove page break"
          onClick={onClear}
          className="inline-flex items-center justify-center w-4 h-4 shrink-0 rounded text-[#1565A3] hover:bg-blue-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1565A3]"
        >
          <span aria-hidden className="text-[12px] leading-none">×</span>
        </button>
      ) : null}
      <span aria-hidden className="flex-1 min-w-0 border-t border-dashed border-[#1565A3]" />
    </div>
  );
}
