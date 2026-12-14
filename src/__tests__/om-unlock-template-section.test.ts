// @vitest-environment node
// Make movable turns a template section into an added copy (unlockedFrom) so it moves and changes level like any
// added section. Print must not change until the copy is moved; Restore, cross-references, Not-printed repeats and
// table/figure numbers must keep working. Checked on the stock book of every builder.
import { describe, expect, it } from 'vitest';
import type { CustomSection } from '@/components/OmSectionInsert';
import { builderStateForBook, renderLoadedBook } from '@/lib/drafts-import/open-render';
import { addCustomShownEdit, changeLevelShownEdit, moveCustomEdit, builderEditState, deleteCustomEdit, zipBuilderEdit } from '@/lib/om-builder-edits';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { notPrintedCustomIds } from '@/lib/om-major-headings';
import { removedItems, restoreRemoved, restoredEdit } from '@/lib/om-restore-removed';
import { getOmTemplate } from '@/lib/om-template';
import { handBackDeletedUnlocked, handBackUnlocked, unlockedTemplateIds, unlockTemplateSection, type UnlockInput } from '@/lib/om-unlock-template-section';
import { PRINT_CASES, printBook, type PrintBook } from './fixtures/builder-print-cases';
import { printHeadings, loadedBook, type SavedBook } from './fixtures/number-surfaces';
import { atRevisionDate } from './fixtures/revision-date';
import { resolveXref, xrefCanvasSpot } from '@/lib/om-xref';

const mk = (fid: string) => 'u' + fid;
const tplOf = (ctx: Record<string, unknown>) =>
  getOmTemplate(String(ctx.projectType || ''), {
    wetTemplateId: ctx.wetTemplateId, psTemplateId: ctx.psTemplateId, documentNumber: ctx.documentNumber,
    docType: ctx.docType, wspTemplateId: ctx.wspTemplateId, blankDocument: ctx.blankDocument,
  } as never);
const inputOf = (b: PrintBook): UnlockInput => ({
  tpl: tplOf(b.ctx as unknown as Record<string, unknown>),
  customSections: b.customSections as Record<number, CustomSection[]>,
  sectionOverrides: b.sectionOverrides!,
  fields: b.fields as Record<string, string>,
  mediaMap: b.mediaMap!,
});
const print = (b: PrintBook) => atRevisionDate(() => buildOmDocumentHtml(b));
const unlock = (b: PrintBook, id: string): PrintBook => {
  const next = unlockTemplateSection(inputOf(b), id, mk);
  if ('refused' in next) throw new Error(`${id}: ${next.refused}`);
  return { ...b, customSections: next.customSections as never, mediaMap: next.mediaMap, sectionOverrides: next.sectionOverrides };
};
const movable = (b: PrintBook) => {
  const hidden = new Set(b.sectionOverrides?.hidden || []);
  return inputOf(b).tpl.fixed.filter(([id, lvl]) => lvl >= 2 && !hidden.has(id)).map(([id]) => id);
};
const captions = (h: string) => [...h.matchAll(/(Table|Figure) (\d+-\d+) – ([^<]{0,40})/g)].map((m) => m[0]);
const CASES = Object.keys(PRINT_CASES);

