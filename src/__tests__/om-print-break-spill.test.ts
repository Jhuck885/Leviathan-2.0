// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { collapseSpillBeforeBreaks } from '@/lib/om-print-break-spill';

function shell(nextClass = 'om-shell-keep om-major-break') {
  document.body.innerHTML =
    `<div id="om-root"><table class="om-print-shell"><tbody>` +
    `<tr class="om-shell-flow"><td><div class="om-table-block" style="margin:12px 0 18px"><table class="om-table" style="margin:6px auto 12px"><tbody><tr><td><div>LAST</div></td></tr></tbody></table></div></td></tr>` +
    `<tr class="${nextClass}"><td><h2>NEXT</h2></td></tr>` +
    `</tbody></table></div>`;
  return document.getElementById('om-root')!;
}
const margins = (root: HTMLElement) =>
  [root.querySelector<HTMLElement>('.om-table-block')!, root.querySelector<HTMLElement>('table.om-table')!].map((e) => e.style.marginBottom);
const laidOut = () => vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ width: 10, height: 10 } as DOMRect);
/** Fake pagination: the last content on page `a`, the next row on page `b`. */
const pagesAt = (a: number, b: number, split = false) =>
  vi.fn((root: HTMLElement, selector: string) => {
    const els = Array.from(root.querySelectorAll(selector));
    const pages = new Map<Element, number>(els.map((e) => [e, e.tagName === 'TR' ? b : a]));
    return { pageCount: b, pages, settled: true, split: split ? els.filter((e) => e.tagName !== 'TR') : [] };
  });

afterEach(() => vi.restoreAllMocks());

describe('collapseSpillBeforeBreaks', () => {
  it('without layout (jsdom, the print freeze) it measures nothing and changes nothing', () => {
    const root = shell();
    const before = root.innerHTML;
    const measure = pagesAt(1, 3);
    expect(collapseSpillBeforeBreaks(root, measure)).toEqual([]);
    expect(measure).not.toHaveBeenCalled();
    expect(root.innerHTML).toBe(before);
  });

  it('a page between the last content and the forced break: the trailing margins are dropped', () => {
    laidOut();
    const root = shell();
    expect(collapseSpillBeforeBreaks(root, pagesAt(29, 31))).toHaveLength(1);
    expect(margins(root)).toEqual(['0px', '0px']);
    expect(root.querySelector('[data-om-spill-last],[data-om-spill-next]')).toBeNull();
  });

  it('the forced break on the next page, a split last block, or no forced break: unchanged', () => {
    laidOut();
    for (const [root, measure] of [
      [shell(), pagesAt(29, 30)],
      [shell(), pagesAt(29, 31, true)],
      [shell('om-shell-flow'), pagesAt(29, 31)],
    ] as const) {
      const before = root.innerHTML;
      expect(collapseSpillBeforeBreaks(root, measure)).toEqual([]);
      expect(root.innerHTML).toBe(before);
    }
  });
});
