// @vitest-environment node
// Demoting a level-1 major (with subsections, landscape, tables) under the major above it, on the RO
// template whose stored numbers have gaps (9, 11, 13 shown as 5, 6, 7). Planned in shown numbers.
import { describe, expect, it } from 'vitest';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { applyDraftToState, type LoadedDraft, type OmBuilderContext } from '@/lib/om-builder-model';
import { changeLevelShownEdit, zipBuilderEdit } from '@/lib/om-builder-edits';
import { displayDensifiedFromState } from '@/lib/om-major-headings';
import { emptyCover } from '@/lib/om-front-matter';
import { roTemplateDraft } from '@/lib/om-ro-template';
import { getOmTemplate } from '@/lib/om-template';
import snap from '@/lib/om-presets/wet-ro-template.json';
import type { SectionOverrides } from '@/lib/om-section-overrides';
import type { CustomSection } from '@/components/OmSectionInsert';

type Buckets = Record<number, CustomSection[]>;
type Book = { customs: Buckets; ov: SectionOverrides; fields: Record<string, string> };
const CTX = { projectType: 'TRT', docType: 'OMM', wetTemplateId: 'ro-template', documentNumber: 'MCI-TRT-9999997-OMM-REV0' };
const OPEN = { ...CTX, client: 'E2E', description: 'demote', projectNumber: '9999997', revision: '0', revisionLabel: '', docTypeName: '' } as unknown as OmBuilderContext;
const tpl = getOmTemplate('TRT', { wetTemplateId: CTX.wetTemplateId, documentNumber: CTX.documentNumber, docType: 'OMM' } as Parameters<typeof getOmTemplate>[1]);

function open(draft: Record<string, unknown>): Book {
  const out: Partial<Book> = {};
  applyDraftToState(OPEN, draft as unknown as LoadedDraft, {
    setFields: (v: Record<string, string>) => (out.fields = v),
    setMediaMap: () => {}, setCover: () => {}, setRevisionRows: () => {}, setCtx: () => {},
    setCustomSections: (v: Buckets) => (out.customs = v),
    setSectionOverrides: (v: SectionOverrides) => (out.ov = v),
  } as unknown as Parameters<typeof applyDraftToState>[2]);
  return out as Book;
}
const fresh = () => open(roTemplateDraft(CTX.documentNumber, CTX, snap as unknown as Parameters<typeof roTemplateDraft>[2]));
const reopen = (b: Book) => open(JSON.parse(JSON.stringify({ ...roTemplateDraft(CTX.documentNumber, CTX, snap as never), fields: b.fields, customSections: b.customs, sectionOverrides: b.ov })));
const flat = (b: Book) => Object.values(b.customs).flat();
const find = (b: Book, title: string) => flat(b).find((s) => s.title === title)!;
const bucketOf = (b: Book, id: string) => Number(Object.entries(b.customs).find(([, l]) => l.some((s) => s.id === id))![0]);
const shown = (b: Book) => displayDensifiedFromState({ tpl, customSections: b.customs, sectionOverrides: b.ov });

function demote(b: Book, title: string, level: 1 | 2 | 3 | 4 = 2): { book: Book; refused?: string; placed?: string } {
  const id = find(b, title).id;
  const e = changeLevelShownEdit({ tpl, customSections: b.customs, sectionOverrides: b.ov }, { major: bucketOf(b, id), id, level });
  if (!e) throw new Error('no edit');
  if ('refused' in e) return { book: b, refused: e.refused };
  const customs = zipBuilderEdit(b.customs, e, tpl.fixed);
  return { book: { ...b, customs, ov: { ...b.ov, numbers: e.numbers } }, placed: e.placedNum };
}

const html = (b: Book) =>
  buildOmDocumentHtml({ ctx: CTX, cover: emptyCover(), revisionRows: [], fields: b.fields, fixed: tpl.fixed, customSections: b.customs, mediaMap: {}, sectionOverrides: b.ov } as unknown as Parameters<typeof buildOmDocumentHtml>[0]);

