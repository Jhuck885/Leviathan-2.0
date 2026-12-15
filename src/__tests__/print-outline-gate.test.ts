/**
 * The print gate's parts: the outline it reads from print HTML, the compare that fails on an
 * unlisted change, the exclusion list for real books, and the synthetic books CI compares.
 */
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { isExcludedBook, outlineOfBook, printOutline, syntheticBooks } from '@/lib/print-outline';
import { compareOutlines } from '../../scripts/print-gate-compare.mjs';
import { exclusionListProblem } from '../../scripts/print-gate-exclusion.mjs';

const sha = (v: unknown) => createHash('sha256').update(JSON.stringify(v ?? null)).digest('hex');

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

  it('hashes the front matter before the first heading', () => {
    const html = '<div class="om-page om-cover">Cover A</div><h2 data-sec="1">Section 1.0 Introduction</h2><div>Body</div>';
    expect(printOutline(html.replace('Cover A', 'Cover B')).front).not.toBe(printOutline(html).front);
  });

  it('renders every synthetic book with a TOC and body headings', () => {
    for (const row of syntheticBooks()) {
      const o = outlineOfBook(row);
      expect('error' in o ? o.error : '', String(row.id)).toBe('');
      if ('error' in o) continue;
      expect(o.toc.length, String(row.id)).toBeGreaterThan(3);
      expect(o.body.length, String(row.id)).toBeGreaterThan(3);
    }
  });

  it('prints the renamed title of the renamed synthetic book', () => {
    const row = syntheticBooks().find((r) => String(r.documentNumber).includes('RENAMED'))!;
    const o = outlineOfBook(row);
    expect('toc' in o && o.toc.some((l) => l.endsWith(' Gate Renamed Purpose'))).toBe(true);
  });

  it('prints the cross-division synthetic book on its stored WET outline', () => {
    const row = syntheticBooks().find((r) => r.documentNumber === 'FLOBOY-GATE-XDIV-OMM-REV0.3')!;
    const o = outlineOfBook(row);
    if (!('toc' in o)) throw new Error(o.error);
    expect(o.toc.some((l) => l.endsWith(' Required Safety Apparel'))).toBe(true);
    expect(o.toc.some((l) => l.endsWith(' Personal Protective Equipment (PPE)'))).toBe(true);
    expect(o.toc.filter((l) => l.includes('Safety Information'))).toHaveLength(1);
  });

  it('hides a section that prints in the cross-division synthetic book, so the TOC changes', () => {
    const row = syntheticBooks().find((r) => r.documentNumber === 'FLOBOY-GATE-XDIV-OMM-REV0.3')!;
    const ctx = row.ctx as { sectionOverrides: { hidden: string[] } };
    expect(ctx.sectionOverrides.hidden.length).toBeGreaterThan(0);
    const shown = outlineOfBook({ ...row, ctx: { ...ctx, sectionOverrides: { ...ctx.sectionOverrides, hidden: [] } } });
    const hidden = outlineOfBook(row);
    if (!('toc' in shown) || !('toc' in hidden)) throw new Error('did not render');
    expect(hidden.toc).not.toEqual(shown.toc);
    expect(hidden.toc.length).toBeLessThan(shown.toc.length);
  });
});

