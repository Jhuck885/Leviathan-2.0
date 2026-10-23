import { createContext, useContext, type CSSProperties, type ReactNode } from 'react';
import { displaySectionNum } from '@/lib/om-section-numbering';
import { PRINT_PAGE, printPageContentWidth } from '@/lib/om-print-pages';

/** Max width of the builder canvas column (portrait sections fill it). */
export const OM_CANVAS_MAX_PX = 960;

/** What a landscape page adds to the printed text width (10in - 7.5in), from the print page boxes. */
export const LANDSCAPE_CANVAS_EXTRA_PX = printPageContentWidth(PRINT_PAGE.landscape) - printPageContentWidth(PRINT_PAGE.portrait);

// The last term is the room beside the column when the navigation pane is docked (--om-nav-pad); unset it equals the one before.
const LANDSCAPE_SIDE = `min(${LANDSCAPE_CANVAS_EXTRA_PX / 2}px, max(0px, (100vw - ${OM_CANVAS_MAX_PX}px) / 2 - 24px), max(0px, (100vw - var(--om-nav-pad, 0px) - ${OM_CANVAS_MAX_PX}px) / 2 - 24px))`;

/**
 * A landscape section's card on the canvas: wider than the column by the extra print width, centered
 * on it, and only by the room the window has beside the column (none below 1008px). `framePx` widens
 * it by that much more on each side, for a frame (border and padding) added around a fixed section,
 * so the frame takes no text width.
 */
export function landscapeCanvasStyle(framePx = 0): CSSProperties {
  const margin = framePx ? `calc(-1 * ${LANDSCAPE_SIDE} - ${framePx}px)` : `calc(-1 * ${LANDSCAPE_SIDE})`;
  return { marginLeft: margin, marginRight: margin };
}

/** A portrait block (a full page) inside a widened card: back to the portrait column width, centered. */
export function portraitInLandscapeStyle(): CSSProperties {
  return { marginLeft: LANDSCAPE_SIDE, marginRight: LANDSCAPE_SIDE };
}

/** True inside a card already widened for landscape, so its subsections are not widened again. */
export const LandscapeCanvasContext = createContext(false);

/**
 * A full page prints on its own portrait page: inside a widened card it keeps the portrait width.
 * Elsewhere it renders as is.
 */
export function OmPortraitInWide({ children }: { children: ReactNode }) {
  const inWide = useContext(LandscapeCanvasContext);
  if (!inWide) return <>{children}</>;
  return (
    <div data-om-portrait-in-wide="" style={portraitInLandscapeStyle()}>
      {children}
    </div>
  );
}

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
