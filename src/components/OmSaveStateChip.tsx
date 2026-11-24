'use client';

import { useEffect, useRef, useState } from 'react';
import type { SaveChipState, SaveChipView } from '@/lib/om-save-state';

/** One glyph per meaning (N1): pending ● and failed ✕ never share a shape. */
export const CHIP_GLYPH: Record<SaveChipState, string> = {
  saved: '\u2713',
  'saved-text-only': '\u2713!',
  unsaved: '\u25CF',
  saving: '',
  syncing: '',
  'not-saved': '\u2715',
  'read-only': '\u{1F512}\uFE0E',
  new: '',
};

const FOCUS = 'focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#1565A3] focus-visible:outline-offset-2 rounded-sm';

/**
 * The save-state chip (Designer D-P0-1): one fixed-width spot in the document strip, right of the
 * document number, so it never shifts the layout. Neutral tokens; danger red only when the server
 * does not have the changes. Retry shows when a second try can work; when it cannot, Export takes
 * its place. Screen readers hear only the changes that matter (view.announce), not every AutoSave.
 * Editor only.
 */
export function OmSaveStateChip({ view, onRetry, onExport }: { view: SaveChipView; onRetry?: () => void; onExport?: () => void }) {
  const ink = view.danger
    ? 'text-[#C41230]'
    : view.state === 'saved' || view.state === 'saved-text-only' || view.state === 'new' || view.state === 'read-only'
      ? 'text-[#4A4A4A]'
      : 'text-[#1C1C1C]';
  // The live region gets text only when this view is worth announcing; it keeps the last such words.
  const [spoken, setSpoken] = useState('');
  const lastKey = useRef('');
  useEffect(() => {
    const key = view.state + '|' + view.label;
    if (key === lastKey.current) return;
    lastKey.current = key;
    if (view.announce) setSpoken(view.label);
  }, [view.state, view.label, view.announce]);
  return (
    <span
      data-testid="om-save-chip"
      data-state={view.state}
      title={view.title}
      className={`hidden md:inline-flex w-[15.5rem] shrink-0 items-center gap-1.5 overflow-hidden whitespace-nowrap text-[12px] leading-4 ${ink}`}
    >
      <span aria-hidden="true" className="inline-flex min-w-3 shrink-0 justify-center" data-testid="om-save-chip-glyph">
        {CHIP_GLYPH[view.state]}
      </span>
      <span className="truncate" data-testid="om-save-chip-label">
        {view.label}
      </span>
      <span role="status" className="sr-only" data-testid="om-save-chip-live">
        {spoken}
      </span>
      {view.retry && onRetry ? (
        <button
          type="button"
          data-testid="om-save-chip-retry"
          onClick={onRetry}
          className={`shrink-0 underline font-semibold text-[#C41230] hover:text-[#9E0E26] ${FOCUS}`}
        >
          Retry
        </button>
      ) : view.exportCopy && onExport ? (
        <button
          type="button"
          data-testid="om-save-chip-export"
          onClick={onExport}
          className={`shrink-0 underline font-semibold text-[#C41230] hover:text-[#9E0E26] ${FOCUS}`}
        >
          Export
        </button>
      ) : null}
    </span>
  );
}
