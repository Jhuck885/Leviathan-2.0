/**
 * Attached Format menu / flyout placement.
 * Below by default; flip up only when there is strictly more *positive* room above.
 * Never above the sticky chrome ceiling; never cover the trigger.
 * When the chosen side is short, cap max-height and scroll inside.
 */

export type Size = { width: number; height: number };
export type Viewport = { width: number; height: number };
export type TriggerBox = { top: number; bottom: number; left: number; width: number };
export type AnchorBox = { top: number; bottom: number; left: number; right: number };

export type MenuPlacement = {
  top: number;
  left: number;
  maxHeight: number;
  side: 'below' | 'above';
};

export type FlyoutPlacement = {
  top: number;
  left: number;
  maxHeight: number;
  side: 'right' | 'left';
};

const DEFAULT_GAP = 2;
const DEFAULT_MARGIN = 4;
/** Floor for a usable capped menu when the chosen side would otherwise be 0px. */
export const FORMAT_MENU_MIN_HEIGHT = 120;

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
}: {
  anchor: AnchorBox;
  menuSize: Size;
  viewport: Viewport;
  ceiling: number;
  gap?: number;
  margin?: number;
}): FlyoutPlacement {
  const floor = Math.max(ceiling, margin);
  const spaceRight = viewport.width - margin - (anchor.right + gap);
  const spaceLeft = anchor.left - gap - margin;
  const side: 'right' | 'left' = spaceLeft > spaceRight ? 'left' : 'right';

  let left =
    side === 'right' ? anchor.right + gap : anchor.left - gap - menuSize.width;
  left = Math.max(margin, Math.min(left, viewport.width - menuSize.width - margin));

  const spaceBelow = viewport.height - margin - anchor.top;
  const spaceAbove = anchor.bottom - floor;
  const growUp = spaceAbove > spaceBelow && spaceAbove > 0;
  const available = Math.max(0, growUp ? anchor.bottom - gap - floor : spaceBelow);
  const maxHeight = Math.max(0, Math.min(menuSize.height, available));

  let top: number;
  if (growUp) {
    top = anchor.bottom - gap - maxHeight;
    if (top < floor) top = floor;
  } else {
    top = anchor.top;
    if (top < floor) top = floor;
    if (top + maxHeight > viewport.height - margin) {
      top = Math.max(floor, viewport.height - margin - maxHeight);
    }
  }

  return { top, left, maxHeight, side };
}
