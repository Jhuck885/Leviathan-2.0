import { describe, expect, it } from 'vitest';
import {
  FORMAT_FLYOUT_EDGE,
  formatFlyoutScrolledToEnd,
  placeFormatFlyout,
  placeFormatMenu,
  pointInTriangle,
  pointerInFlyoutSafeTriangle,
  stickyChromeCeiling,
} from '@/lib/format-menu-placement';

const MENU = { width: 268, height: 455 };
const VP = { width: 1280, height: 900 };
const CEILING = 96; // sticky AppNav + File strip

describe('placeFormatMenu', () => {
  it('opens below by default when there is room', () => {
    // Trigger near the top of the content area — plenty of room below.
    const trigger = { top: 120, bottom: 148, left: 320, width: 72 };
    const p = placeFormatMenu({
      trigger,
      menuSize: MENU,
      viewport: VP,
      ceiling: CEILING,
    });
    expect(p.side).toBe('below');
    expect(p.top).toBe(150); // bottom + gap(2)
    expect(p.top).toBeGreaterThanOrEqual(trigger.bottom); // never covers trigger
    expect(p.top).toBeGreaterThanOrEqual(CEILING);
    expect(p.maxHeight).toBe(MENU.height); // uncapped — fits
  });

  it('flips up only when there is more room above', () => {
    // Trigger near the bottom: space above >> space below.
    const trigger = { top: 820, bottom: 848, left: 320, width: 72 };
    const p = placeFormatMenu({
      trigger,
      menuSize: MENU,
      viewport: VP,
      ceiling: CEILING,
    });
    expect(p.side).toBe('above');
    // Bottom of menu sits just above the trigger.
    expect(p.top + p.maxHeight).toBe(trigger.top - 2);
    expect(p.top).toBeGreaterThanOrEqual(CEILING);
    // Never covers the trigger.
    expect(p.top + p.maxHeight).toBeLessThanOrEqual(trigger.top);
  });

  it('caps max-height and stays below when mid-viewport (neither side fits)', () => {
    // Mid viewport: ~455px menu fits neither above nor below; below has ≥ above → stay below + cap.
    const trigger = { top: 420, bottom: 448, left: 320, width: 72 };
    const spaceBelow = VP.height - 4 - (trigger.bottom + 2); // 446
    const spaceAbove = trigger.top - 2 - Math.max(CEILING, 4); // 322
    expect(spaceBelow).toBeGreaterThan(spaceAbove);
    expect(spaceBelow).toBeLessThan(MENU.height);

    const p = placeFormatMenu({
      trigger,
      menuSize: MENU,
      viewport: VP,
      ceiling: CEILING,
    });
    expect(p.side).toBe('below');
    expect(p.top).toBe(trigger.bottom + 2);
    expect(p.maxHeight).toBe(spaceBelow);
    expect(p.maxHeight).toBeLessThan(MENU.height);
    // Never above sticky chrome; never covers trigger.
    expect(p.top).toBeGreaterThanOrEqual(CEILING);
    expect(p.top).toBeGreaterThanOrEqual(trigger.bottom);
  });

  it('never places the menu above the sticky header ceiling when flipping up', () => {
    // Force above by putting trigger very low with a high ceiling relative to above room:
    const low = { top: 860, bottom: 888, left: 40, width: 72 };
    const highCeiling = 500;
    const p = placeFormatMenu({
      trigger: low,
      menuSize: MENU,
      viewport: VP,
      ceiling: highCeiling,
    });
    expect(p.side).toBe('above');
    expect(p.top).toBeGreaterThanOrEqual(highCeiling);
    expect(p.top + p.maxHeight).toBeLessThanOrEqual(low.top);
  });


  it('keeps below with a sensible min height when below is negative and above is 0', () => {
    // spaceBelow < 0, spaceAbove === 0 → old logic flipped up with maxHeight 0.
    // floor = max(96,4)=96; trigger.top - gap - floor = 0 → top = 98, gap = 2
    const trigger = { top: 98, bottom: 910, left: 320, width: 72 }; // bottom past viewport
    const spaceBelow = VP.height - 4 - (trigger.bottom + 2); // negative
    const spaceAbove = trigger.top - 2 - Math.max(CEILING, 4); // 0
    expect(spaceBelow).toBeLessThan(0);
    expect(spaceAbove).toBe(0);

    const p = placeFormatMenu({
      trigger,
      menuSize: MENU,
      viewport: VP,
      ceiling: CEILING,
    });
    expect(p.side).toBe('below');
    expect(p.top).toBe(trigger.bottom + 2);
    expect(p.maxHeight).toBeGreaterThan(0);
    expect(p.maxHeight).toBeGreaterThanOrEqual(120);
    expect(p.maxHeight).toBeLessThanOrEqual(MENU.height);
  });

  it('when above and below are equal, prefers below', () => {
    // Craft equal rooms: floor=96, gap=2, margin=4, vh=900
    // spaceBelow = 900-4-(bottom+2) ; spaceAbove = top-2-96
    // Set top=449, bottom=477 → above = 449-2-96=351; below = 900-4-479=417 → below
    // Equal: top-2-96 = 900-4-(bottom+2); with bottom = top+28:
    // top - 98 = 894 - top - 30 → 2*top = 894-30+98 = 962 → top=481, bottom=509
    // above=481-2-96=383; below=900-4-511=385 ≈ almost
    const trigger = { top: 482, bottom: 510, left: 100, width: 72 };
    const above = trigger.top - 2 - 96;
    const below = 900 - 4 - (trigger.bottom + 2);
    expect(below).toBeGreaterThanOrEqual(above);
    const p = placeFormatMenu({
      trigger,
      menuSize: { width: 268, height: 500 },
      viewport: VP,
      ceiling: CEILING,
    });
    expect(p.side).toBe('below');
  });
});

