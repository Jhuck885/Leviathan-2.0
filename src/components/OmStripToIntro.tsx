'use client';

import { useEffect } from 'react';
import { OmRemovedDrawer } from './OmRemovedDrawer';

export function OmStripToIntro(props: {
  hiddenCount: number;
  onKeepIntro: () => void;
  hiddenItems?: { id: string; label: string }[];
  onRestore?: (id: string) => void;
}) {
  useEffect(() => {
    document.querySelectorAll('.border-amber-300.bg-amber-50').forEach((el) => {
      (el as HTMLElement).style.display = 'none';
    });
  });

  return (
    <div className="mb-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            if (
              !confirm(
                'Delete every preset section except Section 1 Introduction?\n\nThey will be removed from this page. Use Restore removed only if you need one back.'
              )
            )
              return;
            props.onKeepIntro();
          }}
          className="text-[11px] font-semibold uppercase tracking-wide px-3 py-1.5 rounded bg-mci-red text-white hover:bg-mci-red-dark"
        >
          Keep Introduction only
        </button>
        {props.hiddenCount > 0 ? (
          <span className="text-[11px] text-gray-500">{props.hiddenCount} removed.</span>
        ) : (
          <span className="text-[11px] text-gray-500">Confirm before delete. Unused sections leave the page.</span>
        )}
      </div>
      {props.hiddenItems && props.onRestore ? (
        <OmRemovedDrawer items={props.hiddenItems} onRestore={props.onRestore} />
      ) : (
        props.hiddenCount > 0 ? (
          <p className="text-[11px] text-gray-400 mt-1">Removed sections stay off the page. They are not listed here.</p>
        ) : null
      )}
    </div>
  );
}