describe('Make movable leaves print unchanged', () => {
  it.each(CASES)('%s: each section on its own', async (key) => {
    const b = await printBook(PRINT_CASES[key]);
    const base = print(b);
    for (const id of movable(b)) expect(print(unlock(b, id)), id).toBe(base);
  });

  it.each(['cp-vms-omm', 'ps-go-by', 'ps-wtp', 'trt-plh-goby', 'trt-ro-stock', 'trt-ro-preset', 'trt-mmf-filter-maint', 'wet-master-stock', 'fb-omm'])(
    '%s: every section, one after another (a parent heading stays when its last section is made movable)',
    async (key) => {
      let b = await printBook(PRINT_CASES[key]);
      const base = print(b);
      for (const id of movable(b)) {
        if (b.sectionOverrides?.hidden.includes(id)) continue; // moved already, with the section above it
        b = unlock(b, id);
        expect(print(b), id).toBe(base);
      }
      expect(movable(b)).toEqual([]);
    }
  );

  it('ps-go-by 3.1: tables keep their numbers (Table 3-1 stays 3-1)', async () => {
    const b = await printBook(PRINT_CASES['ps-go-by']);
    const before = captions(print(b));
    expect(before.some((c) => c.startsWith('Table 3-1'))).toBe(true);
    expect(captions(print(unlock(b, 's3_1')))).toEqual(before);
  });

  it('trt-ro-preset 1.3.3, the last template section under Safety Information: the heading and numbers stay', async () => {
    const b = await printBook(PRINT_CASES['trt-ro-preset']);
    const heads = (h: string) => printHeadings(h).map((x) => `${x.num} ${x.title}`);
    expect(heads(print(b))).toContain('1.3 Safety Information');
    expect(heads(print(unlock(b, 's1_3_3')))).toEqual(heads(print(b)));
  });

  it('trt-plh-goby 2.2, a section titled like a parent heading, prints with its subsection', async () => {
    const b = await printBook(PRINT_CASES['trt-plh-goby']);
    const heads = (h: string) => printHeadings(h).map((x) => `${x.num} ${x.title}`);
    const after = heads(print(unlock(b, 's2_2')));
    expect(after).toContain('2.2 Auxiliary Components');
    expect(after).toContain('2.2.1 Flush/CIP System');
  });
});

// A CP book saved and opened the way the app does it (JSON, open path, print path).
const DOC = 'MCI-CP-9999997-UNLOCK-OMM-REV0';
const TEXT = (id: string) => `Synthetic text for ${id}, long enough to be its own paragraph.`;
const IDS = ['s1_1', 's1_1_1', 's1_1_2', 's1_1_3', 's1_1_4', 's2_1', 's2_2'];
const book = (): SavedBook => ({
  documentNumber: DOC,
  ctx: { projectType: 'CP', psTemplateId: 'cp-vms-omm', docType: 'OMM', sourceOutline: true, documentNumber: DOC, num: DOC },
  fields: { ...Object.fromEntries(IDS.map((id) => [id, TEXT(id)])), s2_2: 'See {xref:s1_1_3} for the apparel.' },
  customSections: {},
  mediaMap: { s1_1_3: { images: [], tables: [{ id: 't1', headers: ['A', 'B'], rows: [['1', '2']] }], alerts: [], pdfs: [], hmiPlates: [] } as never },
});
const open = (d: SavedBook) => {
  const s = builderStateForBook(loadedBook(JSON.parse(JSON.stringify(d))) as never, d.documentNumber);
  const tpl = getOmTemplate(String(s.ctx.projectType), s.ctx as never);
  return { tpl, customSections: s.customSections, sectionOverrides: s.sectionOverrides, fields: s.fields as Record<string, string>, mediaMap: s.mediaMap };
};
type Open = ReturnType<typeof open>;
const save = (d: SavedBook, st: Partial<Pick<Open, 'customSections' | 'sectionOverrides' | 'fields' | 'mediaMap'>>): SavedBook =>
  ({
    ...d,
    ...(st.fields ? { fields: st.fields } : {}),
    ...(st.customSections ? { customSections: st.customSections } : {}),
    ...(st.mediaMap ? { mediaMap: st.mediaMap } : {}),
    ctx: { ...d.ctx, ...(st.sectionOverrides ? { sectionOverrides: st.sectionOverrides } : {}) },
  }) as unknown as SavedBook;
const html = (d: SavedBook) => atRevisionDate(() => renderLoadedBook(loadedBook(d) as never));
const outline = (d: SavedBook) => printHeadings(html(d)).map((h) => `${h.num} ${h.title}`);
const madeMovable = (d: SavedBook, id: string) => {
  const next = unlockTemplateSection(open(d), id, mk);
  if ('refused' in next) throw new Error(next.refused);
  return save(d, next);
};
const copies = (d: SavedBook) => Object.values(open(d).customSections).flat();
const levelEdit = (d: SavedBook, id: string, level: 2 | 3 | 4) => {
  const st = open(d);
  const e = changeLevelShownEdit(st, { major: 1, id, level });
  if (!e || 'refused' in e) throw new Error('expected an edit');
  return save(d, { customSections: zipBuilderEdit(st.customSections, e, st.tpl.fixed), sectionOverrides: { ...st.sectionOverrides, numbers: e.numbers, hidden: e.hidden } });
};

