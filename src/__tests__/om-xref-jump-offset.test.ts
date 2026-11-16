// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { flashCanvasSection, stickyTopOffset, STICKY_JUMP_GAP_PX } from '@/lib/om-section-text';

const rect = (bottom: number) => ({ bottom, top: 0, left: 0, right: 0, width: 0, height: bottom, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;

afterEach(() => {
  document.body.innerHTML = '';
});

describe('xref jump lands below the sticky strip', () => {
  it('uses the strip bottom edge plus the gap', async () => {
    document.body.innerHTML = '<header></header><div id="om-doc-strip"></div><section id="om-sec-s1"></section>';
    vi.spyOn(document.querySelector('header')!, 'getBoundingClientRect').mockReturnValue(rect(56));
    vi.spyOn(document.getElementById('om-doc-strip')!, 'getBoundingClientRect').mockReturnValue(rect(96.4));
    const sec = document.getElementById('om-sec-s1')!;
    sec.scrollIntoView = vi.fn();
    expect(flashCanvasSection(['s1'], 10)).toBe(true);
    expect(sec.style.scrollMarginTop).toBe(97 + STICKY_JUMP_GAP_PX + 'px');
    expect(sec.scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
    // let the outline timer end inside the test, which also restores the section's own margin
    await new Promise((r) => setTimeout(r, 30));
    expect(sec.style.scrollMarginTop).toBe('');
  });
  it('a sticky strip still in the flow under a header that scrolls away counts from its sticky top', () => {
    document.body.innerHTML = '<header></header><div id="om-doc-strip" style="position:sticky;top:0px"></div>';
    // At the top of a phone page: header 132px in the flow, strip 45px under it.
    vi.spyOn(document.getElementById('om-doc-strip')!, 'getBoundingClientRect').mockReturnValue({ ...rect(177), top: 132, height: 45 } as DOMRect);
    expect(stickyTopOffset()).toBe(45 + STICKY_JUMP_GAP_PX);
  });

  it('falls back to the header, then to 64px', () => {
    document.body.innerHTML = '<header></header>';
    vi.spyOn(document.querySelector('header')!, 'getBoundingClientRect').mockReturnValue(rect(56));
    expect(stickyTopOffset()).toBe(56 + STICKY_JUMP_GAP_PX);
    document.body.innerHTML = '';
    expect(stickyTopOffset()).toBe(64);
  });
});