describe('placeFormatFlyout', () => {
  it('opens to the right by default and respects the sticky ceiling', () => {
    const anchor = { top: 200, bottom: 228, left: 320, right: 588 };
    const p = placeFormatFlyout({
      anchor,
      menuSize: { width: 200, height: 160 },
      viewport: VP,
      ceiling: CEILING,
    });
    expect(p.side).toBe('right');
    expect(p.left).toBe(anchor.right + 2);
    expect(p.top).toBeGreaterThanOrEqual(CEILING);
  });

  it('flips left only when the flyout does not fit within 8px of the viewport', () => {
    const anchor = { top: 200, bottom: 228, left: 1100, right: 1260 };
    const p = placeFormatFlyout({
      anchor,
      menuSize: { width: 200, height: 160 },
      viewport: VP,
      ceiling: CEILING,
    });
    expect(p.side).toBe('left');
    expect(p.left + 200).toBeLessThanOrEqual(anchor.left);
    expect(p.left).toBeGreaterThanOrEqual(FORMAT_FLYOUT_EDGE);
  });

  it('stays right when the left has more room but the flyout still fits within 8px', () => {
    // right edge 1000: 1000 + 2 + 200 = 1202, viewport-8 = 1272, fits.
    const anchor = { top: 200, bottom: 228, left: 800, right: 1000 };
    const p = placeFormatFlyout({
      anchor,
      menuSize: { width: 200, height: 160 },
      viewport: VP,
      ceiling: CEILING,
    });
    expect(p.side).toBe('right');
    expect(p.left).toBe(anchor.right + 2);
  });

  it('fits-below: uses full height at anchor.top when it fits under the bottom margin', () => {
    const anchor = { top: 200, bottom: 228, left: 320, right: 588 };
    const height = 400;
    const p = placeFormatFlyout({
      anchor,
      menuSize: { width: 200, height },
      viewport: VP,
      ceiling: CEILING,
    });
    expect(p.maxHeight).toBeNull();
    expect(p.top).toBe(anchor.top);
    expect(p.top).toBeGreaterThanOrEqual(CEILING);
    expect(p.top + height).toBeLessThanOrEqual(VP.height - 4);
  });

  it('slides-up: keeps full height and shifts up when aligned-to-row would clip', () => {
    // 400px content fits in the 800px band (floor 96 … vh-4), but not from
    // anchor.top=700 (that would overflow the bottom by ~200px).
    const anchor = { top: 700, bottom: 728, left: 320, right: 588 };
    const height = 400;
    const p = placeFormatFlyout({
      anchor,
      menuSize: { width: 200, height },
      viewport: VP,
      ceiling: CEILING,
    });
    const floor = CEILING;
    const expectedTop = VP.height - 4 - height; // 496
    expect(p.maxHeight).toBeNull();
    expect(p.top).toBe(expectedTop);
    expect(p.top).toBeGreaterThanOrEqual(floor);
    expect(p.top).toBeLessThan(anchor.top);
    expect(p.top + height).toBe(VP.height - 4);
  });

  it('uncapped leaves maxHeight unset so the caller applies no max-height or overflow', () => {
    const anchor = { top: 200, bottom: 228, left: 320, right: 588 };
    const p = placeFormatFlyout({
      anchor,
      menuSize: { width: 200, height: 160 },
      viewport: VP,
      ceiling: CEILING,
    });
    expect(p.maxHeight).toBeNull();
  });

  it('too-tall-scrolls: caps to the floor…bottom band and pins to the floor', () => {
    const viewport = { width: 1280, height: 480 };
    const height = 500;
    const anchor = { top: 300, bottom: 328, left: 320, right: 588 };
    const p = placeFormatFlyout({
      anchor,
      menuSize: { width: 200, height },
      viewport,
      ceiling: CEILING,
    });
    const floor = CEILING;
    const room = viewport.height - 4 - floor; // 380
    expect(room).toBeLessThan(height);
    expect(p.maxHeight).toBe(room);
    expect(p.top).toBe(floor);
    expect(p.top + room).toBe(viewport.height - 4);
  });
});

