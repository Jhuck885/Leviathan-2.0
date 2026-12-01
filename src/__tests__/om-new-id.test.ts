// @vitest-environment jsdom
// New section, page and text-box ids never collide, even made in the same millisecond with the same random draw.
// Delete 1.0 adds a copy of each kept section in one go; with the clock and Math.random pinned it used to make the
// same id twice and throw. Now it runs and gives the same book as with a free clock.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bookIds, newCustomId } from '@/lib/om-new-id';
import { migrateCustoms } from '@/lib/om-builder-model';
import { addCustomEdit, builderEditState } from '@/lib/om-builder-edits';
import { bookWith, html, restore, storedDiff, withState } from './fixtures/keeps-book';
import { hideSectionsBookEdit, type KeepsBook } from '@/lib/om-delete-keeps';
import { idsForMajor } from '@/lib/om-hide-sections';

// The shared fixture's del reuses a step already made; here each Delete must really run (clock pinned or free).
const del = (k: KeepsBook, majors: number[]): KeepsBook =>
  majors.reduce((cur, m) => ({ ...cur, ...hideSectionsBookEdit(cur, idsForMajor(cur.tpl.fixed, m), { joinNext: true }) }), k);

afterEach(() => vi.restoreAllMocks());
const pin = () => {
  vi.spyOn(Date, 'now').mockReturnValue(1795600000000);
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
};

describe('new custom ids', () => {
  it('differ with the clock and Math.random pinned, and keep their prefix', () => {
    pin();
    for (const prefix of ['c', 'pg', 'tb'] as const) {
      const ids = Array.from({ length: 2000 }, () => newCustomId(prefix));
      expect(new Set(ids).size).toBe(ids.length);
      ids.forEach((id) => expect(id).toMatch(new RegExp(`^${prefix}\\d+$`)));
    }
  });

  it('an added section keeps a stored id unique against the book (pinned clock)', async () => {
    const { keeps } = await bookWith('ps-go-by', [{ major: 1, title: 'KA' }]);
    pin();
    const st = builderEditState(keeps.customSections, { numbers: keeps.sectionOverrides.numbers, hidden: keeps.sectionOverrides.hidden });
    const a = addCustomEdit(keeps.tpl.fixed, st, { major: 1, contextNum: '1.1', level: 2, title: 'X', content: '' });
    const b = addCustomEdit(keeps.tpl.fixed, st, { major: 1, contextNum: '1.1', level: 2, title: 'Y', content: '' });
    if (!a || 'refused' in a || !b || 'refused' in b) throw new Error('add refused');
    const idA = a.customs.find((c) => c.title === 'X')!.id;
    const idB = b.customs.find((c) => c.title === 'Y')!.id;
    expect(idA).not.toBe(idB);
  });

  for (const key of ['ps-go-by', 'trt-plh-goby', 'fb-omm']) {
    it(`${key}: Delete 1.0 with several kept sections does not throw with the clock pinned, and gives the same book`, async () => {
      const adds = [{ major: 1, title: 'KA' }, { major: 1, title: 'KA3', level: 3 as const, after: 'KA' }, { major: 1, title: 'KB' }, { major: 1, title: 'KC' }];
      const { book, keeps } = await bookWith(key, adds);
      const free = del(keeps, [1]);
      pin();
      const pinned = del(keeps, [1]);
      expect(storedDiff(pinned, free)).toBe('');
      const back = restore(pinned, [1]);
      vi.restoreAllMocks();
      expect(storedDiff(back, keeps)).toBe('');
      expect(html(withState(book, back.customSections, back.sectionOverrides))).toBe(html(book));
    }, 120000);
  }

  // With the clock and Math.random pinned there are 10000 possible ids per prefix (the counter); `taken` is honoured.
  const allPinned = (prefix: string) => Array.from({ length: 10000 }, (_, i) => `${prefix}1795600000000500${String(i).padStart(4, '0')}`);

  it('never returns an id in `taken`: with all but one pinned id taken it returns the free one', () => {
    pin();
    const all = allPinned('tb');
    const free = all[4321];
    expect(newCustomId('tb', all.filter((id) => id !== free))).toBe(free);
  });

  it('bookIds lists the added sections, pages and every media item of the book', () => {
    const ids = bookIds(
      { 1: [{ id: 'c1' }], 0: [{ id: 'pg1' }] },
      { s1_1: { textBoxes: [{ id: 'tb1' }], tables: [{ id: 't1' }], images: [{ id: 'i1' }], textBox: { id: 'tb0' }, alerts: [] }, c1: { pdfs: [{ id: 'p1' }] } }
    );
    expect(new Set(ids)).toEqual(new Set(['c1', 'pg1', 's1_1', 'tb1', 't1', 'i1', 'tb0', 'p1']));
    expect(bookIds([{ id: 'c2' }], null)).toEqual(['c2']);
  });

  it('a stored section with no id loads with an id no other stored section has (pinned clock)', () => {
    pin();
    const all = allPinned('c');
    const stored = all.slice(0, 9998).map((id, i) => ({ id, sectionNum: `1.${i + 1}`, title: 'S', content: '', level: 2 }));
    const loaded = migrateCustoms({ 1: [...stored, { sectionNum: '1.9999', title: 'A', content: '', level: 2 }, { sectionNum: '1.10000', title: 'B', content: '', level: 2 }] });
    const ids = loaded[1].map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(ids.slice(-2))).toEqual(new Set(all.slice(9998)));
  });
});
