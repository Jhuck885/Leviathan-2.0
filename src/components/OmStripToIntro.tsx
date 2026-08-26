'use client';

export function OmStripToIntro(props: { hiddenCount: number; onKeepIntro: () => void }) {
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => {
          if (
            !confirm(
              'Delete every preset section except Section 1 Introduction?\n\nThey will not stay listed on this page. You can still restore one-by-one from Restore removed if you need one back.'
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
        <span className="text-[11px] text-gray-500">{props.hiddenCount} section(s) removed from this draft.</span>
      ) : (
        <span className="text-[11px] text-gray-500">Deletes unused Level 1 / 2 / 3 presets from this draft.</span>
      )}
    </div>
  );
}
