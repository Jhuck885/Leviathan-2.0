// @vitest-environment jsdom
/**
 * Guard: a book with no saved number map shows numbers that follow position, on the editor canvas, the TOC and print.
 * A book that stored a number map shows that map (and each custom sectionNum) on those surfaces and on cross-references.
 * The editor badge of a section is the number print gives it. Opening, rendering and saving never write numbers.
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
  withCanvas,
  type SavedBook,
} from './fixtures/number-surfaces';
import { builderStateForBook } from '@/lib/drafts-import/open-render';
import { addCustomShownEdit } from '@/lib/om-builder-edits';
import { displaySectionNumbers, reflowSectionNumbers, savedNumberMapPresent } from '@/lib/om-section-numbering';
import { listXrefTargets, resolveXref, type XrefModel } from '@/lib/om-xref';
import { notPrintedCustoms } from '@/lib/om-print-repeats';
import { buildEffectiveToc } from '@/lib/om-section-overrides';
import { displayDensifiedFromState } from '@/lib/om-major-headings';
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

/** Saved number of a shape, or '' when the book stored no map (position numbering still applies). */
function savedNumber(d: SavedBook, id: string): string {
  const so = (d.ctx.sectionOverrides ?? d.sectionOverrides) as { numbers?: Record<string, string> } | undefined;
  return String(so?.numbers?.[id] || '').trim();
}

/**
 * A stored map is what every surface shows for those ids. Sections with no saved number are not
 * renumbered into the gap (a child keeps its template number).
 */
async function expectSavedMapWins(d: SavedBook) {
  const so = (d.ctx.sectionOverrides ?? d.sectionOverrides) as { numbers?: Record<string, string>; hidden?: string[] };
  expect(savedNumberMapPresent(so.numbers)).toBe(true);
  const hidden = new Set(so.hidden || []);
  const printed = printedNumbers(d);
  const editor = await editorHeadings(d);
  const editorNum = new Map(editor.filter((h) => h.id).map((h) => [h.id as string, h.num]));
  const tocNums = new Set(tocHeadings(printHtml(d)).map((h) => h.num.replace(/\.0$/, '')));
  const st = builderStateForBook(loadedBook(d) as never, d.documentNumber);
  const tpl = getOmTemplate(String(st.ctx.projectType), st.ctx as never);
  const model: XrefModel = {
    fixed: tpl.fixed,
    customSections: st.customSections as never,
    overrides: st.sectionOverrides,
    parentHeadings: tpl.parentHeadings,
  };
  const misses: string[] = [];
  const bare = (n: string) => n.replace(/\.0$/, '');
  for (const [id, num] of Object.entries(so.numbers || {})) {
    const want = bare(String(num || '').trim());
    if (!want || hidden.has(id)) continue;
    if (printed.has(id) && printed.get(id) !== want) misses.push(`print ${id}: ${printed.get(id)} want ${want}`);
    if (!printed.has(id) && tpl.fixed.some(([fid]) => fid === id)) misses.push(`print missing ${id} (${want})`);
    if (editorNum.has(id) && editorNum.get(id) !== want) misses.push(`canvas ${id}: ${editorNum.get(id)} want ${want}`);
    if (printed.has(id) && !tocNums.has(want)) misses.push(`toc missing ${id} ${want}`);
    const xr = resolveXref(id, model);
    if (xr.state === 'ok' && bare(xr.num) !== want) misses.push(`xref ${id}: ${xr.num} want ${want}`);
  }
  for (const s of Object.values(st.customSections).flat() as CustomSection[]) {
    if (s.box || s.page) continue;
    const want = bare(s.sectionNum);
    if (printed.has(s.id) && printed.get(s.id) !== want) misses.push(`print ${s.id}: ${printed.get(s.id)} want ${want}`);
    if (editorNum.has(s.id) && editorNum.get(s.id) !== want) misses.push(`canvas ${s.id}: ${editorNum.get(s.id)} want ${want}`);
    const xr = resolveXref(s.id, model);
    if (xr.state === 'ok' && bare(xr.num) !== want) misses.push(`xref ${s.id}: ${xr.num} want ${want}`);
  }
  expect(misses).toEqual([]);
}

