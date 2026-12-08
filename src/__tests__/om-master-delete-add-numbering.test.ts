// @vitest-environment jsdom
/**
 * The PS master's saved outline (stored numbers skip 3, 5, 7 …, and its Installation subs are stored as 3.1, 3.3 …):
 * every surface numbers by position. Subs follow their chapter, delete and add renumber everything in step, the TOC
 * matches the body, and each section's text stays under its own heading.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  editorHeadings,
  loadedBook,
  positionErrors,
  printHtml,
  printHeadings,
  printedNumbers,
  tocHeadings,
  type SavedBook,
} from './fixtures/number-surfaces';
import { builderStateForBook } from '@/lib/drafts-import/open-render';
import { addCustomShownEdit, builderEditState, deleteCustomEdit, hideSectionsEdit, zipBuilderEdit, type BuilderEdit } from '@/lib/om-builder-edits';
import { idsForMajor } from '@/lib/om-hide-sections';
import { getOmTemplate } from '@/lib/om-template';
import { listXrefTargets } from '@/lib/om-xref';
import type { CustomSection } from '@/components/OmSectionInsert';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const fx = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'saved-number-map', 'ps-master-outline.json'), 'utf8')) as {
  ctx: Record<string, unknown> & { sectionOverrides: { hidden: string[]; numbers: Record<string, string> }; documentNumber: string; projectType: string };
  customSections: Record<string, CustomSection[]>;
};
const tpl = getOmTemplate(String(fx.ctx.projectType), fx.ctx as never);
const FIXED_MARKED = ['s2_1', 's2_2', 's3_1', 's3_2', 's4_1', 's5_1'];
const marker = (id: string) => `MARKER${id.replace(/\W/g, '')}ZZ`;

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
function master(): SavedBook {
  const ctx = clone(fx.ctx);
  return {
    documentNumber: ctx.documentNumber,
    ctx,
    customSections: clone(fx.customSections) as never,
    fields: Object.fromEntries(FIXED_MARKED.map((id) => [id, `${marker(id)} text of ${id}.`])),
    mediaMap: {},
    sectionOverrides: ctx.sectionOverrides,
  };
}

/** What the builder saves after an edit: the edit's numbers and hidden ids, and the customs it returns. */
function applied(d: SavedBook, e: BuilderEdit): SavedBook {
  const cur = d.customSections as unknown as Record<number, CustomSection[]>;
  const so = { ...(d.sectionOverrides as object), numbers: e.numbers, hidden: e.hidden };
  return { ...d, customSections: zipBuilderEdit(cur, e, tpl.fixed) as never, sectionOverrides: so, ctx: { ...d.ctx, sectionOverrides: so } };
}
const stateOf = (d: SavedBook) => {
  const so = d.sectionOverrides as { numbers: Record<string, string>; hidden: string[] };
  return builderEditState(d.customSections as never, so);
};
const deleteMajor = (d: SavedBook, major: number) => applied(d, hideSectionsEdit(tpl, stateOf(d), idsForMajor(tpl.fixed, major)));
const deleteFixed = (d: SavedBook, id: string) => applied(d, hideSectionsEdit(tpl, stateOf(d), [id]));
const deleteCustom = (d: SavedBook, major: number, id: string) => applied(d, deleteCustomEdit(tpl.fixed, stateOf(d), { major, id }));
function add(d: SavedBook, major: number, contextNum: string, level: 1 | 2 | 3, title: string, content: string): SavedBook {
  const st = builderStateForBook(loadedBook(d) as never, d.documentNumber);
  const e = addCustomShownEdit(
    { tpl, customSections: st.customSections, sectionOverrides: st.sectionOverrides },
    { major, contextNum, level, title, content }
  );
  if ('refused' in e) throw new Error(e.refused);
  return applied(d, e);
}

