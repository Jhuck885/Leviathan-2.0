// @vitest-environment jsdom
// Figure numbers follow print order. Delete 1.0 files its added sections into the next chapter's list after that
// chapter's own entries while print shows them first; figures are numbered from print's own walk, so print, the
// text PDF and the captions number 1, 2, 3 … down the page, before the Delete, after it, and after Restore.
// Every builder; each gets figures on the moved sections and on the chapters around them.
import { describe, expect, it } from 'vitest';
import { getMedia, type MediaMap } from '@/lib/om-media';
import { blocksFromHtmlForTests } from '@/lib/om-pdf-write';
import { printBook, PRINT_CASES, type PrintBook } from './fixtures/builder-print-cases';
import { DROP_BUILDER_CASES } from './fixtures/print-drop-cases';
import { bookWith, del, html, restore, tplOf, withState } from './fixtures/keeps-book';
import type { KeepsBook } from '@/lib/om-delete-keeps';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

/** The book with one figure (caption `FIG <tag>`) added to each section key. */
function withFigures(book: PrintBook, at: [string, string][]): PrintBook {
  const mediaMap: MediaMap = { ...((book.mediaMap || {}) as MediaMap) };
  at.forEach(([key, tag], i) => {
    const m = getMedia(mediaMap, key);
    mediaMap[key] = { ...(mediaMap[key] || {}), ...m, images: [...m.images, { id: `fig-${i}`, dataUrl: PNG, caption: `FIG ${tag}` }] };
  });
  return { ...book, mediaMap } as PrintBook;
}

/** "N caption" of every figure caption, in the order print puts them on the page. */
function printFigures(h: string): string[] {
  const doc = new DOMParser().parseFromString(h, 'text/html');
  return [...doc.querySelectorAll('.om-figure-caption')].map((e) => (e.textContent || '').replace(/\s+/g, ' ').trim().replace(/^Figure – /, ''));
}
/** The same, as the text PDF writes them. */
function pdfFigures(h: string): string[] {
  return blocksFromHtmlForTests(h)
    .filter((b): b is Extract<typeof b, { text: string }> => 'text' in b && /^Figure – \d+/.test(b.text))
    .map((b) => b.text.replace(/\s+/g, ' ').trim().replace(/^Figure – /, ''));
}
const numbersOf = (figs: string[]) => figs.map((f) => parseInt(f, 10));
const inOrder = (figs: string[]) => numbersOf(figs).every((n, i) => n === i + 1);

describe('Figure numbers follow print order after Delete 1.0 and Restore (every builder)', () => {
  for (const key of DROP_BUILDER_CASES) {
    it(`${key}: figures on the moved sections and the chapters around them number 1, 2, 3 … down the page`, async () => {
      const probe = await printBook(PRINT_CASES[key]);
      const tpl = tplOf(probe);
      const hidden0 = (probe.sectionOverrides?.hidden || []) as string[];
      const shown = tpl.sectionGroups.map((g) => g.major).filter((m) => !hidden0.includes(`s${m}`));
      const first = shown[0];
      const next = shown[1];
      const { book, keeps } = await bookWith(key, [{ major: first, title: 'KA' }, { major: first, title: 'KB' }]);
      const ids = Object.values(keeps.customSections).flat();
      const idOf = (t: string) => ids.find((c) => c.title === t)!.id;
      const subOf = (m: number) => tpl.fixed.find(([id, , num]) => num.startsWith(`${m}.`) && !hidden0.includes(id))?.[0];
      const at: [string, string][] = [[idOf('KA'), 'KA'], [idOf('KB'), 'KB']];
      if (subOf(first)) at.push([subOf(first)!, 'first-own']);
      if (next) {
        at.push([`s${next}`, 'next-body']);
        if (subOf(next)) at.push([subOf(next)!, 'next-own']);
        const later = shown[2];
        if (later && subOf(later)) at.push([subOf(later)!, 'later-own']);
      }
      const figBook = withFigures(book, at);
      const show = (k: KeepsBook) => html(withState(figBook, k.customSections, k.sectionOverrides));
      const check = (h: string, label: string) => {
        const figs = printFigures(h);
        expect(figs.length, label).toBeGreaterThan(0);
        expect(numbersOf(figs), `${label}: ${figs.join(' | ')}`).toEqual(figs.map((_, i) => i + 1));
        expect(pdfFigures(h), `${label}: text PDF`).toEqual(figs);
        return figs;
      };
      const before = show(keeps);
      check(before, 'before');
      const after = del(keeps, [first]);
      const figsAfter = check(show(after), 'after Delete 1.0');
      if (next) {
        // The moved sections print first in the chapter they join, so their figures come before its own.
        const pos = (t: string) => figsAfter.findIndex((f) => f.endsWith(`FIG ${t}`));
        expect(pos('KA')).toBeLessThan(pos('KB'));
        if (subOf(next)) expect(pos('KB')).toBeLessThan(pos('next-own'));
      }
      const back = restore(after, [first]);
      const h = show(back);
      check(h, 'after Restore');
      expect(h).toBe(before);
    }, 120000);
  }
  it('is in print order on the two RO presets with nothing added (their seeded figures)', async () => {
    for (const key of ['trt-ro-preset', 'wet-master-ro-preset']) {
      const { book, keeps } = await bookWith(key, []);
      const show = (k: KeepsBook) => html(withState(book, k.customSections, k.sectionOverrides));
      expect(inOrder(printFigures(show(keeps))), `${key} before`).toBe(true);
      const after = del(keeps, [1]);
      const figs = printFigures(show(after));
      expect(figs.length, key).toBeGreaterThan(1);
      expect(numbersOf(figs), `${key}: ${figs.join(' | ')}`).toEqual(figs.map((_, i) => i + 1));
      expect(pdfFigures(show(after))).toEqual(figs);
      expect(show(restore(after, [1]))).toBe(show(keeps));
    }
  }, 120000);
});
