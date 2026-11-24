'use client';

import type { SaveChipView } from '@/lib/om-save-state';

/**
 * The save-state chip (Designer D-P0-1): one fixed-width spot in the document strip, right of the
 * document number, so it never shifts the layout. Neutral tokens; danger red only when the server
 * does not have the changes. A polite live region, so a change of state is announced. Editor only.
 */
export function OmSaveStateChip({ view, onRetry }: { view: SaveChipView; onRetry?: () => void }) {
  const ink = view.danger ? 'text-[#C41230]' : view.state === 'saved' || view.state === 'new' || view.state === 'read-only' ? 'text-[#5A6270]' : 'text-[#1C1C1C]';
  return (
    <span
      data-testid="om-save-chip"
      data-state={view.state}
      title={view.title}
      className={`hidden md:inline-flex w-[15.5rem] shrink-0 items-center gap-1.5 overflow-hidden whitespace-nowrap text-[12px] leading-4 ${ink}`}
    >
      <span aria-hidden="true" className="inline-flex w-3 shrink-0 justify-center">
        {view.state === 'saved' ? '\u2713' : view.state === 'unsaved' || view.state === 'not-saved' ? '\u25CF' : view.state === 'read-only' ? '\u{1F512}\uFE0E' : ''}
      </span>
      <span role="status" className="truncate">
        {view.label}
      </span>
      {view.retry && onRetry ? (
        <button
          type="button"
          data-testid="om-save-chip-retry"
          onClick={onRetry}
          className="shrink-0 underline font-semibold text-[#C41230] hover:text-[#9E0E26] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1565A3] rounded-sm"
        >
          Retry
        </button>
      ) : null}
    </span>
  );
}
