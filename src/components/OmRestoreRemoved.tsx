'use client';

import { useId, useState } from 'react';
import type { RemovedItem } from '@/lib/om-restore-removed';

/**
 * Restore removed (n): the sections taken off the page (section Delete, Keep Introduction only,
 * Remove all sections) with their master numbers, each with Restore, plus Restore all. Editor-only:
 * print never shows it. Self-contained so it can move to the ribbon's Section tab as is.
 */
/** "with 2 added sections and 1 page": what comes back with a deleted major besides its own subsections. */
function withHidden(item: RemovedItem): string {
  const parts = [
    item.added ? `${item.added} added section${item.added === 1 ? '' : 's'}` : '',
    item.pages ? `${item.pages} page${item.pages === 1 ? '' : 's'}` : '',
  ].filter(Boolean);
  return parts.length ? `with ${parts.join(' and ')}` : '';
}

export function OmRestoreRemoved(props: { items: RemovedItem[]; onRestore: (ids: string[], all?: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const { items, onRestore } = props;
  if (!items.length) return null;
  // Body-less parent heading rows are listed for context and restore their subsections; the count is sections.
  const sectionIds = items.filter((item) => !item.heading).map((item) => item.id);
  return (
    <div className="mt-2" data-testid="om-restore-removed">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded border border-[#1565A3] text-[#1565A3] ${
          open ? 'bg-[#EEF4FA]' : 'bg-white hover:bg-[#EEF4FA]'
        } focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1565A3]/40`}
      >
        Restore removed ({sectionIds.length})
        <span aria-hidden="true" className="text-[9px]">{open ? '▲' : '▼'}</span>
      </button>
      {open ? (
        <div id={listId} role="region" aria-label="Removed sections" className="mt-1.5 rounded border border-gray-200 bg-white">
          <div className="flex items-start justify-between gap-3 px-2.5 py-1.5 border-b border-gray-100">
            <p className="text-[11px] leading-snug text-[#4A4A4A]">
              Restore puts a section back in its place with its text and images. Its subsections come back with it.
              Numbers and the contents update.
            </p>
            <button
              type="button"
              onClick={() => onRestore(sectionIds, true)}
              className="shrink-0 text-[11px] font-semibold px-2 py-0.5 rounded bg-[#1565A3] text-white hover:bg-[#0F4F82] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1565A3]/40"
            >
              Restore all
            </button>
          </div>
          <ul className="max-h-56 overflow-y-auto py-1" aria-label={`${sectionIds.length} removed`}>
            {items.map((item, i) => (
              <li
                key={item.id}
                data-om-removed={item.id}
                className="flex items-center justify-between gap-2 pr-2.5 py-0.5 hover:bg-[#EEF4FA]"
                style={{ paddingLeft: 10 + Math.max(0, Math.min(item.depth, 4) - 1) * 12, marginTop: item.depth === 1 && i > 0 ? 8 : undefined }}
              >
                <span className={`min-w-0 truncate text-[11px] text-[#2B2B2B]${item.depth === 1 ? ' font-semibold' : ''}`}>
                  {item.label ? (
                    item.label
                  ) : (
                    <>
                      <span className="tabular-nums mr-1.5 text-[#4A4A4A]">{item.num}</span>
                      {item.title}
                    </>
                  )}
                  {withHidden(item) ? <span className="ml-1 text-[#4A4A4A]">({withHidden(item)})</span> : null}
                </span>
                <button
                  type="button"
                  aria-label={`Restore ${item.label || `${item.num} ${item.title}`}`}
                  onClick={() => onRestore([item.id])}
                  className="shrink-0 text-[11px] font-semibold text-[#1565A3] px-1.5 rounded hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1565A3]/40"
                >
                  Restore
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