describe('saved broken-number shapes', () => {
  for (const name of Object.keys(shapes)) {
    const saved = savedNumberMapPresent(
      ((shapes[name].ctx.sectionOverrides ?? shapes[name].sectionOverrides) as { numbers?: Record<string, string> } | undefined)?.numbers
    );
    if (saved) {
      it(`${name}: saved map wins on print, canvas, TOC and xref`, async () => {
        await expectSavedMapWins(shapes[name]);
      });
    } else {
      it(`${name}: numbers follow position`, async () => {
        await expectNumbersFollowPosition(shapes[name]);
      });
    }
  }

  it('a template L2 saved as 3.2 shows 3.2; a child with no saved number keeps its template number 2.1.1', () => {
    const printed = printedNumbers(shapes['shape-3.2-2.1.1']);
    expect(savedNumber(shapes['shape-3.2-2.1.1'], 's2_1')).toBe('3.2');
    expect(printed.get('s2_1')).toBe('3.2');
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

describe('a Not-printed section takes no number on any surface', () => {
  const d = shapes['mnt-repeated-text'];
  const ids = ['fx-wc', 'fx-gr'];
  const st = () => builderStateForBook(loadedBook(d) as never, d.documentNumber);
  const tplOf = (s: ReturnType<typeof st>) => getOmTemplate(String(s.ctx.projectType), s.ctx as never);
  const notPrintedOf = (s: ReturnType<typeof st>) =>
    notPrintedCustoms({
      fixed: tplOf(s).fixed,
      hiddenIds: s.sectionOverrides.hidden || [],
      customs: Object.values(s.customSections).flat() as CustomSection[],
      fields: s.fields as Record<string, string>,
      mediaMap: (d.mediaMap ?? {}) as never,
    });

  it('the set is the two repeated-text sections', () => {
    expect([...notPrintedOf(st())].sort()).toEqual([...ids].sort());
  });

  it('print: no heading and no TOC row for them, and no ".0" number anywhere', () => {
    const html = printHtml(d);
    // The template's own sections of those names print once (6.1, 6.2); the added repeats print nowhere.
    for (const list of [printHeadings(html), tocHeadings(html)]) {
      expect(list.filter((h) => /^(WATER CUSHION|GRAVEL INSTALL)$/i.test(h.title)).map((h) => h.num)).toEqual(['6.1', '6.2']);
      expect(list.some((h) => /\.0$/.test(h.num))).toBe(false);
    }
  });

  it('Pages table (buildEffectiveToc from the shown numbers) and the table in the editor list no row for them', async () => {
    const s = st();
    const tpl = tplOf(s);
    const notPrinted = notPrintedOf(s);
    const dens = displayDensifiedFromState({ tpl, customSections: s.customSections, sectionOverrides: s.sectionOverrides, notPrinted });
    expect([...dens.unnumbered].sort()).toEqual([...ids].sort());
    const toc = buildEffectiveToc(
      tpl.officialToc,
      tpl.fixed,
      { ...s.sectionOverrides, numbers: dens.numbers },
      dens.customSections,
      undefined,
      dens.unnumbered
    );
    expect(toc.filter((e) => /^(WATER CUSHION|GRAVEL INSTALL)$/i.test(e.title)).map((e) => e.num)).toEqual(['6.1', '6.2']);
    expect(toc.some((e) => /\.0$/.test(e.num))).toBe(false);
    expect(toc.filter((e) => /TURBIDEX INSTALL/i.test(e.title)).map((e) => e.num)).toContain('7.1');
    // The rendered Pages table (OmTocPanel) says the same.
    const rows = await withCanvas(d, (host) =>
      [...host.querySelectorAll('table tbody tr')].map((tr) => (tr.textContent || '').replace(/\s+/g, ' ').trim())
    );
    expect(rows.length, 'Pages table is rendered').toBeGreaterThan(0);
    expect(rows.filter((r) => /WATER CUSHION|GRAVEL INSTALL/i.test(r)).length).toBe(2);
    expect(rows.filter((r) => /\b\d+(?:\.\d+)*\.0\b/.test(r) && !/^\d+\.0\b/.test(r))).toEqual([]);
    expect(rows.some((r) => /TURBIDEX INSTALL/i.test(r) && /\b7\.1\b/.test(r))).toBe(true);
  });

  it('nav and cross-reference picker: not targets; an existing reference reads as hidden with no number', () => {
    const s = st();
    const model: XrefModel = {
      fixed: tplOf(s).fixed,
      customSections: s.customSections as never,
      overrides: s.sectionOverrides,
      parentHeadings: tplOf(s).parentHeadings,
      notPrinted: notPrintedOf(s),
    };
    const targets = listXrefTargets(model);
    expect(targets.map((t) => t.id)).not.toEqual(expect.arrayContaining(ids));
    expect(targets.some((t) => /\.0$/.test(t.num))).toBe(false);
    expect(targets.find((t) => t.id === 'fx-tu')?.num).toBe('7.1');
    for (const id of ids) {
      const r = resolveXref(id, model);
      expect(r.state).toBe('hidden');
      expect(r.num).toBe('');
      expect(r.label).toBe('Section ?');
    }
  });

  it('cards and badges: no badge, a visible note, and an accessible name that names the title and says not printed', async () => {
    const cards = await withCanvas(d, (host) =>
      ids.map((id) => {
        const el = host.querySelector(`[data-om-section="${id}"]`);
        const badge = el?.querySelector('.font-mono')?.textContent?.trim() ?? null;
        const ta = el?.querySelector('[aria-label]');
        return {
          id,
          found: !!el,
          badge,
          note: !!el?.querySelector('[data-om-not-printed]'),
          labels: [...(el?.querySelectorAll('[aria-label]') ?? [])].map((n) => n.getAttribute('aria-label')),
          ta: ta?.getAttribute('aria-label') ?? '',
        };
      })
    );
    for (const c of cards) {
      expect(c.found, c.id).toBe(true);
      expect(c.badge || '', c.id).toBe('');
      expect(c.note, c.id).toBe(true);
      expect(c.labels.some((l) => /not printed/i.test(String(l)) && !/^\s/.test(String(l)) && !/^\d/.test(String(l))), c.id).toBe(true);
    }
  });

  it('no aria-label on the canvas starts with a blank where a number was left out', async () => {
    const labels = await withCanvas(d, (host) => [...host.querySelectorAll('[aria-label]')].map((n) => n.getAttribute('aria-label') || ''));
    expect(labels.filter((l) => /^\s|\s\s/.test(l))).toEqual([]);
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
