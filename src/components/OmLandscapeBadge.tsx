import { displaySectionNum } from '@/lib/om-section-numbering';

/** Orientation cue on a section that prints on landscape pages (its own setting or its parent's). */
export function OmLandscapeBadge({ from, dark = false }: { from?: string | null; dark?: boolean }) {
  return (
    <span
      data-om-orient-badge="landscape"
      title={from ? `Prints on landscape pages (11 x 8.5) with Section ${displaySectionNum(from)}.` : 'Prints on landscape pages (11 x 8.5).'}
      className={`inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-wide px-1.5 py-px rounded shrink-0 ${
        dark ? 'bg-white/15 text-white' : 'bg-[#1565A3]/10 text-[#1565A3]'
      }`}
    >
      <span aria-hidden className={`inline-block w-[11px] h-[8px] border-[1.5px] rounded-[1px] ${dark ? 'border-white' : 'border-[#1565A3]'}`} />
      Landscape
    </span>
  );
}

/** Tooltip of the Landscape toggle: own setting, inherited from a parent, or off. */
export function landscapeToggleTitle(on: boolean, from: string | null | undefined): string {
  if (on) return 'Prints on landscape pages (11 x 8.5). Click for portrait.';
  if (from) return `On from Section ${displaySectionNum(from)}: prints on landscape pages with it. Change it on Section ${displaySectionNum(from)}.`;
  return 'Print this section and its subsections on landscape pages (11 x 8.5).';
}