/** Heading, then the text up to the next heading, in print order. */
function sectionTexts(html: string) {
  const strip = (s: string) => s.replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&[a-z#0-9]+;/g, ' ').replace(/\s+/g, ' ').trim();
  const re = /<h[1-4][^>]*class="(?:om-major-heading|om-sub-heading)[^"]*"[^>]*>([\s\S]*?)<\/h[1-4]>/gi;
  const hits: { at: number; end: number; head: string }[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) hits.push({ at: m.index, end: m.index + m[0].length, head: strip(m[1]) });
  return hits.map((h, i) => ({ head: h.head, text: strip(html.slice(h.end, i + 1 < hits.length ? hits[i + 1].at : html.length)) }));
}
const words = (s: string) => s.replace(/\{[^}]*\}/g, ' ').replace(/[^A-Za-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);

async function expectConsistent(d: SavedBook) {
  const html = printHtml(d);
  const body = printHeadings(html);
  const toc = tocHeadings(html);
  // Chapters 1..n; every sub follows its parent and counts 1, 2, 3 under it.
  const chapters = body.filter((h) => !h.num.includes('.')).map((h) => Number(h.num));
  expect(chapters).toEqual(chapters.map((_, i) => i + 1));
  expect(positionErrors(body)).toEqual([]);
  // The TOC lists the body's headings, numbers and order.
  expect(toc.map((h) => `${h.num} ${h.title}`)).toEqual(body.map((h) => `${h.num} ${h.title}`));
  // Canvas badges and the nav list show the number the body prints, for every section they share.
  const printed = printedNumbers(d);
  const canvas = await editorHeadings(d);
  const mismatches: string[] = [];
  for (const h of canvas) if (h.id && printed.has(h.id) && printed.get(h.id) !== h.num) mismatches.push(`canvas ${h.id} ${h.num} vs print ${printed.get(h.id)}`);
  const st = builderStateForBook(loadedBook(d) as never, d.documentNumber);
  const nav = listXrefTargets({ fixed: tpl.fixed, customSections: st.customSections as never, overrides: st.sectionOverrides, parentHeadings: tpl.parentHeadings });
  for (const t of nav) if (printed.has(t.id) && printed.get(t.id) !== t.num.replace(/\.0$/, '')) mismatches.push(`nav ${t.id} ${t.num} vs print ${printed.get(t.id)}`);
  expect(mismatches).toEqual([]);
  expect(canvas.filter((h) => h.id && printed.has(h.id)).length).toBeGreaterThan(40);
  // Each section's text sits under its own heading.
  const texts = sectionTexts(html);
  const hidden = new Set((d.sectionOverrides as { hidden: string[] }).hidden);
  const wrong: string[] = [];
  const under = (id: string, num: string, text: string, label: string) => {
    const want = words(text).slice(0, 6).join(' ').toLowerCase();
    if (!want) return;
    const own = texts.find((t) => t.head.startsWith(`Section ${num} `) || t.head.startsWith(`${num} `));
    if (!own || !own.text.toLowerCase().includes(want)) wrong.push(`${label} (${id}) text not under ${num}`);
  };
  for (const id of FIXED_MARKED) {
    if (hidden.has(id)) expect(html).not.toContain(marker(id));
    else under(id, printed.get(id) || '?', marker(id), tpl.fixed.find(([f]) => f === id)?.[3] ?? id);
  }
  for (const s of Object.values(d.customSections as unknown as Record<string, CustomSection[]>).flat()) {
    if (s.box || s.page || !s.content || !printed.has(s.id)) continue;
    under(s.id, printed.get(s.id) as string, s.content, s.title);
  }
  expect(wrong).toEqual([]);
}

describe('PS master: numbers follow position on every surface', () => {
  it('saved as stored, subs print under their own chapter, count 1, 2, 3, and the TOC matches the body', async () => {
    const d = master();
    await expectConsistent(d);
    const n = printedNumbers(d);
    // Stored 3.1 / 3.3 … for the Installation subs, 5.1 / 5.3 … for Operation and Alarms: they print as 2.x and 4.x.
    expect(n.get('s2_1')).toBe('2.1');
    expect(n.get('s2_6')).toBe('2.6');
    expect(n.get('s3_1')).toBe('4.1');
    expect(n.get('s3_5')).toBe('4.5');
    expect(n.get('c17925181726510026')).toBe('3.2.2');
  });
});

describe('PS master: delete', () => {
  it('deleting Installation (chapter 2) renumbers chapters and subs and keeps text under its heading', async () => {
    const before = printHeadings(printHtml(master()));
    const d = deleteMajor(master(), 2);
    const after = printHeadings(printHtml(d));
    expect(after.some((h) => h.title === 'Location')).toBe(false);
    expect(after.length).toBeLessThan(before.length);
    expect(printedNumbers(d).get('s3_1')).toBe('3.1');
    await expectConsistent(d);
  });

  it('deleting Operation and Alarms too renumbers again', async () => {
    const d = deleteMajor(deleteMajor(master(), 2), 3);
    const body = printHeadings(printHtml(d));
    expect(body.some((h) => h.title === 'Start-Up' && /^[0-9]+\.[0-9]+$/.test(h.num))).toBe(false);
    expect(body.filter((h) => !h.num.includes('.')).length).toBe(printHeadings(printHtml(master())).filter((h) => !h.num.includes('.')).length - 2);
    await expectConsistent(d);
  });

  it('deleting one sub renumbers the subs after it, in step with the TOC', async () => {
    const m = master();
    const d = deleteFixed(m, 's2_2');
    const n = printedNumbers(d);
    expect(n.has('s2_2')).toBe(false);
    expect(n.get('s2_1')).toBe('2.1');
    expect(n.get('s2_3')).toBe('2.2');
    await expectConsistent(d);
  });

  it('deleting an added sub renumbers the subs after it', async () => {
    const m = master();
    const sub = (Object.values(m.customSections as unknown as Record<string, CustomSection[]>).flat()).find((s) => s.title === 'Piping');
    expect(sub).toBeTruthy();
    const major = Number(Object.entries(m.customSections as unknown as Record<string, CustomSection[]>).find(([, l]) => l.some((s) => s.id === sub?.id))?.[0]);
    const d = deleteCustom(m, major, (sub as CustomSection).id);
    expect(printedNumbers(d).has((sub as CustomSection).id)).toBe(false);
    await expectConsistent(d);
  });
});

describe('PS master: delete guard', () => {
  const majors = [...new Set(tpl.fixed.map(([, , num]) => parseInt(num, 10)))].filter((m) => m >= 1 && !fx.ctx.sectionOverrides.hidden.includes(`s${m}`));

  for (const major of majors) {
    it(`after deleting chapter ${major} no sub sits under the wrong chapter, and the TOC matches the body`, () => {
      const d = deleteMajor(master(), major);
      const html = printHtml(d);
      const body = printHeadings(html);
      const chapters = body.filter((h) => !h.num.includes('.')).map((h) => Number(h.num));
      expect(chapters).toEqual(chapters.map((_, i) => i + 1));
      expect(positionErrors(body)).toEqual([]);
      // Print stands in a bare "Section N" page heading for a deleted chapter whose added sections stay (chapter 1 here).
      // The TOC has never listed it; that gap predates this change and is out of its scope.
      const standIn = body.filter((h) => h.title === `Section ${h.num}`).map((h) => h.num);
      expect(standIn).toEqual(major === 1 ? ['1'] : []);
      expect(tocHeadings(html).map((h) => `${h.num} ${h.title}`)).toEqual(
        body.filter((h) => !standIn.includes(h.num) || h.title !== `Section ${h.num}`).map((h) => `${h.num} ${h.title}`)
      );
    });
  }

  it('covers chapters 2 and 3, the ones whose stored subs are numbered under another chapter', () => {
    expect(majors).toEqual(expect.arrayContaining([2, 3]));
  });
});

describe('PS master: add', () => {
  it('adding a section and a sub-section renumbers, the TOC matches the body and the new text is under its heading', async () => {
    let d = add(master(), 2, '2.2', 2, 'Probe section', 'PROBESECTIONTEXT alpha beta.');
    await expectConsistent(d);
    let n = printedNumbers(d);
    const probe = (Object.values(d.customSections as unknown as Record<string, CustomSection[]>).flat()).find((s) => s.title === 'Probe section') as CustomSection;
    expect(n.get(probe.id)).toBe('2.3');
    expect(n.get('s2_3')).toBe('2.4');
    d = add(d, 2, '2.3', 3, 'Probe sub-section', 'PROBESUBTEXT gamma delta.');
    await expectConsistent(d);
    n = printedNumbers(d);
    const sub = (Object.values(d.customSections as unknown as Record<string, CustomSection[]>).flat()).find((s) => s.title === 'Probe sub-section') as CustomSection;
    expect(n.get(sub.id)).toBe('2.3.1');
    const html = printHtml(d);
    const at = (t: string) => sectionTexts(html).find((s) => s.text.includes(t))?.head;
    expect(at('PROBESECTIONTEXT')).toMatch(/Section 2\.3 Probe section$/);
    expect(at('PROBESUBTEXT')).toMatch(/Section 2\.3\.1 Probe sub-section$/);
  });

  it('delete, add and delete again stay consistent', async () => {
    let d = deleteMajor(master(), 2);
    d = add(d, 3, '3.1', 2, 'After delete', 'AFTERDELETETEXT one two.');
    await expectConsistent(d);
    d = deleteFixed(d, 's3_2');
    await expectConsistent(d);
  });
});
