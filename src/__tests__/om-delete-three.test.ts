// @vitest-environment jsdom
// Three chapter Deletes in every order, then their Restores in every order (3! × 3!), every builder, with and
// without a save and reopen between steps: stored state and print are byte-identical to before. A Restore that
// re-files a moved section (it joins the chapter shown before it) keeps that section's record, so the next Restore
// still takes it home with its own anchor.
import { describe, expect, it } from 'vitest';
import { DROP_BUILDER_CASES } from './fixtures/print-drop-cases';
import { baseBook, bookWith, del, html, orders, reopen, restore, storedDiff, tplOf, withState, type Add } from './fixtures/keeps-book';

const VARIANTS: [string, Add[]][] = [
  ['a section with a subsection under the first chapter', [{ major: 1, title: 'K0' }, { major: 1, title: 'K0s', level: 3, after: 'K0' }]],
  ['a section under each of the three', [{ major: 1, title: 'K0' }, { major: 2, title: 'K1' }, { major: 3, title: 'K2' }]],
];

describe('Three Deletes: every Delete order and every Restore order is exact, stored and printed (every builder)', () => {
  for (const key of DROP_BUILDER_CASES) {
    for (const [name, adds0] of VARIANTS) {
      it(`${key}: ${name}`, async () => {
        const probe = await baseBook(key);
        const tpl = tplOf(probe);
        const hidden0 = (probe.sectionOverrides?.hidden || []) as string[];
        const three = tpl.sectionGroups.map((g) => g.major).filter((m) => !hidden0.includes(`s${m}`)).slice(0, 3);
        if (three.length < 3) return;
        const adds = adds0.map((a) => ({ ...a, major: three[a.major - 1] }));
        const { book, keeps } = await bookWith(key, adds);
        const before = html(book);
        for (const dels of orders(three)) {
          let after = keeps;
          for (const m of dels) after = del(after, [m]);
          for (const order of orders(three)) {
            for (const saved of [false, true]) {
              let back = saved ? reopen(after) : after;
              for (const m of order) back = restore(saved ? reopen(back) : back, [m]);
              const label = `delete ${dels.join(',')} restore ${order.join(',')}${saved ? ' (saved between)' : ''}`;
              expect(storedDiff(back, saved ? reopen(keeps) : keeps), label).toBe('');
              expect(html(withState(book, back.customSections, back.sectionOverrides)), label).toBe(before);
            }
          }
        }
      }, 180000);
    }
  }
});

describe('The shared fixtures cannot be changed in place', () => {
  it('the base book, the book with added sections, a Delete step and a printed book throw on an in-place change', async () => {
    const base = await baseBook('ps-go-by');
    const { book, keeps } = await bookWith('ps-go-by', [{ major: 1, title: 'K0' }]);
    const after = del(keeps, [1]);
    html(book);
    expect(() => {
      (base as { customSections?: unknown }).customSections = {};
    }).toThrow(TypeError);
    expect(() => {
      (keeps.customSections as Record<number, unknown[]>)[1].push({});
    }).toThrow(TypeError);
    expect(() => {
      (after.sectionOverrides as { hidden: string[] }).hidden.push('s9');
    }).toThrow(TypeError);
    expect(() => {
      (book.mediaMap as Record<string, unknown>).x = {};
    }).toThrow(TypeError);
  });
});
