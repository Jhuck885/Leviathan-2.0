/**
 * Attached Format menu / flyout placement.
 * Below by default; flip only when the other side has more room.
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
}: {
  trigger: TriggerBox;
  menuSize: Size;
  viewport: Viewport;
  ceiling: number;
  gap?: number;
  margin?: number;
}): MenuPlacement {
  const floor = Math.max(ceiling, margin);
  const spaceBelow = viewport.height - margin - (trigger.bottom + gap);
  const spaceAbove = trigger.top - gap - floor;
  // Below by default; flip up only when there is strictly more room above.
  const side: 'below' | 'above' = spaceAbove > spaceBelow ? 'above' : 'below';
  const available = Math.max(0, side === 'below' ? spaceBelow : spaceAbove);
  const maxHeight = Math.max(0, Math.min(menuSize.height, available));

  let top: number;
  if (side === 'below') {
    top = trigger.bottom + gap;
  } else {
    // Bottom edge of the menu sits just above the trigger — never covers it.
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

  // Vertical: prefer aligned with the anchor row; flip/shift using the same
  // "more room" rule relative to the sticky ceiling and viewport floor.
  const spaceBelow = viewport.height - margin - anchor.top;
  const spaceAbove = anchor.bottom - floor; // room if we grow upward from anchor bottom
  // Prefer growing downward from anchor.top; flip the block up when more room above.
  const growUp = spaceAbove > spaceBelow;
  const available = Math.max(0, growUp ? anchor.bottom - gap - floor : spaceBelow);
  const maxHeight = Math.max(0, Math.min(menuSize.height, available));

  let top: number;
  if (growUp) {
    top = anchor.bottom - gap - maxHeight;
    if (top < floor) top = floor;
  } else {
    top = anchor.top;
    if (top < floor) top = floor;
    // Keep the block from spilling past the viewport bottom when uncapped height was used.
    if (top + maxHeight > viewport.height - margin) {
      top = Math.max(floor, viewport.height - margin - maxHeight);
    }
  }

  return { top, left, maxHeight, side };
}
