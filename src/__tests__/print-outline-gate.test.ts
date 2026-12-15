/**
 * The print gate's two halves: the outline it reads from print HTML, and the compare that fails on
 * an unlisted change. 2026-12-15: FLOBOY-CORTEX REV0.4 printed 1.4 skipped, sections twice and 8.0
 * missing; a gate over every book would have shown it before VERT did.
 */
import { describe, expect, it } from 'vitest';
import { outlineOfBook, printOutline, syntheticBooks } from '@/lib/print-outline';
import { compareOutlines } from '../../scripts/print-gate-compare.mjs';

describe('printOutline', () => {
  it('reads TOC lines, and body headings in order with a hash of the text under each', () => {
    const html =
      '<div class="toc-line"><span class="toc-num" style="x">1.0</span><span class="toc-title" style="y">Introduction</span></div>' +
      '<h2 data-sec="1" class="om-major-heading"><strong>Section 1.0 Introduction</strong></h2><div>Hello &amp; welcome</div>' +
      '<h3 data-sec="1.1" class="om-sub-heading"><strong>Section 1.1 Purpose</strong></h3><div>Why</div>';
    const o = printOutline(html);
    expect(o.toc).toEqual(['1.0 Introduction']);
    expect(o.body.map((b) => b.replace(/ #\w+$/, ''))).toEqual(['Section 1.0 Introduction', 'Section 1.1 Purpose']);
    expect(printOutline(html.replace('Why', 'Why not')).body[1]).not.toBe(o.body[1]);
  });

  it('renders every synthetic book with a TOC and matching body headings', () => {
    for (const row of syntheticBooks()) {
      const o = outlineOfBook(row);
      expect('error' in o ? o.error : '', String(row.documentNumber)).toBe('');
      if ('error' in o) continue;
      expect(o.toc.length, String(row.documentNumber)).toBeGreaterThan(3);
      expect(o.body.length, String(row.documentNumber)).toBeGreaterThan(3);
    }
  });
});

describe('compareOutlines', () => {
  const a = { b1: { documentNumber: 'BOOK-1', toc: ['1.0 A', '1.4 Safety'], body: ['Section 1.0 A #1'] } };
  const moved = { b1: { documentNumber: 'BOOK-1', toc: ['1.0 A', '1.5 Safety'], body: ['Section 1.0 A #1'] } };

  it('passes when every book prints the same', () => {
    const r = compareOutlines(a, structuredClone(a));
    expect(r.same).toBe(1);
    expect(r.unexpected).toEqual([]);
  });

  it('fails on a changed number and names the line', () => {
    const r = compareOutlines(a, moved);
    expect(r.unexpected).toHaveLength(1);
    expect(r.unexpected[0].lines).toEqual(['  toc[1]: 1.4 Safety -> 1.5 Safety']);
  });

  it('lets a change through only when the book is listed as expected, by id or number', () => {
    expect(compareOutlines(a, moved, { b1: 'renumbered on purpose' }).unexpected).toEqual([]);
    expect(compareOutlines(a, moved, { 'BOOK-1': 'renumbered on purpose' }).unexpected).toEqual([]);
    expect(compareOutlines(a, moved, { 'BOOK-2': 'another book' }).unexpected).toHaveLength(1);
  });
});
