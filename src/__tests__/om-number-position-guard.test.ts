// @vitest-environment jsdom
/**
 * Guard: every shown section number follows its actual parent and place, on the editor canvas, the TOC and print,
 * for every builder and template (PRINT_CASES) and for sanitized shapes of broken saved books. The editor badge of a
 * section is the number print gives it (one display map). Opening, rendering and saving never write numbers.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PRINT_CASES, printBook } from './fixtures/builder-print-cases';
import {
  editorHeadings,
  loadedBook,
  positionErrors,
  printedNumbers,
  printHeadings,
  printHtml,
  tocHeadings,
  type SavedBook,
} from './fixtures/number-surfaces';
import { builderStateForBook } from '@/lib/drafts-import/open-render';
import { addCustomShownEdit } from '@/lib/om-builder-edits';
import { displaySectionNumbers, reflowSectionNumbers } from '@/lib/om-section-numbering';
import { getOmTemplate } from '@/lib/om-template';
import type { CustomSection } from '@/components/OmSectionInsert';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const dir = join(__dirname, 'fixtures', 'number-position');
const shapes: Record<string, SavedBook> = Object.fromEntries(
  readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => [f.replace(/\.json$/, ''), JSON.parse(readFileSync(join(dir, f), 'utf8')) as SavedBook])
);

async function caseBook(name: string): Promise<SavedBook> {
  const b = await printBook(PRINT_CASES[name]);
  const ctx = b.ctx as unknown as SavedBook['ctx'];
  return {
    documentNumber: String(ctx.documentNumber),
    ctx: { ...ctx, sectionOverrides: b.sectionOverrides },
    fields: b.fields as Record<string, string>,
    customSections: b.customSections as Record<string, unknown>,
    mediaMap: b.mediaMap as Record<string, unknown>,
    cover: b.cover,
    revisionRows: b.revisionRows,
  };
}

/** Option slots (letter variants such as 2.02 / 2.02b) paint in template slot order; their numbers are print's. */
const paintsOptionSlots = (d: SavedBook) => /WSP/i.test(String(d.ctx.docType || ''));

/**
 * Print and the TOC leave out empty template sections, which keep their number (the editor shows them). A skip is
 * a mismatch only when a skipped number is not a section the editor shows.
 */
function unexplainedGaps(errors: ReturnType<typeof positionErrors>, shown: Set<string>) {
  return errors.filter((e) => {
    const m = /^sibling gap after (\d+)$/.exec(e.note);
    if (!m) return true;
    const parts = e.shown.split('.');
    const last = parseInt(parts[parts.length - 1], 10);
    for (let n = parseInt(m[1], 10) + 1; n < last; n++) {
      if (!shown.has([...parts.slice(0, -1), String(n)].join('.'))) return true;
    }
    return false;
  });
}

async function expectNumbersFollowPosition(d: SavedBook) {
  const html = printHtml(d);
  const editor = await editorHeadings(d);
  const shown = new Set(editor.map((h) => h.num));
  // Known, unchanged here: stock PS books print the Warranty parent under its fixed number 1.7 (om-document-html).
  const printErrors = unexplainedGaps(positionErrors(printHeadings(html)), shown).filter(
    (e) => !(e.shown === '1.7' && e.title === 'Warranty and Limitations' && !shown.has('1.7'))
  );
  expect(printErrors, 'print').toEqual([]);
  expect(unexplainedGaps(positionErrors(tocHeadings(html)), shown), 'toc').toEqual([]);
  if (!paintsOptionSlots(d)) expect(positionErrors(editor), 'editor').toEqual([]);
  // One display map: each card shows the number its section prints under.
  const printed = printedNumbers(d);
  const differ = editor
    .filter((h) => h.id && printed.has(h.id) && printed.get(h.id) !== h.num)
    .map((h) => `${h.id}: editor ${h.num}, print ${printed.get(h.id as string)}`);
  expect(differ, 'editor badge = print number').toEqual([]);
}

function shownNumbers(d: SavedBook) {
  const st = builderStateForBook(loadedBook(d) as never, d.documentNumber);
  const tpl = getOmTemplate(String(st.ctx.projectType), st.ctx as never);
  const customs = Object.values(st.customSections).flat() as CustomSection[];
  const so = st.sectionOverrides;
  return {
    display: displaySectionNumbers(tpl.fixed, customs, so.numbers || {}, so.hidden || [], tpl.parentHeadings),
    legacy: reflowSectionNumbers(tpl.fixed, customs, so.numbers || {}, so.hidden || [], tpl.parentHeadings),
  };
}

describe('every builder and template: numbers follow position on editor, TOC and print', () => {
  for (const name of Object.keys(PRINT_CASES)) {
    it(name, async () => {
      const d = await caseBook(name);
      await expectNumbersFollowPosition(d);
      // A correctly numbered stock book shows exactly the numbers it showed before.
      const { display, legacy } = shownNumbers(d);
      expect(display.numberOverrides).toEqual(legacy.numberOverrides);
      expect(display.customs.map((c) => c.sectionNum)).toEqual(legacy.customs.map((c) => c.sectionNum));
    });
  }
});