describe('Make movable on a saved book', () => {
  it('saves the copy with its template section, so the book reopens and prints the same', () => {
    const d = book();
    const after = madeMovable(d, 's1_1_3');
    expect(copies(after).find((c) => c.id === 'us1_1_3')).toMatchObject({ unlockedFrom: 's1_1_3', title: 'Required Safety Apparel', level: 3, content: TEXT('s1_1_3') });
    expect(html(after)).toBe(html(d));
    expect(open(after).fields).toEqual(open(d).fields);
  });

  it('then L2 moves it out from under Purpose and ↓ swaps it with the section after it', () => {
    const moved = levelEdit(madeMovable(book(), 's1_1_3'), 'us1_1_3', 2);
    expect(outline(moved).filter((h) => h.startsWith('1.'))).toEqual([
      '1.1 Purpose', '1.1.1 Safety Information', '1.1.2 Safety & Information Notifications', '1.1.3 Chemical Safety', '1.2 Required Safety Apparel',
    ]);
    const d = madeMovable(book(), 's1_1_3');
    const st = open(d);
    const e = moveCustomEdit(st.tpl.fixed, builderEditState(st.customSections, st.sectionOverrides), { id: 'us1_1_3', dir: 1 });
    if (!e) throw new Error('expected a move');
    const swapped = save(d, { customSections: zipBuilderEdit(st.customSections, e, st.tpl.fixed), sectionOverrides: { ...st.sectionOverrides, numbers: e.numbers } });
    expect(outline(swapped)).toContain('1.1.3 Chemical Safety');
    expect(outline(swapped)).toContain('1.1.4 Required Safety Apparel');
  });

  it('a reference to it follows the copy, also after a move, and the table goes with it', () => {
    const moved = levelEdit(madeMovable(book(), 's1_1_3'), 'us1_1_3', 2);
    const h = html(moved);
    expect(h).not.toContain('missing section reference');
    expect(h).toMatch(/See <a class="om-xref"[^>]*>Section 1\.2<\/a> for the apparel/);
    expect(open(moved).fields.s2_2).toBe('See {xref:s1_1_3} for the apparel.');
    expect(Object.keys(open(moved).mediaMap)).toContain('us1_1_3');
  });

  it('in the editor, a reference to it reads the copy\'s number and jumps to the copy', () => {
    const st = open(levelEdit(madeMovable(book(), 's1_1_3'), 'us1_1_3', 2));
    const model = { fixed: st.tpl.fixed, customSections: st.customSections, overrides: st.sectionOverrides, parentHeadings: st.tpl.parentHeadings, notPrinted: notPrintedCustomIds(st) };
    expect(resolveXref('s1_1_3', model)).toMatchObject({ state: 'ok', num: '1.2', label: 'Section 1.2' });
    expect(xrefCanvasSpot('s1_1_3', model)?.keys).toEqual(['us1_1_3']);
  });

  it('Restore removed does not list or bring back a section that is movable now', () => {
    const d = madeMovable(book(), 's1_1');
    const st = open(d);
    const unlocked = unlockedTemplateIds(st.customSections);
    expect([...unlocked].sort()).toEqual(['s1_1', 's1_1_1', 's1_1_2', 's1_1_3', 's1_1_4']);
    expect(removedItems(st.tpl.fixed, st.sectionOverrides.hidden.filter((h) => !unlocked.has(h)), () => '')).toEqual([]);
    const res = restoreRemoved(
      { fixed: st.tpl.fixed, customs: Object.values(st.customSections).flat(), numberOverrides: st.sectionOverrides.numbers, parentTitles: st.tpl.parentHeadings },
      st.sectionOverrides.hidden, st.sectionOverrides.hidden
    );
    expect(res.restored).toEqual([]);
  });

  it('deleting the copy gives its text, title and table back, and Restore brings the section back with them', () => {
    const d = madeMovable(book(), 's1_1_3');
    const st = open(d);
    const copy = { ...Object.values(st.customSections).flat().find((c) => c.id === 'us1_1_3')!, content: 'Edited apparel text, long enough to be its own paragraph.', title: 'Apparel' };
    const e = deleteCustomEdit(st.tpl.fixed, builderEditState(st.customSections, st.sectionOverrides), { major: 1, id: copy.id });
    const back = handBackUnlocked(copy, { fields: st.fields, mediaMap: st.mediaMap, titles: st.sectionOverrides.titles })!;
    const deleted = save(d, { customSections: zipBuilderEdit(st.customSections, e, st.tpl.fixed), fields: back.fields, mediaMap: back.mediaMap, sectionOverrides: { ...st.sectionOverrides, numbers: e.numbers, titles: back.titles } });
    const ds = open(deleted);
    expect(removedItems(ds.tpl.fixed, ds.sectionOverrides.hidden, (id) => id).map((i) => i.id)).toEqual(['s1_1_3']);
    const res = restoreRemoved(
      { fixed: ds.tpl.fixed, customs: Object.values(ds.customSections).flat(), numberOverrides: ds.sectionOverrides.numbers, parentTitles: ds.tpl.parentHeadings },
      ds.sectionOverrides.hidden, ['s1_1_3']
    );
    const r = restoredEdit({ numbers: ds.sectionOverrides.numbers, hidden: ds.sectionOverrides.hidden }, res);
    const restored = save(deleted, { customSections: zipBuilderEdit(ds.customSections, r, ds.tpl.fixed), sectionOverrides: { ...ds.sectionOverrides, hidden: res.hidden, numbers: res.numberOverrides } });
    const h = html(restored);
    expect(outline(restored)).toContain('1.1.3 Apparel');
    expect(h).toContain('Edited apparel text');
    expect(h).toMatch(/Table 1-1/);
    expect(h).not.toContain('missing section reference');
  });
});

