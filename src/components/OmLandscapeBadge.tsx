import { createContext, type CSSProperties } from 'react';
import { displaySectionNum } from '@/lib/om-section-numbering';
import { PRINT_PAGE, printPageContentWidth } from '@/lib/om-print-pages';

/** Max width of the builder canvas column (portrait sections fill it). */
export const OM_CANVAS_MAX_PX = 960;

/** What a landscape page adds to the printed text width (10in - 7.5in), from the print page boxes. */
export const LANDSCAPE_CANVAS_EXTRA_PX = printPageContentWidth(PRINT_PAGE.landscape) - printPageContentWidth(PRINT_PAGE.portrait);

/**
 * A landscape section's card on the canvas: wider than the column by the extra print width, centered
 * on it, and only by the room the window has beside the column (none below 1008px).
 */
export function landscapeCanvasStyle(): CSSProperties {
  const side = `min(${LANDSCAPE_CANVAS_EXTRA_PX / 2}px, max(0px, (100vw - ${OM_CANVAS_MAX_PX}px) / 2 - 24px))`;
  return { marginLeft: `calc(-1 * ${side})`, marginRight: `calc(-1 * ${side})` };
}

/** True inside a card already widened for landscape, so its subsections are not widened again. */
export const LandscapeCanvasContext = createContext(false);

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