describe('saved broken-number shapes', () => {
  for (const name of Object.keys(shapes)) {
    it(`${name}: numbers follow position`, async () => {
      await expectNumbersFollowPosition(shapes[name]);
    });
  }

  it('a template L2 saved as 3.2 that paints in Section 2 shows 2.1, and its children 2.1.1 …', () => {
    const printed = printedNumbers(shapes['shape-3.2-2.1.1']);
    expect(printed.get('s2_1')).toBe('2.1');
    expect(printed.get('s2_1_1')).toBe('2.1.1');
  });

  it('nothing under a deleted template major takes a number: customs saved as 2.1.1 and 4.1 show 2.1.1 and 4.1', () => {
    const html = printHtml(shapes['shape-gap-hidden-sibling']);
    const nums = printHeadings(html).map((h) => h.num);
    expect(nums).toEqual(expect.arrayContaining(['2.1.1', '4.1']));
    const toc = tocHeadings(html);
    // The TOC lists exactly what print prints.
    expect(toc.map((h) => h.num)).toEqual(printHeadings(html).map((h) => h.num));
  });

  it('MNT: template 4.x painted in the 6.0 block show 6.1 … 6.3; repeated-text customs take no number', async () => {
    const d = shapes['mnt-repeated-text'];
    const printed = printedNumbers(d);
    expect(['s4_1', 's4_2', 's4_3'].map((id) => printed.get(id))).toEqual(['6.1', '6.2', '6.3']);
    expect(printed.get('fx-tu')).toBe('7.1');
    const editor = await editorHeadings(d);
    expect(editor.find((h) => h.id === 'fx-tu')?.num).toBe('7.1');
    expect(editor.some((h) => h.id === 'fx-wc' || h.id === 'fx-gr')).toBe(false);
  });

  it('VICEROY shape (negative): shown numbers are the numbers it showed before', () => {
    const { display, legacy } = shownNumbers(shapes['viceroy-shape']);
    expect(display.customs.map((c) => [c.id, c.sectionNum])).toEqual(legacy.customs.map((c) => [c.id, c.sectionNum]));
    expect(display.numberOverrides).toEqual(legacy.numberOverrides);
  });
});

describe('display only: open, render and save never write numbers', () => {
  const stored = (d: SavedBook) =>
    JSON.stringify({ customSections: d.customSections, sectionOverrides: d.ctx.sectionOverrides ?? d.sectionOverrides, fields: d.fields });

  for (const name of Object.keys(shapes)) {
    it(`${name}: open then save with no edits gives the stored payload`, async () => {
      const d = shapes[name];
      const before = stored(d);
      const st = builderStateForBook(loadedBook(d) as never, d.documentNumber);
      printHtml(d);
      await editorHeadings(d);
      expect(stored(d)).toBe(before);
      // What a save posts after open: the opened state.
      const saved = { customSections: st.customSections, sectionOverrides: st.sectionOverrides };
      const want = { customSections: d.customSections, sectionOverrides: d.ctx.sectionOverrides ?? d.sectionOverrides };
      expect(JSON.parse(JSON.stringify(saved.sectionOverrides.numbers))).toEqual((want.sectionOverrides as { numbers: object }).numbers);
      const nums = (cs: Record<string, unknown>) =>
        Object.values(cs).flat().map((c) => [(c as CustomSection).id, (c as CustomSection).sectionNum, (c as CustomSection).level]).sort();
      expect(nums(saved.customSections as Record<string, unknown>)).toEqual(nums(want.customSections as Record<string, unknown>));
    });
  }

  it('editing one body changes only that field', () => {
    const d = shapes['mnt-repeated-text'];
    const st = builderStateForBook(loadedBook(d) as never, d.documentNumber);
    const edited = { ...st, fields: { ...st.fields, s4_3: 'Synthetic edited body text.' } };
    expect(edited.customSections).toBe(st.customSections);
    expect(edited.sectionOverrides).toBe(st.sectionOverrides);
    const before = st.fields as Record<string, unknown>;
    const after = edited.fields as Record<string, unknown>;
    const changed = Object.keys({ ...before, ...after }).filter((k) => before[k] !== after[k]);
    expect(changed).toEqual(['s4_3']);
  });

  it('an explicit insert keeps today\u2019s saved numbering (the edit path is unchanged)', () => {
    const d = shapes['shape-mnt-7x-under-6'];
    const st = builderStateForBook(loadedBook(d) as never, d.documentNumber);
    const tpl = getOmTemplate(String(st.ctx.projectType), st.ctx as never);
    const edit = addCustomShownEdit(
      { tpl, customSections: st.customSections, sectionOverrides: st.sectionOverrides },
      { major: 1, contextNum: '1', level: 1, title: 'Synthetic added major' }
    );
    expect('refused' in edit).toBe(false);
    if ('refused' in edit) return;
    const added = edit.customs.find((c) => c.title === 'Synthetic added major');
    expect(added?.sectionNum).toBe('2');
    // After the insert every surface still follows position.
    const after: SavedBook = {
      ...d,
      customSections: { ...d.customSections, 1: [...((d.customSections || {})[1] as CustomSection[]), added as CustomSection] },
    };
    return expectNumbersFollowPosition({ ...after, ctx: { ...d.ctx } });
  });
});

describe('a custom section with a parent heading’s number takes its place', () => {
  it('custom 1.3 replaces the stock 1.3 heading: it shows 1.3 and the stock sections under it 1.3.x, with no hole', () => {
    const goBy = getOmTemplate('TRT', { wetTemplateId: 'plh-goby', documentNumber: 'MCI-TRT-9999997-OMM-REV0', docType: 'OMM' });
    const customs: CustomSection[] = [{ id: 'c13', sectionNum: '1.3', title: 'Own safety', content: 'Own safety body', level: 2 }];
    const d = displaySectionNumbers(goBy.fixed, customs, {}, [], goBy.parentHeadings);
    expect(d.customs[0].sectionNum).toBe('1.3');
    expect(d.numberOverrides['parent:1.3']).toBe('1.3');
    expect(d.numberOverrides.s1_3_1).toBe('1.3.1');
    expect(d.numberOverrides.s2).toBe('2');
  });
});