describe('Make movable and Not-printed repeats', () => {
  const withRepeat = (title: string, content: string) => {
    const d = book();
    const st = open(d);
    const e = addCustomShownEdit(st, { major: 1, contextNum: '1.1.3', level: 3, title, content });
    if ('refused' in e) throw new Error(e.refused);
    return save(d, { customSections: zipBuilderEdit(st.customSections, e, st.tpl.fixed), sectionOverrides: { ...st.sectionOverrides, numbers: e.numbers, hidden: e.hidden } });
  };
  const np = (d: SavedBook) => [...notPrintedCustomIds(open(d))];
  it.each([
    ['same title', 'Required Safety Apparel', TEXT('s1_1_3')],
    ['another title', 'Apparel (copy)', TEXT('s1_1_3')],
    ['other case and marks', 'Required Safety Apparel', TEXT('s1_1_3').toUpperCase().replace('LONG', '{b}long{/b}')],
  ])('a repeat with %s stays in the book and out of print, also after the copy is edited', (_n, title, content) => {
    const d = withRepeat(title, content);
    const [repeat] = np(d);
    expect(repeat).toBeTruthy();
    const after = madeMovable(d, 's1_1_3');
    expect(html(after)).toBe(html(d));
    expect(np(after)).toEqual([repeat]);
    expect(copies(after).find((c) => c.id === repeat)).toMatchObject({ title, content });
    const edited = save(after, {
      customSections: Object.fromEntries(Object.entries(open(after).customSections).map(([k, l]) => [k, l.map((c) => (c.id === 'us1_1_3' ? { ...c, content: 'New apparel text, long enough to be its own paragraph.' } : c))])),
    });
    expect(np(edited)).toEqual([repeat]);
  });
});

