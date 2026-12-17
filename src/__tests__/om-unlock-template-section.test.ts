// @vitest-environment node
// Make movable turns a template section into an added copy (unlockedFrom) so it moves and changes level like any
// added section. Print must not change until the copy is moved; Restore, cross-references, Not-printed repeats and
// table/figure numbers must keep working. Checked on the stock book of every builder.
import { describe, expect, it } from 'vitest';
import type { CustomSection } from '@/components/OmSectionInsert';
import { builderStateForBook, renderLoadedBook } from '@/lib/drafts-import/open-render';
import { addCustomShownEdit, changeLevelShownEdit, hideSectionsEdit, moveCustomEdit, builderEditState, deleteCustomEdit, zipBuilderEdit } from '@/lib/om-builder-edits';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { notPrintedCustomIds } from '@/lib/om-major-headings';
import { recordRemoved, recordRemovedUnder, removedItems, restoreRemoved, restoredEdit, withRemovedAfter, withRemovedUnder } from '@/lib/om-restore-removed';
import { getOmTemplate } from '@/lib/om-template';
import { deleteCustomSection, handBackUnlocked, restoreSections, unlockedTemplateIds, unlockTemplateSection, type BookEdit, type UnlockInput } from '@/lib/om-unlock-template-section';
import { PRINT_CASES, printBook, type PrintBook } from './fixtures/builder-print-cases';
import { printHeadings, loadedBook, type SavedBook } from './fixtures/number-surfaces';
import { atRevisionDate } from './fixtures/revision-date';
import { resolveXref, xrefCanvasSpot } from '@/lib/om-xref';
import { deleteSectionConfirmText } from '@/lib/om-change-level';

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

// The builder's delete of a made-movable copy, and its Restore removed.
const deleteCopy = (d: SavedBook, id: string) => {
  const st = open(d);
  const out = deleteCustomSection(st, 1, id);
  return save(d, { customSections: out.customSections, fields: out.fields, mediaMap: out.mediaMap, sectionOverrides: out.sectionOverrides });
};
const restore = (d: SavedBook, ids: string[]) => {
  const out = restoreSections(open(d), ids, mk);
  return save(d, { customSections: out.customSections, fields: out.fields, mediaMap: out.mediaMap, sectionOverrides: out.sectionOverrides });
};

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