describe('exclusion list', () => {
  const list = JSON.parse(fs.readFileSync('print-gate.excluded.json', 'utf8'));

  it('lists every off-limits book by id, the Sandals rows by id, and the required patterns', () => {
    const forbidden11 = [
      'cmxdj5nou0001l507ubv0c4du',
      'cmvjxhbgo000fjy08ly1g87bi',
      'cmvposv1f000dl208utp7m9s5',
      'cmvqqxj0f0001ld07jb6ddlbl',
      'cmvqqzs7e0003ld07crquerqy',
      'cmwmicggv0000l608gtwikoin',
      'cmvfpdjaf0001ia08z8yh8xh3',
      'cmvgz1fib0000l608bz18teh5',
      'cmvsuuipk0001l108vkf2eb44',
      'cmwwbcftd0002l407i6k91g9s',
      'cmx9dgw3s0006l908j15izln9',
    ];
    const sandals = ['cmxf0arok0002l008rnbewy2b', 'cmxf8uxhk0002l208zsbzcj5p'];
    for (const id of [...forbidden11, ...sandals]) expect(list.ids, id).toContain(id);
    expect(forbidden11).toHaveLength(11);
    for (const p of ['CORTEX', 'FB-CTX', '0562']) expect(list.numberContains).toContain(p);
    expect(exclusionListProblem(list)).toBeNull();
  });

  it('pins the exact set: removing any id, key or pattern fails', () => {
    const sorted = (xs: string[]) => [...xs].sort();
    expect(sorted(list.ids)).toEqual(sorted(["cmxdj5nou0001l507ubv0c4du", "cmvjxhbgo000fjy08ly1g87bi", "cmvposv1f000dl208utp7m9s5", "cmvqqxj0f0001ld07jb6ddlbl", "cmvqqzs7e0003ld07crquerqy", "cmwmicggv0000l608gtwikoin", "cmvfpdjaf0001ia08z8yh8xh3", "cmvgz1fib0000l608bz18teh5", "cmvsuuipk0001l108vkf2eb44", "cmwwbcftd0002l407i6k91g9s", "cmx9dgw3s0006l908j15izln9", "cmxorv6e00001l808io9d7uaa", "cmvfpd9ei0000ia08jkflr9df", "cmxf0arok0002l008rnbewy2b", "cmxf8uxhk0002l208zsbzcj5p", "cmsruabr70001la04apht0jw9", "cmwjt0avk0005jq07cilz8gb6", "cmwtdhm4p0004i408zgviuygz", "cmwf4rn9v0001jt0898xzfsui", "cmxhyxwv50001l507vtvt0ixh", "cmwf9pyu40001l208fdlm74zx", "cmxnhqucg0000l808ws2y6jhf"]));
    expect(sorted(list.keys)).toEqual(sorted(["UNNUMBERED-cnztfb3wvftg6ete7ccg", "UNNUMBERED-2vdxj3qspqwlnh8dmgpe"]));
    expect(sorted(list.numberContains)).toEqual(sorted(["CORTEX", "FB-CTX", "0562", "SNDL", "PLAYA 3", "DEXTECH", "GRIFFITH PARK", "COCO POINT"]));
    expect(sorted(list.numberContainsNotOceans)).toEqual(sorted(["OCEAN CLUB"]));
  });

  it('refuses a list that drops a required id or pattern', () => {
    expect(exclusionListProblem({ ...list, ids: list.ids.filter((id: string) => id !== 'cmvqqzs7e0003ld07crquerqy') })).not.toBeNull();
    expect(exclusionListProblem({ ...list, numberContains: ['0562'] })).not.toBeNull();
    expect(exclusionListProblem({ ids: ['one'] })).not.toBeNull();
  });

  it('excludes listed ids, listed keys and matching numbers, but not Oceans Club', () => {
    expect(isExcludedBook({ id: list.ids[0], documentNumber: 'X' }, list)).toBe(true);
    expect(isExcludedBook({ id: 'other', documentNumber: list.keys[0] }, list)).toBe(true);
    expect(isExcludedBook({ id: 'other', documentNumber: 'FB-CTX-OMM-REV0.1' }, list)).toBe(true);
    expect(isExcludedBook({ id: 'other', documentNumber: 'MCI-TRT-0000562-SNDL-STL-OMM-REVA' }, list)).toBe(true);
    expect(isExcludedBook({ id: 'other', documentNumber: 'MCI-TRT-1-PLH-OCEAN CLUB-OMM-REVA' }, list)).toBe(true);
    expect(isExcludedBook({ id: 'other', documentNumber: 'MCI-TRT-1-PLH-OCEANS CLUB II-OMM-REVA' }, list)).toBe(false);
    expect(isExcludedBook({ id: 'other', documentNumber: 'MCI-PS-9999997-GATE-OMM-REV0' }, list)).toBe(false);
  });
});

describe('compareOutlines', () => {
  const a = { b1: { documentNumber: 'BOOK-1', front: 'f', text: 't', toc: ['1.0 A', '1.4 Safety'], body: ['Section 1.0 A #1'] } };
  const moved = { b1: { documentNumber: 'BOOK-1', front: 'f', text: 't', toc: ['1.0 A', '1.5 Safety'], body: ['Section 1.0 A #1'] } };

  it('passes when every book prints the same', () => {
    const r = compareOutlines(a, structuredClone(a));
    expect(r.same).toBe(1);
    expect(r.unexpected).toEqual([]);
  });

  it('fails on a changed number and reports only a position and hashes', () => {
    const r = compareOutlines(a, moved);
    expect(r.unexpected).toHaveLength(1);
    expect(r.unexpected[0].lines).toHaveLength(1);
    expect(r.unexpected[0].lines[0]).toMatch(/^ {2}toc\[1\]: [0-9a-f]{8} -> [0-9a-f]{8}$/);
  });

  it('fails on a front matter change', () => {
    const front = { b1: { ...a.b1, front: 'g' } };
    expect(compareOutlines(a, front).unexpected).toHaveLength(1);
  });

  it('fails when a book does not render on both sides, or prints no outline', () => {
    const err = { b1: { documentNumber: 'BOOK-1', error: 'boom' } };
    expect(compareOutlines(err, structuredClone(err)).unexpected).toHaveLength(1);
    const empty = { b1: { documentNumber: 'BOOK-1', front: 'f', text: 't', toc: [], body: [] } };
    expect(compareOutlines(empty, structuredClone(empty)).unexpected).toHaveLength(1);
  });

  it('waives a change only while the head outline matches the waiver hash', () => {
    expect(compareOutlines(a, moved, { b1: { outline: sha(moved.b1), why: 'intended' } }).unexpected).toEqual([]);
    expect(compareOutlines(a, moved, { b1: { outline: sha(a.b1), why: 'old outline' } }).unexpected).toHaveLength(1);
    expect(compareOutlines(a, moved, { b1: 'unscoped waiver' }).unexpected).toHaveLength(1);
  });
});