describe('Make movable refuses', () => {
  it('a major, a removed section, one already movable and an unknown id, each with a reason', () => {
    const d = book();
    const st = open(d);
    const why = (input: Open, id: string) => {
      const r = unlockTemplateSection(input, id, mk);
      return 'refused' in r ? r.refused : 'ok';
    };
    expect(why(st, 's1')).toMatch(/level-1/);
    expect(why({ ...st, sectionOverrides: { ...st.sectionOverrides, hidden: ['s1_1_3'] } }, 's1_1_3')).toMatch(/removed/);
    expect(why(open(madeMovable(d, 's1_1')), 's1_1_3')).toMatch(/movable already/);
    expect(why(st, 'nope')).toMatch(/not a template section/);
  });
});

describe('Deleting a made-movable parent copy with its movable subsections', () => {
  const tbl = (n: string) => ({ images: [], tables: [{ id: 't' + n, headers: ['H' + n, 'B'], rows: [['r' + n, '2']] }], alerts: [], pdfs: [], hmiPlates: [] }) as never;
  const tables = (d: SavedBook) => [...html(d).matchAll(/>(H\d+)</g)].map((m) => m[1]);
  const withTables = () => {
    const d = book();
    return { ...d, mediaMap: { s1_1_2: tbl('112'), s1_1_3: tbl('113') } } as SavedBook;
  };
  // Same steps as the builder: delete removes the subtree, then every deleted copy hands back.
  const deleteCopy = (d: SavedBook, id: string) => {
    const st = open(d);
    const e = deleteCustomEdit(st.tpl.fixed, builderEditState(st.customSections, st.sectionOverrides), { major: 1, id });
    const back = handBackDeletedUnlocked(Object.values(st.customSections).flat(), e.customs, { fields: st.fields, mediaMap: st.mediaMap, titles: st.sectionOverrides.titles });
    return save(d, { customSections: zipBuilderEdit(st.customSections, e, st.tpl.fixed), ...(back ? { fields: back.fields, mediaMap: back.mediaMap } : {}), sectionOverrides: { ...st.sectionOverrides, numbers: e.numbers, ...(back ? { titles: back.titles } : {}) } });
  };
  const restore = (d: SavedBook, ids: string[]) => {
    const st = open(d);
    const res = restoreRemoved(
      { fixed: st.tpl.fixed, customs: Object.values(st.customSections).flat(), numberOverrides: st.sectionOverrides.numbers, parentTitles: st.tpl.parentHeadings },
      st.sectionOverrides.hidden, ids
    );
    const e = restoredEdit({ numbers: st.sectionOverrides.numbers, hidden: st.sectionOverrides.hidden }, res);
    return save(d, { customSections: zipBuilderEdit(st.customSections, e, st.tpl.fixed), sectionOverrides: { ...st.sectionOverrides, hidden: res.hidden, numbers: res.numberOverrides } });
  };

  it('hands back the subsections\' tables and edited text, so Restore prints the base again', () => {
    const d = withTables();
    expect(tables(d)).toEqual(['H112', 'H113']);
    const u = madeMovable(d, 's1_1');
    const st = open(u);
    const edited = save(u, {
      customSections: Object.fromEntries(Object.entries(st.customSections).map(([k, l]) => [k, l.map((c) => (c.id === 'us1_1_2' ? { ...c, content: 'Edited child text, long enough to be its own paragraph.' } : c))])),
    });
    const deleted = deleteCopy(edited, 'us1_1');
    const ds = open(deleted);
    expect(Object.keys(ds.mediaMap).filter((k) => k.startsWith('u'))).toEqual([]);
    expect(ds.mediaMap.s1_1_2).toMatchObject({ tables: [{ id: 't112' }] });
    expect(ds.mediaMap.s1_1_3).toMatchObject({ tables: [{ id: 't113' }] });
    expect(ds.fields.s1_1_2).toBe('Edited child text, long enough to be its own paragraph.');
    const restored = restore(deleted, ['s1_1']);
    // The same round trip with nothing edited prints exactly the base.
    expect(html(restore(deleteCopy(u, 'us1_1'), ['s1_1']))).toBe(html(d));
    expect(tables(restored)).toEqual(['H112', 'H113']);
    expect(html(restored)).toContain('Edited child text');
    expect(outline(restored)).toEqual(outline(d));
  });

});