const strip = (x: string) => x.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
// Heading numbers in the contents list and in the body, in print order.
function numbers(b: Book) {
  const h = html(b);
  const k = h.indexOf('<div class="om-body"');
  const toc = [...h.slice(0, k).matchAll(/class="toc-num"[^>]*>([^<]*)</g)].map((m) => m[1].trim().replace(/\.0$/, ''));
  const body = [...h.slice(k).matchAll(/<h([234])\b[^>]*>([\s\S]*?)<\/h\1>/g)].map((m) => strip(m[2]).replace(/^Section /, '').split(' ')[0].replace(/\.0$/, ''));
  return { toc, body, h };
}
const landscapeBlock = (h: string) => h.slice(h.indexOf('<div class="om-landscape"'));
const withLandscape = (b: Book, title: string): Book => ({ ...b, ov: { ...b.ov, landscape: [find(b, title).id] } });
const row = (b: Book, title: string) => { const s = shown(b).customs.find((x) => x.title === title)!; return `${s.sectionNum} L${s.level}`; };

describe('demoting a level-1 major with subsections', () => {
  it('Troubleshooting Guide (two subsections, landscape) goes under General Maintenance as 5.14 with them as 5.14.1 and 5.14.2', () => {
    const b0 = withLandscape(fresh(), 'Troubleshooting Guide');
    expect(row(b0, 'Troubleshooting Guide')).toBe('6 L1');
    expect(row(b0, 'Instrumentation and Sensors Maintenance')).toBe('5.5 L2');
    const before = flat(b0).map((s) => [s.id, s.title, s.content]);
    const r = demote(b0, 'Troubleshooting Guide');
    expect(r.refused).toBeUndefined();
    expect(r.placed).toBe('5.14');
    for (const book of [r.book, reopen(r.book)]) {
      expect(row(book, 'Troubleshooting Guide')).toBe('5.14 L2');
      expect(row(book, 'Instrumentation')).toBe('5.14.1 L3'); // the O&M's own Instrumentation (a former 6.1)
      expect(row(book, 'O-Ring Leakage')).toBe('5.14.2 L3');
      expect(row(book, 'Pumps and Motors')).toBe('6 L1'); // later majors close the gap
      expect(row(book, 'APPENDICES')).toBe('12 L1');
      expect(flat(book).map((s) => [s.id, s.title, s.content]).sort()).toEqual(before.sort()); // ids, titles and content kept
      expect(book.ov.landscape).toEqual([find(b0, 'Troubleshooting Guide').id]);
      const n = numbers(book);
      expect(n.body).toEqual(n.toc);
      expect(n.body).toContain('5.14');
      expect(n.body).toContain('5.14.1');
      expect(n.body).not.toContain('6.1');
      // The landscape section prints with its subsections, on landscape pages.
      const land = landscapeBlock(n.h);
      expect(land).toMatch(/data-sec="5\.14\.1"/);
      expect(land).toMatch(/data-sec="5\.14\.2"/);
      expect(n.h.match(/<div class="om-landscape"/g)).toHaveLength(1);
    }
  });

  it('a level-3 subsection goes to level 4 with it', () => {
    const b0 = fresh();
    const deep = demote(b0, 'Loading the RO Membranes', 4);
    expect(deep.refused).toBeUndefined();
    const r = demote(deep.book, 'Installation', 2);
    expect(r.refused).toMatch(/deepest would go below Level 4/);
    const ok = demote(b0, 'Installation', 2);
    expect(ok.refused).toBeUndefined();
    const n = ok.placed!;
    expect(row(ok.book, 'Sanitation and De-Sanitation Procedures')).toMatch(new RegExp(`^${n.replace('.', '\\.')}\\.\\d+\\.1 L4$`));
    expect(row(ok.book, 'Installing Filter Material and RO Membranes')).toMatch(/L3$/);
    const m = numbers(ok.book);
    expect(m.body).toEqual(m.toc);
  });

  it('a level-1 with no subsections and sparse stored numbers goes under the major above it', () => {
    const r = demote(fresh(), 'Pumps and Motors');
    expect(r.refused).toBeUndefined();
    expect(r.placed).toBe('6.3'); // after 6.1 and 6.2 of Troubleshooting Guide, not under whatever holds stored number 11
    expect(row(r.book, 'Mechanical Components')).toBe('7 L1');
    const n = numbers(reopen(r.book));
    expect(n.body).toEqual(n.toc);
  });

  it('a level-2 can still not go up to level 1 with subsections', () => {
    const b0 = fresh();
    const r = demote(b0, 'Installing Filter Material and RO Membranes', 1);
    expect(r.refused).toMatch(/level-1 major can't take them along/);
  });
});
