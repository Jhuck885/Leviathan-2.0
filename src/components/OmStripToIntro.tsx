'use client';

import { useEffect, type ReactNode } from 'react';
import { OmRemovedDrawer } from './OmRemovedDrawer';
import { setHiddenSectionIds } from '@/lib/om-visible-majors';
import { useBuilderReadOnly } from './om-builder-readonly-context';

export function OmStripToIntro(props: {
  hiddenCount: number;
  onKeepIntro: () => void;
  onRemoveAll: () => void;
  hiddenItems?: { id: string; label: string }[];
  onRestore?: (id: string) => void;
  hiddenIds?: string[];
  /** Shown in place of the removed-sections note (Restore removed). */
  restoreSlot?: ReactNode;
  /** After Restore all: 'Restored N sections · Undo' in the status line until the next change. */
  restoredAll?: { count: number; onUndo: () => void };
}) {
  const builderReadOnly = useBuilderReadOnly();

  useEffect(() => {
    if (builderReadOnly) return;
    document.querySelectorAll('.border-amber-300.bg-amber-50').forEach((el) => {
      (el as HTMLElement).style.display = 'none';
    });
    if (props.hiddenIds?.length) setHiddenSectionIds(props.hiddenIds);
    else if (props.hiddenCount > 20) {
      const guessed = ['s1'];
      const ids: string[] = [];
      for (let m = 2; m <= 16; m++) ids.push('s' + m);
      setHiddenSectionIds(ids.filter((id) => !guessed.includes(id)));
    }
  });

  if (builderReadOnly) return null;

  return (
    <div className="mb-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            if (
              !confirm(
                'Delete every preset section except Section 1 Introduction?\n\nThey will be removed from this page.'
              )
            )
              return;
            const ids: string[] = [];
            for (let m = 2; m <= 16; m++) ids.push('s' + m);
            setHiddenSectionIds(ids);
            props.onKeepIntro();
          }}
          className="text-[11px] font-semibold uppercase tracking-wide px-3 py-1.5 rounded bg-mci-red text-white hover:bg-mci-red-dark"
        >
          Keep Introduction only
        </button>
        <button
          type="button"
          onClick={() => {
            if (
              !confirm(
                'Remove every section from this document?\n\nCover, revision history, and standalone pages stay. Add pages and text boxes for the body. Other documents are not changed.'
              )
            )
              return;
            props.onRemoveAll();
          }}
          className="text-[11px] font-semibold uppercase tracking-wide px-3 py-1.5 rounded border border-mci-red text-mci-red bg-white hover:bg-red-50"
        >
          Remove all sections
        </button>
        {props.restoredAll ? (
          <span className="text-[11px] text-gray-500" role="status">
            Restored {props.restoredAll.count} {props.restoredAll.count === 1 ? 'section' : 'sections'} ·{' '}
            <button
              type="button"
              onClick={props.restoredAll.onUndo}
              className="font-semibold text-[#1565A3] hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1565A3]/40 rounded"
            >
              Undo
            </button>
          </span>
        ) : props.hiddenCount > 0 ? (
          <span className="text-[11px] text-gray-500">{props.hiddenCount} removed.</span>
        ) : (
          <span className="text-[11px] text-gray-500">Confirm before delete. Unused sections leave the page.</span>
        )}
      </div>
      {props.restoreSlot ? (
        props.restoreSlot
      ) : props.hiddenItems && props.onRestore ? (
        <OmRemovedDrawer items={props.hiddenItems} onRestore={props.onRestore} />
      ) : props.hiddenCount > 0 ? (
        <p className="text-[11px] text-gray-400 mt-1">Removed sections stay off the page. They are not listed here.</p>
      ) : null}
    </div>
  );
}