describe('Deleting a made-movable copy keeps the sections the user added under it', () => {
  const MINE = 'My own safety notices, written by the user, long enough to be a paragraph.';
  const DEEP = 'My deep added section, level four, long enough to be a paragraph.';
  const tbl = (n: string) => ({ images: [], tables: [{ id: 't' + n, headers: ['H' + n, 'B'], rows: [['r' + n, '2']] }], alerts: [], pdfs: [], hmiPlates: [] }) as never;
  const base = (): SavedBook => ({ ...book(), fields: { ...book().fields, s3_2: TEXT('s3_2'), s3_2_1: TEXT('s3_2_1') } });
  const add = (d: SavedBook, contextNum: string, level: 2 | 3 | 4, title: string, content: string): SavedBook => {
    const st = open(d);
    const e = addCustomShownEdit(st, { major: parseInt(contextNum, 10), contextNum, level, title, content });
    if ('refused' in e) throw new Error(e.refused);
    return save(d, { customSections: zipBuilderEdit(st.customSections, e, st.tpl.fixed), sectionOverrides: { ...st.sectionOverrides, numbers: e.numbers, hidden: e.hidden } });
  };
  const hideTemplate = (d: SavedBook, id: string): SavedBook => {
    const st = open(d);
    const e = hideSectionsEdit(st.tpl, builderEditState(st.customSections, st.sectionOverrides), [id]);
    return save(d, { customSections: zipBuilderEdit(st.customSections, e, st.tpl.fixed), sectionOverrides: { ...st.sectionOverrides, numbers: e.numbers, hidden: e.hidden } });
  };
  const idOf = (d: SavedBook, f: (c: CustomSection) => boolean) => copies(d).find(f)?.id as string;
  const mine = (d: SavedBook, title: string) => copies(d).find((c) => c.title === title && !c.unlockedFrom);
  const numbersOk = (d: SavedBook) => {
    const nums = printHeadings(html(d)).map((h) => h.num).filter((n) => !n.endsWith('.0'));
    expect(new Set(nums).size).toBe(nums.length);
  };

  // VERT's VTMS book: the template Safety & Information Notifications removed and his own section put in its place,
  // plus an added copy of the Required Safety Apparel text that print leaves out as a repeat.
  const vtmsStyle = () => {
    let d = hideTemplate(base(), 's1_1_2');
    d = add(d, '1.1.1', 3, 'My Safety Notices', MINE);
    d = add(d, '1.1.3', 3, 'Required Safety Apparel', TEXT('s1_1_3'));
    return { ...d, mediaMap: { ...d.mediaMap, s1_1_3: tbl('113') } } as SavedBook;
  };

  it('VTMS style: the user\'s section, its text and the Not-printed repeat stay when the Purpose copy is deleted, and after Restore', () => {
    const d = vtmsStyle();
    const repeat = mine(d, 'Required Safety Apparel')!.id;
    expect(notPrintedCustomIds(open(d))).toEqual(new Set([repeat]));
    const u = madeMovable(d, 's1_1');
    expect(html(u)).toBe(html(d));
    const gone = deleteCopy(u, idOf(u, (c) => c.unlockedFrom === 's1_1'));
    expect(copies(gone).filter((c) => c.unlockedFrom)).toEqual([]);
    expect(mine(gone, 'My Safety Notices')).toMatchObject({ content: MINE });
    expect(mine(gone, 'Required Safety Apparel')).toMatchObject({ id: repeat, content: TEXT('s1_1_3') });
    expect(html(gone)).toContain(MINE);
    numbersOk(gone);
    const restored = restore(gone, ['s1_1']);
    expect(mine(restored, 'My Safety Notices')).toMatchObject({ content: MINE });
    expect(mine(restored, 'Required Safety Apparel')?.id).toBe(repeat);
    expect(html(restored)).toContain(MINE);
    expect(notPrintedCustomIds(open(restored))).toEqual(new Set([repeat]));
    expect(open(restored).mediaMap.s1_1_3).toMatchObject({ tables: [{ id: 't113' }] });
    expect(Object.keys(open(restored).mediaMap).filter((k) => k.startsWith('u'))).toEqual([]);
    numbersOk(restored);
  });

  it('VTMS style: deleting the copy is the same as deleting the template section for the user\'s sections', () => {
    const d = vtmsStyle();
    const viaCopy = deleteCopy(madeMovable(d, 's1_1'), idOf(madeMovable(d, 's1_1'), (c) => c.unlockedFrom === 's1_1'));
    const viaTemplate = hideTemplate(d, 's1_1');
    const own = (x: SavedBook) => copies(x).filter((c) => !c.unlockedFrom).map((c) => `${c.sectionNum} ${c.title}`);
    expect(own(viaCopy)).toEqual(own(viaTemplate));
    expect(outline(viaCopy)).toEqual(outline(viaTemplate));
  });

  it('level 4: an added section under a mid-level copy stays when the mid copy, or its parent copy, is deleted', () => {
    const d0 = base();
    const u = madeMovable(d0, 's3_2');
    const withDeep = add(u, copies(u).find((c) => c.unlockedFrom === 's3_2_1')!.sectionNum + '.1', 4, 'Deep Added', DEEP);
    expect(mine(withDeep, 'Deep Added')?.level).toBe(4);
    for (const [from, restoreIds] of [['s3_2_1', ['s3_2_1']], ['s3_2', ['s3_2']]] as const) {
      const gone = deleteCopy(withDeep, idOf(withDeep, (c) => c.unlockedFrom === from));
      expect(mine(gone, 'Deep Added'), from).toMatchObject({ content: DEEP });
      expect(html(gone), from).toContain(DEEP);
      numbersOk(gone);
      const restored = restore(gone, [...restoreIds]);
      expect(mine(restored, 'Deep Added'), from).toMatchObject({ content: DEEP });
      expect(html(restored), from).toContain(DEEP);
      numbersOk(restored);
    }
  });

  it('the delete confirm says the subsections stay', () => {
    expect(deleteSectionConfirmText('1.2', 'Purpose', 0, 4)).toBe('Delete section 1.2 "Purpose"? TOC and numbering will update. Its 4 subsections stay.');
    expect(deleteSectionConfirmText('1.2', 'Purpose', 0, 1)).toContain('Its subsection stays.');
    expect(deleteSectionConfirmText('1.2', 'Purpose', 3)).toBe('Delete section 1.2 "Purpose" and 3 subsections? TOC and numbering will update.');
  });

  // SG's repro: an added "Scope" moved above Purpose, so the book prints 1.1 Scope, 1.2 Purpose.
  const scopeAbovePurpose = () => {
    let b = add(base(), '1', 2, 'Scope', 'SCOPE TEXT long enough to be its own paragraph.');
    const scope = idOf(b, (c) => c.title === 'Scope');
    for (let i = 0; i < 6; i++) {
      const st = open(b);
      const e = moveCustomEdit(st.tpl.fixed, builderEditState(st.customSections, st.sectionOverrides), { id: scope, dir: -1 });
      if (!e) break;
      b = save(b, { customSections: zipBuilderEdit(st.customSections, e, st.tpl.fixed), sectionOverrides: { ...st.sectionOverrides, numbers: e.numbers, hidden: e.hidden } });
    }
    return b;
  };
  const major1 = (d: SavedBook) => outline(d).filter((h) => /^1\./.test(h));

  it('deleting a parent copy hides only that row: its subsections stay, with text, media and numbers, as after template Delete', () => {
    const d = { ...scopeAbovePurpose(), mediaMap: { s1_1_3: tbl('113') } } as SavedBook;
    const edited = { ...d, fields: { ...d.fields, s1_1_2: 'EDITED SUBSECTION TEXT, long enough to be a paragraph.' } };
    const u = madeMovable(edited, 's1_1');
    const gone = deleteCopy(u, idOf(u, (c) => c.unlockedFrom === 's1_1'));
    const template = hideTemplate(edited, 's1_1');
    expect(major1(gone)).toEqual(major1(template));
    expect(major1(gone)).toEqual(expect.arrayContaining(['1.1.1 Safety Information', '1.1.3 Required Safety Apparel']));
    expect(html(gone)).toContain('EDITED SUBSECTION TEXT');
    expect(html(gone)).toContain('>H113<');
    expect(copies(gone).filter((c) => c.unlockedFrom)).toEqual([]);
    expect(open(gone).sectionOverrides.hidden).toEqual(['s1_1']);
  });

  it('Restore puts a deleted parent copy back where it was, not at its template place', () => {
    const b = scopeAbovePurpose();
    expect(major1(b).slice(0, 2)).toEqual(['1.1 Scope', '1.2 Purpose']);
    const u = madeMovable(b, 's1_1');
    expect(html(u)).toBe(html(b));
    const gone = deleteCopy(u, idOf(u, (c) => c.unlockedFrom === 's1_1'));
    const restored = restore(gone, ['s1_1']);
    expect(major1(restored)).toEqual(major1(b));
    expect(html(restored)).toBe(html(b));
  });
});

