// @vitest-environment jsdom
// New section, page and text-box ids never collide, even made in the same millisecond with the same random draw.
// Delete 1.0 adds a copy of each kept section in one go; with the clock and Math.random pinned it used to make the
// same id twice and throw. Now it runs and gives the same book as with a free clock.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { newCustomId } from '@/lib/om-new-id';
import { addCustomEdit, builderEditState } from '@/lib/om-builder-edits';
import { bookWith, del, html, restore, storedDiff, withState } from './fixtures/keeps-book';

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
});
