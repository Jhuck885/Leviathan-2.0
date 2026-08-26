'use client';

import { OmRemovedDrawer } from './OmRemovedDrawer';

export function OmStripToIntro(props: {
  hiddenCount: number;
  onKeepIntro: () => void;
  hiddenItems?: { id: string; label: string }[];
  onRestore?: (id: string) => void;
}) {
  return (
    <div className="mb-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            if (
              !confirm(
                'Delete every preset section except Section 1 Introduction?\n\nThey will not stay listed on this page.'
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
          <span className="text-[11px] text-gray-500">Delete unused presets from this draft.</span>
        )}
      </div>
      {props.hiddenItems && props.onRestore ? (
        <OmRemovedDrawer items={props.hiddenItems} onRestore={props.onRestore} />
      ) : null}
    </div>
  );
}
