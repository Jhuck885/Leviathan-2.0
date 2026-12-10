/**
 * Table M-N numbers follow the order the sections print in (by section number), not the order
 * the sections happen to sit in the saved custom-section list. A section moved or renumbered
 * after the list was written (a late "7.10.2", a "7.11" saved before it) must not number its tables out of turn.
 *
 * @vitest-environment jsdom
 */
import { describe, expect, it } from 'vitest';
import { buildOmDocumentHtml, buildDocumentTableCaptions, nextDocumentTableCaption } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import type { MediaMap } from '@/lib/om-media';

type Opts = Parameters<typeof buildOmDocumentHtml>[0];

const ctx = {
  documentNumber: 'MCI-TRT-9999997-OMM-REV0',
  projectType: 'TRT',
  projectNumber: '9999997',
  client: 'Table order test',
  description: '9999997',
  docType: 'OMM',
  wetTemplateId: 'blank',
  blankDocument: true,
} as Opts['ctx'];

const tpl = getOmTemplate('TRT', { wetTemplateId: 'blank', blankDocument: true, documentNumber: ctx.documentNumber, docType: 'OMM' });

// Saved list order is NOT section order: 1.3, 1.11, 1.1, then the late 1.10.2.
const saved = [
  { id: 'c13', sectionNum: '1.3', title: 'Third', content: 'x', level: 2 },
  { id: 'c111', sectionNum: '1.11', title: 'Eleventh', content: 'x', level: 2 },
  { id: 'c11', sectionNum: '1.1', title: 'First', content: 'x', level: 2 },
  { id: 'c1102', sectionNum: '1.10.2', title: 'Tenth point two', content: 'x', level: 3 },
] as Opts['customSections'][number];

const table = (id: string) => ({ id, title: '', headers: ['A'], rows: [['x']], variant: 'grid' as const });
const mediaMap = Object.fromEntries(
  saved.map((s) => [s.id, { images: [], alerts: [], tables: [table('t_' + s.id)] }])
) as unknown as MediaMap;

const opts = { ctx, fields: {}, fixed: tpl.fixed, customSections: { 1: saved } as Opts['customSections'], mediaMap, sectionOverrides: emptySectionOverrides() };

describe('table captions follow section order', () => {
  it('print shows Table 1-1..1-4 down the page in section order', () => {
    const html = buildOmDocumentHtml({ ...opts, cover: emptyCover(), revisionRows: defaultRevisionRows(ctx) });
    const body = html.slice(html.indexOf('class="om-body"'));
    const down = [...body.matchAll(/>(?:Section [\d.]+ )?(First|Third|Tenth point two|Eleventh)<|Table 1-(\d+)/g)].map((m) => m[1] || `T${m[2]}`);
    expect(down).toEqual(['First', 'T1', 'Third', 'T2', 'Tenth point two', 'T3', 'Eleventh', 'T4']);
  });

  it('the caption map the canvas reads gives the same numbers', () => {
    const caps = buildDocumentTableCaptions(opts);
    expect(['c11', 'c13', 'c1102', 'c111'].map((id) => caps.get(`${id}::t_${id}`))).toEqual([
      'Table 1-1',
      'Table 1-2',
      'Table 1-3',
      'Table 1-4',
    ]);
  });

  it('a new table added last gets the next number', () => {
    expect(nextDocumentTableCaption(opts, 'c111')).toBe('Table 1-5');
  });
});
