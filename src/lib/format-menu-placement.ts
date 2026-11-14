/**
 * Attached Format menu / flyout placement.
 * Below by default; flip up only when there is strictly more *positive* room above.
 * Never above the sticky chrome ceiling; never cover the trigger.
 * When the chosen side is short, cap max-height and scroll inside.
 * Flyouts open to the right and flip left only when they do not fit within
 * FORMAT_FLYOUT_EDGE of the viewport. Vertically they use the full space
 * between the sticky chrome floor and the viewport bottom (minus margin):
 * if the content fits, top is clamped so the full height is visible;
 * only then is maxHeight capped and the flyout scrolled.
 */

export type Size = { width: number; height: number };
export type Viewport = { width: number; height: number };
export type TriggerBox = { top: number; bottom: number; left: number; width: number };
export type AnchorBox = { top: number; bottom: number; left: number; right: number };
export type Point = { x: number; y: number };
export type Box = { top: number; bottom: number; left: number; right: number };

export type MenuPlacement = {
  top: number;
  left: number;
  maxHeight: number;
  side: 'below' | 'above';
};

export type FlyoutPlacement = {
  top: number;
  left: number;
  /** Set only when the flyout is taller than the open band and must scroll. */
  maxHeight: number | null;
  side: 'right' | 'left';
};

const DEFAULT_GAP = 2;
const DEFAULT_MARGIN = 4;
/** Floor for a usable capped menu when the chosen side would otherwise be 0px. */
export const FORMAT_MENU_MIN_HEIGHT = 120;
/** Viewport edge used when deciding whether a flyout fits on the right, and when clamping it. */
export const FORMAT_FLYOUT_EDGE = 8;
/** Hover-intent: open a flyout after this delay. */
export const FORMAT_FLYOUT_OPEN_MS = 150;
/** Hover-intent: close a flyout after this delay, unless the pointer is in the safe triangle. */
export const FORMAT_FLYOUT_CLOSE_MS = 300;

/** Bottom edge of the sticky app header + File strip (viewport coords). */
export function stickyChromeCeiling(
  doc: Pick<Document, 'querySelector'> = document
): number {
  let bottom = 0;
  for (const sel of ['header.sticky', 'header', '.om-doc-strip']) {
    const el = doc.querySelector(sel);
    if (!el || typeof (el as Element).getBoundingClientRect !== 'function') continue;
    bottom = Math.max(bottom, (el as Element).getBoundingClientRect().bottom);
  }
  return bottom;
}

export function placeFormatMenu({
  trigger,
  menuSize,
  viewport,
  ceiling,
  gap = DEFAULT_GAP,
  margin = DEFAULT_MARGIN,
  minHeight = FORMAT_MENU_MIN_HEIGHT,
}: {
  trigger: TriggerBox;
  menuSize: Size;
  viewport: Viewport;
  ceiling: number;
  gap?: number;
  margin?: number;
  minHeight?: number;
}): MenuPlacement {
  const floor = Math.max(ceiling, margin);
  const spaceBelow = viewport.height - margin - (trigger.bottom + gap);
  const spaceAbove = trigger.top - gap - floor;
  // Below by default. Flip up only when above has strictly more *positive* room
  // (zero-room / negative-below must not flip to a 0-height above menu).
  const side: 'below' | 'above' =
    spaceAbove > spaceBelow && spaceAbove > 0 ? 'above' : 'below';
  const raw = side === 'below' ? spaceBelow : spaceAbove;
  let available = Math.max(0, raw);
  // Below can grow past the viewport bottom without covering the trigger; use a
  // sensible minimum so a zero-room (or tiny) below placement stays usable.
  if (side === 'below' && available < minHeight && menuSize.height > 0) {
    available = Math.min(menuSize.height, Math.max(available, minHeight));
  }
  const maxHeight = Math.max(0, Math.min(menuSize.height, available));

  let top: number;
  if (side === 'below') {
    top = trigger.bottom + gap;
  } else {
    top = trigger.top - gap - maxHeight;
    if (top < floor) top = floor;
  }

  const left = Math.max(
    margin,
    Math.min(trigger.left, viewport.width - menuSize.width - margin)
  );

  return { top, left, maxHeight, side };
}

export function placeFormatFlyout({
  anchor,
  menuSize,
  viewport,
  ceiling,
  gap = DEFAULT_GAP,
  margin = DEFAULT_MARGIN,
  edge = FORMAT_FLYOUT_EDGE,
}: {
  anchor: AnchorBox;
  menuSize: Size;
  viewport: Viewport;
  ceiling: number;
  gap?: number;
  margin?: number;
  edge?: number;
}): FlyoutPlacement {
  const floor = Math.max(ceiling, margin);
  // Prefer the right. Flip left only when the flyout would not fit within
  // `edge` pixels of the viewport's right side.
  const fitsRight = anchor.right + gap + menuSize.width <= viewport.width - edge;
  const side: 'right' | 'left' = fitsRight ? 'right' : 'left';

  let left = side === 'right' ? anchor.right + gap : anchor.left - gap - menuSize.width;
  left = Math.max(edge, Math.min(left, viewport.width - menuSize.width - edge));

  const room = viewport.height - margin - floor;
  let top: number;
  let maxHeight: number | null;
  if (menuSize.height <= room) {
    // Full content fits: no maxHeight (caller must not set max-height or
    // overflow — capping to scrollHeight would clip the 2px border and show
    // a hairline scrollbar). Slide so the box stays in the open band.
    maxHeight = null;
    const maxTop = viewport.height - margin - menuSize.height;
    top = Math.min(Math.max(anchor.top, floor), maxTop);
  } else {
    // Taller than the open band: pin to the floor, cap, and scroll inside.
    maxHeight = Math.max(0, room);
    top = floor;
  }

  return { top, left, maxHeight, side };
}

/** Inclusive barycentric point-in-triangle test. */
export function pointInTriangle(p: Point, a: Point, b: Point, c: Point): boolean {
  const v0x = c.x - a.x;
  const v0y = c.y - a.y;
  const v1x = b.x - a.x;
  const v1y = b.y - a.y;
  const v2x = p.x - a.x;
  const v2y = p.y - a.y;
  const den = v0x * v1y - v1x * v0y;
  if (den === 0) return false;
  const u = (v2x * v1y - v1x * v2y) / den;
  const v = (v0x * v2y - v2x * v0y) / den;
  return u >= 0 && v >= 0 && u + v <= 1;
}


/** True when the flyout is at (or within 1px of) the end of its scroll range. */
export function formatFlyoutScrolledToEnd(el: {
  scrollTop: number;
  clientHeight: number;
  scrollHeight: number;
}): boolean {
  return el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
}

/**
 * True when `pointer` is inside the triangle from `origin` (where the pointer
 * left the parent row) to the flyout's near edge, so a diagonal move toward
 * the flyout must not close it.
 */
export function pointerInFlyoutSafeTriangle(
  pointer: Point,
  origin: Point,
  flyout: Box,
  side: 'right' | 'left'
): boolean {
  const x = side === 'right' ? flyout.left : flyout.right;
  return pointInTriangle(pointer, origin, { x, y: flyout.top }, { x, y: flyout.bottom });
}
