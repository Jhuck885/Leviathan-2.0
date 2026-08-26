'use client';

export function OmStripToIntro(props: { hiddenCount: number; onKeepIntro: () => void }) {
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => {
          if (
            !confirm(
              'Remove every preset section except Section 1 Introduction? You can Restore them from the amber bar.'
            )
          )
            return;
          props.onKeepIntro();
        }}
        className="text-[11px] font-semibold uppercase tracking-wide px-3 py-1.5 rounded bg-mci-red text-white hover:bg-mci-red-dark"
      >
        Keep Introduction only
      </button>
      <span className="text-[11px] text-gray-500">
        Deletes Level 1 / 2 / 3 presets from this draft (restorable). {props.hiddenCount} hidden.
      </span>
    </div>
  );
}