describe('pointerInFlyoutSafeTriangle', () => {
  it('contains a point on the diagonal toward a right-hand flyout', () => {
    const origin = { x: 100, y: 200 };
    const flyout = { top: 180, bottom: 400, left: 300, right: 500 };
    expect(pointerInFlyoutSafeTriangle({ x: 200, y: 250 }, origin, flyout, 'right')).toBe(true);
    expect(pointerInFlyoutSafeTriangle({ x: 200, y: 40 }, origin, flyout, 'right')).toBe(false);
    expect(pointInTriangle({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 })).toBe(true);
  });
});

describe('stickyChromeCeiling', () => {
  it('reads the bottom of header / .om-doc-strip', () => {
    const header = { getBoundingClientRect: () => ({ bottom: 56 }) };
    const strip = { getBoundingClientRect: () => ({ bottom: 96 }) };
    const doc = {
      querySelector: (sel: string) => {
        if (sel === 'header.sticky' || sel === 'header') return header as unknown as Element;
        if (sel === '.om-doc-strip') return strip as unknown as Element;
        return null;
      },
    };
    expect(stickyChromeCeiling(doc)).toBe(96);
  });
});

describe('formatFlyoutScrolledToEnd', () => {
  it('is true at the true end and within 1px, false when scrolled back up', () => {
    const size = { clientHeight: 374, scrollHeight: 487 };
    expect(formatFlyoutScrolledToEnd({ ...size, scrollTop: 113 })).toBe(true);
    expect(formatFlyoutScrolledToEnd({ ...size, scrollTop: 112 })).toBe(true); // 486 >= 486
    expect(formatFlyoutScrolledToEnd({ ...size, scrollTop: 111 })).toBe(false);
    expect(formatFlyoutScrolledToEnd({ ...size, scrollTop: 0 })).toBe(false);
  });
});