// Restore removed puts back exactly what one Delete removed, at the place it was.
describe('Delete and Restore of made-movable copies', () => {
  const idOf = (d: SavedBook, from: string) => copies(d).find((c) => c.unlockedFrom === from)!.id;
  // An added "Scope" moved above Purpose, so the book prints 1.1 Scope, 1.2 Purpose.
  const scopeAbove = () => {
    const d = book();
    const st = open(d);
    const e = addCustomShownEdit(st, { major: 1, contextNum: '1', level: 2, title: 'Scope', content: 'SCOPE TEXT long enough to be its own paragraph.' });
    if ('refused' in e) throw new Error(e.refused);
    let b = save(d, { customSections: zipBuilderEdit(st.customSections, e, st.tpl.fixed), sectionOverrides: { ...st.sectionOverrides, numbers: e.numbers, hidden: e.hidden } });
    const scope = copies(b).find((c) => c.title === 'Scope')!.id;
    for (let i = 0; i < 6; i++) {
      const s2 = open(b);
      const m = moveCustomEdit(s2.tpl.fixed, builderEditState(s2.customSections, s2.sectionOverrides), { id: scope, dir: -1 });
      if (!m) break;
      b = save(b, { customSections: zipBuilderEdit(s2.customSections, m, s2.tpl.fixed), sectionOverrides: { ...s2.sectionOverrides, numbers: m.numbers, hidden: m.hidden } });
    }
    return b;
  };

  const withEdit = (b: PrintBook, out: BookEdit): PrintBook =>
    ({ ...b, customSections: out.customSections as never, fields: out.fields, mediaMap: out.mediaMap, sectionOverrides: out.sectionOverrides });
  const majorOf = (b: PrintBook, id: string) =>
    Number(Object.entries(b.customSections as Record<string, CustomSection[]>).find(([, l]) => l.some((c) => c.id === id))?.[0]);
  const deleteB = (b: PrintBook, id: string) => withEdit(b, deleteCustomSection(inputOf(b), majorOf(b, id), id));
  const restoreB = (b: PrintBook, ids: string[]) => withEdit(b, restoreSections(inputOf(b), ids, mk));
  // The builder's template Delete: hide the row and record where it was.
  const hideB = (b: PrintBook, ids: string[]): PrintBook => {
    const i = inputOf(b);
    const o = i.sectionOverrides;
    const st = builderEditState(i.customSections, o);
    const e = hideSectionsEdit(i.tpl, st, ids);
    const layout = { fixed: i.tpl.fixed, customs: st.customs, numberOverrides: st.numbers, parentTitles: i.tpl.parentHeadings };
    const next = withRemovedUnder(
      withRemovedAfter({ ...o, hidden: e.hidden, numbers: e.numbers }, recordRemoved(layout, o.hidden, e.hidden, o.removedAfter)),
      recordRemovedUnder(layout, o.hidden, e.hidden, o.removedUnder)
    );
    return { ...b, customSections: zipBuilderEdit(i.customSections, e, i.tpl.fixed) as never, sectionOverrides: next };
  };
  const heads = (b: PrintBook) => printHeadings(print(b)).map((h) => `${h.num} ${h.title}`);
  const copyOf = (b: PrintBook, from: string) => Object.values(b.customSections as Record<string, CustomSection[]>).flat().find((c) => c.unlockedFrom === from)!.id;

  it('the last template row under a synthesized parent heading: Delete + Restore keeps the heading (trt-ro-preset 1.3.3)', async () => {
    const b = await printBook(PRINT_CASES['trt-ro-preset']);
    const u = unlock(b, 's1_3_3');
    const back = restoreB(deleteB(u, copyOf(u, 's1_3_3')), ['s1_3_3']);
    expect(heads(back)).toContain('1.3 Safety Information');
    expect(print(back)).toBe(print(b));
    expect(print(back)).toBe(print(restoreB(hideB(b, ['s1_3_3']), ['s1_3_3'])));
  });

  it('a subsection copy under a moved parent copy comes back where it was, not under the section above or a second Purpose', async () => {
    const b = await printBook(PRINT_CASES['cp-vms-omm']);
    const u = unlock(b, 's1_1');
    for (const leaf of ['s1_1_1', 's1_1_2', 's1_1_3', 's1_1_4']) {
      const gone = deleteB(u, copyOf(u, leaf));
      expect(heads(gone), leaf).not.toEqual(heads(u));
      const back = restoreB(gone, [leaf]);
      expect(heads(back), leaf).toEqual(heads(u));
      expect(print(back), leaf).toBe(print(u));
      expect(print(back), leaf).toBe(print(b));
    }
  });

  it('a subsection copy comes back in place when the parent copy is not the first section of its major', async () => {
    const d = scopeAbove();
    const u = madeMovable(d, 's1_1');
    const leaf = idOf(u, 's1_1_3');
    expect(outline(u).filter((h) => /^1\.\d /.test(h)).slice(0, 2)).toEqual(['1.1 Scope', '1.2 Purpose']);
    const back = restore(deleteCopy(u, leaf), ['s1_1_3']);
    expect(outline(back)).toEqual(outline(u));
    expect(html(back)).toBe(html(u));
  });

  it('a subsection copy recorded after a Not-printed repeat comes back after it, in place', () => {
    // The user's added copy of the Required Safety Apparel text prints nowhere (a repeat) and sits between two subsections.
    const d0 = book();
    const st = open(d0);
    const e = addCustomShownEdit(st, { major: 1, contextNum: '1.1.3', level: 3, title: 'Required Safety Apparel', content: TEXT('s1_1_3') });
    if ('refused' in e) throw new Error(e.refused);
    const d = save(d0, { customSections: zipBuilderEdit(st.customSections, e, st.tpl.fixed), sectionOverrides: { ...st.sectionOverrides, numbers: e.numbers, hidden: e.hidden } });
    const repeat = copies(d).find((c) => c.title === 'Required Safety Apparel')!.id;
    expect(notPrintedCustomIds(open(d))).toEqual(new Set([repeat]));
    const u = madeMovable(d, 's1_1');
    expect(html(u)).toBe(html(d));
    for (const leaf of ['s1_1_3', 's1_1_4']) {
      const back = restore(deleteCopy(u, idOf(u, leaf)), [leaf]);
      expect(outline(back), leaf).toEqual(outline(u));
      expect(html(back), leaf).toBe(html(u));
      expect(copies(back).find((c) => c.id === repeat), leaf).toMatchObject({ sectionNum: copies(u).find((c) => c.id === repeat)!.sectionNum, level: 3 });
    }
  });

  // Template Delete of a row, recorded the way the builder records it.
  const templateDelete = (d: SavedBook, id: string) => {
    const st = open(d);
    const es = builderEditState(st.customSections, st.sectionOverrides);
    const e = hideSectionsEdit(st.tpl, es, [id]);
    const layout = { fixed: st.tpl.fixed, customs: es.customs, numberOverrides: es.numbers, parentTitles: st.tpl.parentHeadings };
    return save(d, {
      customSections: zipBuilderEdit(st.customSections, e, st.tpl.fixed),
      sectionOverrides: withRemovedUnder(
        withRemovedAfter({ ...st.sectionOverrides, hidden: e.hidden, numbers: e.numbers }, recordRemoved(layout, st.sectionOverrides.hidden, e.hidden, st.sectionOverrides.removedAfter)),
        recordRemovedUnder(layout, st.sectionOverrides.hidden, e.hidden, st.sectionOverrides.removedUnder)
      ),
    });
  };

  it('a subsection removed before its parent was made movable comes back in its old place, after the copy of the row before it', () => {
    const d = book();
    for (const leaf of ['s1_1_2', 's1_1_3', 's1_1_4']) {
      const back = restore(madeMovable(templateDelete(d, leaf), 's1_1'), [leaf]);
      expect(outline(back), leaf).toEqual(outline(d));
      expect(html(back), leaf).toBe(html(madeMovable(d, 's1_1')));
    }
  });

  it('a subsection whose recorded row before it is still removed comes back after the nearest row before that is live', () => {
    const d = book();
    const gone = madeMovable(templateDelete(templateDelete(d, 's1_1_3'), 's1_1_2'), 's1_1');
    const one = restore(gone, ['s1_1_3']);
    expect(outline(one)).toEqual(outline(madeMovable(templateDelete(d, 's1_1_2'), 's1_1')));
    const both = restore(one, ['s1_1_2']);
    expect(outline(both)).toEqual(outline(d));
  });

  it('Restore of a section brings back only what that Delete removed: a subsection removed earlier stays removed', async () => {
    const b = await printBook(PRINT_CASES['cp-vms-omm']);
    const earlier = hideB(b, ['s1_1_2']);
    const gone = hideB(earlier, ['s1_1']);
    const back = restoreB(gone, ['s1_1']);
    expect(heads(back)).toEqual(heads(earlier));
    expect(heads(b).some((h) => h.includes('Safety & Information Notifications'))).toBe(true);
    expect(heads(back).some((h) => h.includes('Safety & Information Notifications'))).toBe(false);
    expect(print(back)).toBe(print(earlier));
    // The same after Make movable: the copy comes back as the template row again.
    const viaCopy = restoreB(deleteB(unlock(earlier, 's1_1'), copyOf(unlock(earlier, 's1_1'), 's1_1')), ['s1_1']);
    expect(print(viaCopy)).toBe(print(earlier));
    // Restoring the removed subsection itself still works.
    expect(print(restoreB(back, ['s1_1_2']))).toBe(print(b));
  });

  it.each(CASES)('%s: Delete + Restore of every copy equals the base and template Delete + Restore', async (key) => {
    const b = await printBook(PRINT_CASES[key]);
    const base = print(b);
    for (const id of movable(b)) {
      const u = unlock(b, id);
      const viaCopy = restoreB(deleteB(u, copyOf(u, id)), [id]);
      expect(print(viaCopy), id).toBe(print(restoreB(hideB(b, [id]), [id])));
      expect(print(viaCopy), id).toBe(base);
    }
  }, 120000);

  it.each(CASES)('%s: Delete + Restore of each subsection copy under a moved parent copy puts it back where it was', async (key) => {
    const b = await printBook(PRINT_CASES[key]);
    const fixed = inputOf(b).tpl.fixed;
    const hidden = new Set(b.sectionOverrides?.hidden || []);
    for (const id of movable(b)) {
      const num = fixed.find(([fid]) => fid === id)![2] + '.';
      const kids = fixed.filter(([fid, , n]) => n.startsWith(num) && !hidden.has(fid)).map(([fid]) => fid);
      if (!kids.length) continue;
      const u = unlock(b, id);
      const want = print(u);
      for (const kid of kids) expect(print(restoreB(deleteB(u, copyOf(u, kid)), [kid])), `${id} > ${kid}`).toBe(want);
    }
  }, 240000);
});

