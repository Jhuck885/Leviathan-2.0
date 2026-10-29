'use client';

/** Editor-only dashed rule + "Page break" label above an item with startOnNewPage. Not printed. */
export function OmPageBreakMarker({ onClear }: { onClear: () => void }) {
  return (
    <div
      data-om-page-break-marker=""
      className="flex items-center gap-1 mb-1 print:hidden"
      style={{ maxHeight: 18 }}
      aria-label="Page break"
    >
      <span className="text-[11px] leading-none text-[#5B6573] shrink-0">Page break</span>
      <button
        type="button"
        aria-label="Clear page break"
        title="Clear page break"
        onClick={onClear}
        className="inline-flex items-center justify-center w-4 h-4 shrink-0 rounded text-[#5B6573] hover:text-[#1C1C1C] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1565A3] focus-visible:ring-offset-2"
      >
        <span aria-hidden className="text-[12px] leading-none">
          ×
        </span>
      </button>
      <div
        aria-hidden
        className="flex-1 min-w-0"
        style={{ borderTop: '1px dashed #B1B3B3', height: 0, marginTop: 1 }}
      />
    </div>
  );
}
