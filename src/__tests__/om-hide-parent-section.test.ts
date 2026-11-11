// @vitest-environment node
// Deleting the Warranty parent heading (canvas Delete on 1.7 / parent:1.7 / s1_7)
// must hide that heading and its template kids, and must leave a moved/copied
// custom section with the same title elsewhere untouched.
import { describe, expect, it } from 'vitest';
import { getOmTemplate } from '@/lib/om-template';
import { isParentBodyDuplicate } from '@/lib/om-section-numbering';
import { idsForSectionHide, isHiddenParentGroup } from '@/lib/om-hide-sections';
import { addCustomEdit, builderEditState, hideSectionsEdit, zipBuilderEdit } from '@/lib/om-builder-edits';
import { buildEffectiveToc, emptySectionOverrides } from '@/lib/om-section-overrides';
import { applyDraftToState, type LoadedDraft, type OmBuilderContext } from '@/lib/om-builder-model';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { removedItems, removedSectionCount, restoreRemoved } from '@/lib/om-restore-removed';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import type { CustomSection } from '@/components/OmSectionInsert';

const tpl = getOmTemplate('FB', {
  psTemplateId: 'ps-go-by',
  documentNumber: 'FB-9999997-OMM-REV0',
  docType: 'OMM',
} as never);

const MOVED_BODY = 'Moved copy body — must stay';

const FB_CTX = {
  projectType: 'FB',
  docType: 'OMM',
  psTemplateId: 'ps-go-by',
  documentNumber: 'FB-9999997-OMM-REV0',
  client: 'E2E',
  description: 'same-title',
} as OmBuilderContext;

function titleOf(id: string): string {
  const hit = tpl.fixed.find(([f]) => f === id);
  if (hit) return hit[3];
  const num = id.startsWith('parent:') ? id.slice(7) : id.replace(/^s/, '').replace(/_/g, '.');
  return tpl.parentHeadings[num] || id;
}

function printHtml(customs: Record<number, CustomSection[]>, hidden: string[], numbers: Record<string, string>) {
  return buildOmDocumentHtml({
    ctx: FB_CTX as never,
    cover: emptyCover(),
    revisionRows: defaultRevisionRows(FB_CTX as never),
    fields: Object.fromEntries(tpl.fixed.map(([id]) => [id, 'Body of ' + id])),
    fixed: tpl.fixed,
    customSections: customs as never,
    mediaMap: {},
    sectionOverrides: { ...emptySectionOverrides(), hidden, numbers },
  });
}


function bookWithMovedCopy() {
  const inserted = addCustomEdit(tpl.fixed, builderEditState({}, { numbers: {}, hidden: [] }), {
    major: 1,
    contextNum: '1.4',
    level: 2,
    title: 'Warranty (moved copy)',
    content: MOVED_BODY,
  });
  if ('refused' in inserted) throw new Error('insert refused');
  const customs = zipBuilderEdit({}, inserted, tpl.fixed);
  const copy = Object.values(customs)
    .flat()
    .find((s) => s.title === 'Warranty (moved copy)' && s.content === MOVED_BODY);
  if (!copy) throw new Error('moved copy missing after insert');
  return { customs, numbers: inserted.numbers, copy };
}

function hideParent(id: string) {
  const book = bookWithMovedCopy();
  const e = hideSectionsEdit(tpl, builderEditState(book.customs, { numbers: book.numbers, hidden: [] }), [id]);
  const nextCustoms = zipBuilderEdit(book.customs, e, tpl.fixed);
  const toc = buildEffectiveToc(
    tpl.officialToc,
    tpl.fixed,
    { ...emptySectionOverrides(), hidden: e.hidden, numbers: e.numbers },
    nextCustoms as never,
    tpl.parentHeadings
  );
  return { e, nextCustoms, toc, copy: book.copy };
}

