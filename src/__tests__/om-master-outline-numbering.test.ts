// @vitest-environment jsdom
/**
 * The PS master's saved outline stores gapped, interleaved numbers (Installation subs as 3.1, 3.3 …). Every surface
 * numbers it by position: the subs print under their own chapter (s2_1 is 2.1, Nanofiltration 3.2.2), table and figure
 * captions follow the chapter they sit in, and opening never rewrites the stored map.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { builderStateForBook } from '@/lib/drafts-import/open-render';
import { editorHeadings, loadedBook, positionErrors, printHtml, printedNumbers, tocHeadings, type SavedBook } from './fixtures/number-surfaces';
import { buildDocumentTableCaptions, buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { getOmTemplate } from '@/lib/om-template';
import { displayDensifiedFromState } from '@/lib/om-major-headings';
import { buildEffectiveToc } from '@/lib/om-section-overrides';
import { listXrefTargets } from '@/lib/om-xref';
import { checkBook } from '@/lib/om-issue-check';
import type { CustomSection } from '@/components/OmSectionInsert';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const dir = join(__dirname, 'fixtures', 'saved-number-map');
const fx = JSON.parse(readFileSync(join(dir, 'ps-master-outline.json'), 'utf8')) as {
  ctx: Record<string, unknown> & { sectionOverrides: { hidden: string[]; numbers: Record<string, string> }; documentNumber: string; projectType: string };
  customSections: Record<string, CustomSection[]>;
};
const NANO = 'c17925181726510026';
const GIF = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

function customs(): Record<number, CustomSection[]> {
  const out: Record<number, CustomSection[]> = {};
  for (const [k, list] of Object.entries(fx.customSections)) {
    out[Number(k)] = list.map((s) => ({ ...s, content: s.content || '' }));
  }
  return out;
}

function mediaMap() {
  const media = (tables: { id: string }[] = [], images: { id: string; caption: string }[] = []) => ({
    images: images.map((img) => ({ ...img, dataUrl: GIF })),
    tables: tables.map((t) => ({ id: t.id, title: t.id, headers: ['A'], rows: [['x']], variant: 'grid' as const })),
    alerts: [] as [],
  });
  return {
    s2_1: media([{ id: 't-s2_1' }], [{ id: 'f-s2_1', caption: 'Location figure' }]),
    c17925181726510011: media([], [{ id: 'f-sys', caption: 'System figure' }]),
    s5_1: media([{ id: 't-9a' }], [{ id: 'f-s5_1', caption: 'Maint figure' }]),
    c17925181726510059: media([{ id: 't-9b' }]),
    c17925181726510060: media([{ id: 't-9c' }]),
    c17925181726510061: media([{ id: 't-9d' }]),
    [NANO]: media([], [{ id: 'f-nano', caption: 'Nano figure' }]),
    s4_1: media([{ id: 't-s4_1' }]),
  };
}

function book(): SavedBook {
  return {
    documentNumber: fx.ctx.documentNumber,
    ctx: fx.ctx,
    customSections: customs() as unknown as SavedBook['customSections'],
    fields: { s2_1: 'ABC placeholder in Location.' },
    mediaMap: mediaMap() as unknown as SavedBook['mediaMap'],
    sectionOverrides: fx.ctx.sectionOverrides,
  };
}

function printOf(d: SavedBook) {
  const headingIds = new Map<string, string[]>();
  const html = buildOmDocumentHtml({
    ctx: d.ctx as never,
    cover: emptyCover(),
    revisionRows: defaultRevisionRows(d.ctx as never),
    fields: (d.fields || {}) as never,
    fixed: getOmTemplate(String(d.ctx.projectType), d.ctx as never).fixed,
    customSections: d.customSections as never,
    mediaMap: d.mediaMap as never,
    sectionOverrides: fx.ctx.sectionOverrides as never,
    headingIds,
  });
  const idList: string[] = [];
  const seen = new Set<string>();
  const ordered: { sec: string; title: string }[] = [];
  const headRe = /data-sec="([^"]+)"[^>]*>[\s\S]*?Section\s+[\d.]+\s+([^<]*)</g;
  let m: RegExpExecArray | null;
  while ((m = headRe.exec(html))) {
    const sec = m[1];
    ordered.push({ sec, title: m[2].replace(/\s+/g, ' ').trim() });
    if (!seen.has(sec)) {
      seen.add(sec);
      for (const id of headingIds.get(sec) || []) idList.push(id);
    }
  }
  const figures = [...html.matchAll(/Figure\s*[-–—]\s*(\d+)\s*([^<]*)/g)].map((hit) => `Figure – ${hit[1]} ${hit[2].trim()}`);
  return { html, idList, ordered, figures };
}

describe('gapped master outline shows position numbers on every surface', () => {
  const d = book();
  const tpl = getOmTemplate(String(fx.ctx.projectType), fx.ctx as never);
  const hidden = new Set(fx.ctx.sectionOverrides.hidden);

  it('print headings, table captions and figure captions follow position', () => {
    const printed = printOf(d);
    const nums = printed.ordered.map((h) => ({ num: h.sec, title: h.title }));
    expect(positionErrors(nums)).toEqual([]);
    const chapters = nums.filter((h) => !h.num.includes('.')).map((h) => Number(h.num));
    expect(chapters).toEqual(chapters.map((_, i) => i + 1));
    const caps = buildDocumentTableCaptions({
      ctx: d.ctx as never,
      fields: d.fields as never,
      fixed: tpl.fixed,
      customSections: d.customSections as never,
      mediaMap: d.mediaMap as never,
      sectionOverrides: fx.ctx.sectionOverrides as never,
    });
    // A table is numbered by the chapter it prints in, then 1, 2, 3 … within it.
    const byChapter = new Map<string, number[]>();
    for (const cap of caps.values()) {
      const hit = /^Table (\d+)-(\d+)\b/.exec(cap);
      expect(hit).toBeTruthy();
      byChapter.set(hit![1], [...(byChapter.get(hit![1]) || []), Number(hit![2])]);
    }
    for (const [chapter, list] of byChapter) {
      expect(chapters).toContain(Number(chapter));
      expect(list).toEqual(list.map((_, i) => i + 1));
    }
    const nums2 = printedNumbers(d);
    const chapterOf = (id: string) => (nums2.get(id) || '').split('.')[0];
    for (const key of caps.keys()) {
      const id = key.split('::')[0];
      expect(caps.get(key)).toMatch(new RegExp(`^Table ${chapterOf(id)}-`));
    }
    expect(printed.figures.map((f) => Number(/Figure – (\d+)/.exec(f)?.[1]))).toEqual([1, 2, 3, 4]);
    expect(nums2.get('s2_1')).toBe('2.1');
    expect(nums2.get(NANO)).toBe('3.2.2');
    for (const id of hidden) expect(nums2.has(id)).toBe(false);
  });

  it('editor badges, TOC, Pages list and the xref picker show the same numbers', async () => {
    const editor = await editorHeadings(d);
    const editorNum = new Map(editor.filter((h) => h.id).map((h) => [h.id as string, h.num]));
    expect(editorNum.get('s2_1')).toBe('2.1');
    expect(editorNum.get(NANO)).toBe('3.2.2');
    for (const id of hidden) expect(editorNum.has(id)).toBe(false);

    const dens = displayDensifiedFromState({
      tpl,
      customSections: d.customSections as never,
      sectionOverrides: fx.ctx.sectionOverrides as never,
    });
    const toc = buildEffectiveToc(
      tpl.officialToc,
      tpl.fixed,
      { ...fx.ctx.sectionOverrides, numbers: dens.numbers } as never,
      dens.customSections
    );
    const tocById = new Map(toc.filter((e) => e.id).map((e) => [e.id as string, String(e.num).replace(/\.0$/, '')]));
    expect(tocById.get('s2_1')).toBe('2.1');
    expect(tocById.get(NANO)).toBe('3.2.2');
    for (const id of hidden) expect(tocById.has(id)).toBe(false);

    const html = printHtml(d);
    const tocNums = new Set(tocHeadings(html).map((h) => h.num));
    expect(tocNums.has('2.1')).toBe(true);
    expect(tocNums.has('3.2.2')).toBe(true);
    expect(tocNums.has('3.4.2')).toBe(false);

    const targets = listXrefTargets({
      fixed: tpl.fixed,
      customSections: d.customSections as never,
      overrides: fx.ctx.sectionOverrides as never,
      parentHeadings: tpl.parentHeadings,
    });
    expect(targets.find((t) => t.id === 's2_1')?.num.replace(/\.0$/, '')).toBe('2.1');
    expect(targets.find((t) => t.id === NANO)?.num.replace(/\.0$/, '')).toBe('3.2.2');
    for (const id of hidden) expect(targets.some((t) => t.id === id)).toBe(false);
  });

  it('issue check names the shown number, and open does not rewrite the stored map', () => {
    const findings = checkBook({
      documentNumber: fx.ctx.documentNumber,
      ctx: fx.ctx,
      fields: { s2_1: 'See XX before issuing.' },
      customSections: customs(),
      mediaMap: {},
      sectionOverrides: fx.ctx.sectionOverrides,
    } as never);
    const hit = findings.find((f) => f.target === 's2_1' && f.kind === 'placeholder');
    expect(hit?.where).toContain('2.1');
    expect(hit?.where).not.toContain('3.1');
    const opened = builderStateForBook(loadedBook(book()) as never, fx.ctx.documentNumber);
    expect(opened.sectionOverrides.numbers.s2_1).toBe('3.1');
    expect(opened.sectionOverrides.numbers).toEqual(fx.ctx.sectionOverrides.numbers);
  });
});