describe('deleting a template parent heading (Warranty 1.7)', () => {
  it('idsForSectionHide expands s1_7 / parent:1.7 to the slot and template kids, not customs or other leaves', () => {
    for (const id of ['s1_7', 'parent:1.7'] as const) {
      const ids = idsForSectionHide(tpl.fixed, id);
      expect(ids).toEqual(expect.arrayContaining(['s1_7', 'parent:1.7', 's1_7_1', 's1_7_2']));
      expect(ids).not.toContain('c-warranty-copy');
      expect(ids).not.toContain('s1_6');
    }
    expect(idsForSectionHide(tpl.fixed, 's1_7_1')).toEqual(['s1_7_1']);
  });

  it.each(['s1_7', 'parent:1.7'])(
    'hideSectionsEdit(%s) drops 1.7 from the TOC and leaves the moved copy',
    (id) => {
      const { e, nextCustoms, toc, copy } = hideParent(id);
      expect(e.hidden).toEqual(expect.arrayContaining(['s1_7', 'parent:1.7', 's1_7_1', 's1_7_2']));
      const kept = Object.values(nextCustoms)
        .flat()
        .find((s) => s.id === copy.id) as CustomSection | undefined;
      expect(kept).toMatchObject({
        id: copy.id,
        title: 'Warranty (moved copy)',
        content: MOVED_BODY,
      });
      const warrantyHeading = toc.filter((r) => r.title === 'Warranty and Limitations');
      expect(warrantyHeading).toEqual([]);
      const movedRow = toc.filter((r) => r.id === copy.id || r.title === 'Warranty (moved copy)');
      expect(movedRow.map((r) => r.id)).toEqual([copy.id]);
      expect(toc.some((r) => r.id === 'parent:1.7' || r.id === 's1_7' || r.id === 's1_7_1' || r.id === 's1_7_2')).toBe(
        false
      );
    }
  );


  it('does not delete or rewrite a custom that reuses the Warranty title', () => {
    const inserted = addCustomEdit(tpl.fixed, builderEditState({}, { numbers: {}, hidden: [] }), {
      major: 1,
      contextNum: '1.4',
      level: 2,
      title: 'Warranty and Limitations',
      content: MOVED_BODY,
    });
    if ('refused' in inserted) throw new Error('insert refused');
    const customs = zipBuilderEdit({}, inserted, tpl.fixed);
    const copy = Object.values(customs)
      .flat()
      .find((s) => s.title === 'Warranty and Limitations' && s.content === MOVED_BODY);
    if (!copy) throw new Error('same-title copy missing');
    const e = hideSectionsEdit(tpl, builderEditState(customs, { numbers: inserted.numbers, hidden: [] }), ['s1_7']);
    expect(e.hidden).toEqual(expect.arrayContaining(['s1_7', 'parent:1.7', 's1_7_1', 's1_7_2']));
    expect(e.hidden).not.toContain(copy.id);
    const kept = Object.values(zipBuilderEdit(customs, e, tpl.fixed))
      .flat()
      .find((s) => s.id === copy.id);
    expect(kept).toMatchObject({ id: copy.id, title: 'Warranty and Limitations', content: MOVED_BODY });
  });


  it.each([
    ['FB', { psTemplateId: 'ps-go-by', documentNumber: 'FB-9999997-OMM-REV0', docType: 'OMM' }],
    ['PS', { psTemplateId: 'ps-go-by', documentNumber: 'PS-9999997-OMM-REV0', docType: 'OMM' }],
    ['TRT', { wetTemplateId: 'ro-template', documentNumber: 'TRT-9999997-OMM-REV0', docType: 'OMM' }],
  ] as const)('hideSectionsEdit(s1_7) is the same on %s (shared path, no book-type branch)', (projectType, opts) => {
    const other = getOmTemplate(projectType, opts as never);
    const inserted = addCustomEdit(other.fixed, builderEditState({}, { numbers: {}, hidden: [] }), {
      major: 1,
      contextNum: '1.4',
      level: 2,
      title: 'Warranty (moved copy)',
      content: MOVED_BODY,
    });
    if ('refused' in inserted) throw new Error('insert refused');
    const customs = zipBuilderEdit({}, inserted, other.fixed);
    const copy = Object.values(customs)
      .flat()
      .find((s) => s.title === 'Warranty (moved copy)');
    if (!copy) throw new Error('moved copy missing');
    const e = hideSectionsEdit(other, builderEditState(customs, { numbers: inserted.numbers, hidden: [] }), ['s1_7']);
    expect(e.hidden).toEqual(expect.arrayContaining(['s1_7', 'parent:1.7', 's1_7_1', 's1_7_2']));
    expect(e.hidden).not.toContain(copy.id);
    const kept = Object.values(zipBuilderEdit(customs, e, other.fixed))
      .flat()
      .find((s) => s.id === copy.id);
    expect(kept).toMatchObject({ id: copy.id, title: 'Warranty (moved copy)', content: MOVED_BODY });
    const toc = buildEffectiveToc(
      other.officialToc,
      other.fixed,
      { ...emptySectionOverrides(), hidden: e.hidden, numbers: e.numbers },
      zipBuilderEdit(customs, e, other.fixed) as never,
      other.parentHeadings
    );
    expect(toc.some((r) => r.title === 'Warranty and Limitations' || r.id === 'parent:1.7' || r.id === 's1_7_1')).toBe(
      false
    );
    expect(toc.some((r) => r.id === copy.id || r.title === 'Warranty (moved copy)')).toBe(true);
  });

  it('isHiddenParentGroup is true for either stored parent id so the canvas can drop the leftover group', () => {
    expect(isHiddenParentGroup('1.7', ['s1_7'])).toBe(true);
    expect(isHiddenParentGroup('1.7', ['parent:1.7'])).toBe(true);
    expect(isHiddenParentGroup('1.7', ['s1_7_1'])).toBe(false);
  });

  it("a level-2 custom at 1.5 titled exactly 'Warranty and Limitations' is not the 1.7 parent body", () => {
    expect(
      isParentBodyDuplicate(
        { id: 'c-moved', sectionNum: '1.5', title: 'Warranty and Limitations', level: 2 },
        tpl.parentHeadings
      )
    ).toBe(false);
    expect(
      isParentBodyDuplicate(
        { id: 'c-parent-body', sectionNum: '1.7', title: 'Warranty and Limitations', level: 2 },
        tpl.parentHeadings
      )
    ).toBe(true);
    expect(
      isParentBodyDuplicate(
        { id: 'c-shown', sectionNum: '1.8', title: 'Warranty and Limitations', level: 2 },
        tpl.parentHeadings,
        { '1.7': '1.8' }
      )
    ).toBe(true);
    expect(
      isParentBodyDuplicate(
        { id: 'c-shown-elsewhere', sectionNum: '1.5', title: 'Warranty and Limitations', level: 2 },
        tpl.parentHeadings,
        { '1.7': '1.8' }
      )
    ).toBe(false);
  });

  it("hide + reopen keeps a 1.5 custom titled exactly 'Warranty and Limitations' and does not absorb it into s1_7", () => {
    const inserted = addCustomEdit(tpl.fixed, builderEditState({}, { numbers: {}, hidden: [] }), {
      major: 1,
      contextNum: '1.4',
      level: 2,
      title: 'Warranty and Limitations',
      content: MOVED_BODY,
    });
    if ('refused' in inserted) throw new Error('insert refused');
    const customs = zipBuilderEdit({}, inserted, tpl.fixed);
    const copy = Object.values(customs)
      .flat()
      .find((s) => s.title === 'Warranty and Limitations' && s.content === MOVED_BODY);
    if (!copy) throw new Error('moved copy missing');
    expect(copy.sectionNum).toMatch(/^1\./);
    expect(copy.sectionNum).not.toBe('1.7');

    const e = hideSectionsEdit(tpl, builderEditState(customs, { numbers: inserted.numbers, hidden: [] }), ['s1_7']);
    expect(e.hidden).toEqual(expect.arrayContaining(['s1_7', 'parent:1.7', 's1_7_1', 's1_7_2']));
    expect(e.hidden).not.toContain(copy.id);
    const afterHide = zipBuilderEdit(customs, e, tpl.fixed);
    const kept = Object.values(afterHide)
      .flat()
      .find((s) => s.id === copy.id);
    expect(kept).toMatchObject({ id: copy.id, title: 'Warranty and Limitations', content: MOVED_BODY });

    const ctx = {
      projectType: 'FB',
      docType: 'OMM',
      psTemplateId: 'ps-go-by',
      documentNumber: 'FB-9999997-OMM-REV0',
      client: 'E2E',
      description: 'same-title',
    } as OmBuilderContext;
    let openedCustoms: Record<number, CustomSection[]> = {};
    let openedFields: Record<string, string> = {};
    applyDraftToState(
      ctx,
      {
        fields: { s1: 'intro' },
        customSections: afterHide,
        sectionOverrides: { ...emptySectionOverrides(), hidden: e.hidden, numbers: e.numbers },
        mediaMap: {},
        cover: emptyCover(),
        revisionRows: [{ rev: '0', date: '2026-01-01', description: 'seed', by: 'test' }],
        ctx,
      } as unknown as LoadedDraft,
      {
        setFields: (v) => {
          openedFields = v;
        },
        setMediaMap: () => {},
        setCustomSections: (v) => {
          openedCustoms = v;
        },
        setCover: () => {},
        setRevisionRows: () => {},
        setCtx: () => {},
        setSectionOverrides: () => {},
      }
    );
    const afterOpen = Object.values(openedCustoms)
      .flat()
      .find((s) => s.id === copy.id);
    expect(afterOpen).toMatchObject({ id: copy.id, title: 'Warranty and Limitations', content: MOVED_BODY });
    expect((openedFields['s1_7'] || '').trim()).not.toBe(MOVED_BODY);
  });


  it('hide then restore via the single 1.7 list row brings heading + kids back on canvas, print, and nav; Restore all still works', () => {
    const inserted = addCustomEdit(tpl.fixed, builderEditState({}, { numbers: {}, hidden: [] }), {
      major: 1,
      contextNum: '1.4',
      level: 2,
      title: 'Warranty and Limitations',
      content: MOVED_BODY,
    });
    if ('refused' in inserted) throw new Error('insert refused');
    const customs = zipBuilderEdit({}, inserted, tpl.fixed);
    const copy = Object.values(customs)
      .flat()
      .find((s) => s.title === 'Warranty and Limitations' && s.content === MOVED_BODY);
    if (!copy) throw new Error('same-title copy missing');

    const e = hideSectionsEdit(tpl, builderEditState(customs, { numbers: inserted.numbers, hidden: [] }), ['s1_7']);
    expect(e.hidden).toEqual(expect.arrayContaining(['s1_7', 'parent:1.7', 's1_7_1', 's1_7_2']));
    expect(e.hidden).not.toContain(copy.id);
    expect(isHiddenParentGroup('1.7', e.hidden)).toBe(true);

    const list = removedItems(tpl.fixed, e.hidden, titleOf);
    const warrantyRows = list.filter((i) => i.num === '1.7');
    expect(warrantyRows).toHaveLength(1);
    expect(warrantyRows[0]).toMatchObject({ num: '1.7', title: 'Warranty and Limitations' });
    expect(new Set(list.map((i) => i.num)).size).toBe(list.length);

    const layout = {
      fixed: tpl.fixed,
      customs: Object.values(zipBuilderEdit(customs, e, tpl.fixed)).flat(),
      numberOverrides: e.numbers,
      parentTitles: tpl.parentHeadings,
    };
    const viaRow = restoreRemoved(layout, e.hidden, [warrantyRows[0].id]);
    expect(viaRow.hidden).not.toEqual(expect.arrayContaining(['s1_7', 'parent:1.7', 's1_7_1', 's1_7_2']));
    expect(viaRow.hidden).not.toContain(copy.id);
    expect(isHiddenParentGroup('1.7', viaRow.hidden)).toBe(false);

    const restoredCustoms = zipBuilderEdit(customs, { ...e, hidden: viaRow.hidden, numbers: viaRow.numberOverrides, customs: viaRow.customs }, tpl.fixed);
    const kept = Object.values(restoredCustoms)
      .flat()
      .find((s) => s.id === copy.id);
    expect(kept).toMatchObject({ id: copy.id, title: 'Warranty and Limitations', content: MOVED_BODY });

    const toc = buildEffectiveToc(
      tpl.officialToc,
      tpl.fixed,
      { ...emptySectionOverrides(), hidden: viaRow.hidden, numbers: viaRow.numberOverrides },
      restoredCustoms as never,
      tpl.parentHeadings
    );
    expect(toc.some((r) => r.id === copy.id && r.title === 'Warranty and Limitations')).toBe(true);
    expect(toc.some((r) => (r.id === 'parent:1.7' || r.id === 's1_7') && r.title === 'Warranty and Limitations')).toBe(true);
    expect(toc.some((r) => r.id === 's1_7_1' || /Limitation of Liability/i.test(r.title))).toBe(true);
    expect(toc.some((r) => r.id === 's1_7_2' || /Exclusions/i.test(r.title))).toBe(true);

    const html = printHtml(restoredCustoms, viaRow.hidden, viaRow.numberOverrides);
    expect(html).toMatch(/Section\s+1\.\d+\s+Warranty and Limitations/);
    expect(html).toMatch(/Limitation of Liability/);
    expect(html).toMatch(/Exclusions/);
    expect(html).toContain(MOVED_BODY);

    const viaAll = restoreRemoved(
      layout,
      e.hidden,
      list.filter((i) => !i.heading).map((i) => i.id)
    );
    expect(isHiddenParentGroup('1.7', viaAll.hidden)).toBe(false);
    expect(viaAll.hidden).not.toEqual(expect.arrayContaining(['s1_7', 'parent:1.7', 's1_7_1', 's1_7_2']));
    const allToc = buildEffectiveToc(
      tpl.officialToc,
      tpl.fixed,
      { ...emptySectionOverrides(), hidden: viaAll.hidden, numbers: viaAll.numberOverrides },
      zipBuilderEdit(customs, { ...e, hidden: viaAll.hidden, numbers: viaAll.numberOverrides, customs: viaAll.customs }, tpl.fixed) as never,
      tpl.parentHeadings
    );
    expect(allToc.some((r) => r.id === 'parent:1.7' || r.id === 's1_7')).toBe(true);
    expect(allToc.some((r) => r.id === 's1_7_1')).toBe(true);
    expect(allToc.some((r) => r.id === copy.id)).toBe(true);
  });


  it('removed counts match main: a parent heading with kids counts the sections once (aliases do not inflate "N removed.")', () => {
    const kids13 = tpl.fixed.filter(([, , n]) => n.startsWith('1.3.')).map(([id]) => id);
    expect(kids13.length).toBeGreaterThan(0);
    const list13 = removedItems(tpl.fixed, kids13, titleOf);
    expect(list13.filter((i) => i.heading).map((i) => i.id)).toEqual(['parent:1.3']);
    expect(list13.filter((i) => !i.heading).map((i) => i.id)).toEqual(kids13);
    // Main: Restore removed (n) and "n removed." are both the section count (kids), not hidden ids plus a heading.
    expect(list13.filter((i) => !i.heading).length).toBe(kids13.length);
    expect(removedSectionCount(tpl.fixed, kids13)).toBe(kids13.length);

    const inserted = addCustomEdit(tpl.fixed, builderEditState({}, { numbers: {}, hidden: [] }), {
      major: 1,
      contextNum: '1.4',
      level: 2,
      title: 'Warranty and Limitations',
      content: MOVED_BODY,
    });
    if ('refused' in inserted) throw new Error('insert refused');
    const customs = zipBuilderEdit({}, inserted, tpl.fixed);
    const e = hideSectionsEdit(tpl, builderEditState(customs, { numbers: inserted.numbers, hidden: [] }), ['s1_7']);
    expect(e.hidden).toEqual(expect.arrayContaining(['s1_7', 'parent:1.7', 's1_7_1', 's1_7_2']));
    const list17 = removedItems(tpl.fixed, e.hidden, titleOf);
    expect(list17.filter((i) => i.num === '1.7')).toHaveLength(1);
    expect(list17.filter((i) => !i.heading).map((i) => i.id).sort()).toEqual(['s1_7_1', 's1_7_2']);
    expect(removedSectionCount(tpl.fixed, e.hidden)).toBe(2);
  });

});
