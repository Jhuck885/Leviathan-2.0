// @vitest-environment jsdom
/**
 * Page break on a section, figure or table (startOnNewPage): print HTML marks the item, the print
 * shell starts its row on a new page, the text PDF starts a new page, and nothing changes while off.
 */
import { describe, expect, it } from 'vitest';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { getMedia, mediaMapForDraftSave, withStartOnNewPage, withTableOptions, type MediaMap, type SectionMedia } from '@/lib/om-media';
import { mergeMediaMaps } from '@/lib/om-draft-merge';
import { prepareOmPrintDocument } from '@/lib/om-pdf-export';
import { blocksFromHtmlForTests } from '@/lib/om-pdf-write';
import { atRevisionDate } from './fixtures/revision-date';

const IMG = 'data:image/png;base64,' + 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const TYPES = ['TRT', 'PS', 'CP', 'FB', 'RO'];

function book(projectType: string, mediaMap: MediaMap): string {
  const ctx = {
    documentNumber: `MCI-${projectType}-9999997-OMM-REV0`,
    projectType,
    projectNumber: '9999997',
    client: 'E2E',
    description: 'TEST',
    docType: 'OMM',
    docTypeName: 'O&M Manual',
    revision: '0',
    revisionLabel: 'REV0',
  } as Parameters<typeof buildOmDocumentHtml>[0]['ctx'];
  const tpl = getOmTemplate(projectType, { documentNumber: ctx.documentNumber, docType: 'OMM' });
  return atRevisionDate(() =>
    buildOmDocumentHtml({
      ctx,
      cover: emptyCover(),
      revisionRows: defaultRevisionRows(ctx),
      fields: {},
      fixed: tpl.fixed,
      customSections: {},
      mediaMap,
      sectionOverrides: emptySectionOverrides(),
    })
  );
}

/** Two level 2 sections of the template with a body each: [first, second]. */
function twoSubsections(projectType: string): [string, string] {
  const tpl = getOmTemplate(projectType, { documentNumber: `MCI-${projectType}-9999997-OMM-REV0`, docType: 'OMM' });
  // fixed rows: [id, level, number, title]
  const subs = tpl.fixed.filter((f) => f[1] === 2);
  return [subs[0][0], subs[1][0]];
}

function media(flag: boolean): SectionMedia {
  return {
    images: [{ id: 'im1', dataUrl: IMG, caption: 'Pump', placement: 'after', widthPercent: 40, ...(flag ? { startOnNewPage: true } : {}) }],
    tables: [{ id: 't1', title: 'Data', headers: ['A', 'B'], rows: [['1', '2']], colWidths: [50, 50], variant: 'grid', ...(flag ? { startOnNewPage: true } : {}) }],
    alerts: [],
  };
}

function shell(html: string) {
  document.body.innerHTML = '';
  const root = document.createElement('div');
  root.id = 'om-root';
  root.innerHTML = html;
  document.body.appendChild(root);
  prepareOmPrintDocument(document, 'TRT');
  const rows = Array.from(document.querySelectorAll('table.om-print-shell > tbody > tr'));
  return {
    breaks: rows.filter((r) => r.classList.contains('om-major-break')).length,
    breakRows: rows.filter((r) => r.classList.contains('om-major-break') && r.querySelector('.om-page-break')),
  };
}

describe('page break (startOnNewPage)', () => {
  it.each(TYPES)('%s: off prints no mark; on marks the section heading, figure and table', (type) => {
    const [a, b] = twoSubsections(type);
    const off = book(type, { [a]: media(false), [b]: media(false) });
    expect(off).not.toContain('om-page-break');
    const on = book(type, { [a]: media(false), [b]: { ...media(true), startOnNewPage: true } });
    const doc = new DOMParser().parseFromString(on, 'text/html');
    const marked = Array.from(doc.querySelectorAll('.om-page-break'));
    expect(marked.map((el) => el.tagName === 'H3' || el.tagName === 'H4' ? 'heading' : el.classList.contains('om-figure') ? 'figure' : 'table').sort()).toEqual(['figure', 'heading', 'table']);
  });

  it('the shell starts a new page at each marked item, once', () => {
    const [a, b] = twoSubsections('TRT');
    const off = shell(book('TRT', { [a]: media(false), [b]: media(false) }));
    const on = shell(book('TRT', { [a]: media(false), [b]: { ...media(true), startOnNewPage: true } }));
    // heading 1.x, its figure and its table each start a page (three more breaks than without).
    expect(on.breaks - off.breaks).toBe(3);
    expect(on.breakRows.length).toBe(3);
  });

  it('a level 1 section is never marked: it starts a page already', () => {
    const tpl = getOmTemplate('TRT', { documentNumber: 'MCI-TRT-9999997-OMM-REV0', docType: 'OMM' });
    const major = tpl.fixed.find((f) => f[1] === 1)!;
    expect(book('TRT', { [major[0]]: { ...media(false), startOnNewPage: true } })).not.toContain('om-page-break');
  });

  it('no blank page: none at the start of a run or right after a page that ends its page', () => {
    const body = (inner: string) => `<div class="om-page-header">H</div><div class="om-major-section"><h2 class="om-major-heading">1 A</h2><p>x</p>${inner}</div>`;
    // right after a page of its own placed after a section (it breaks after itself)
    expect(shell(body('<div class="om-solo-page om-solo-page-mid"><p>Page</p></div><h3 class="om-sub-heading om-page-break">1.1 B</h3><p>y</p>')).breakRows.length).toBe(0);
    // right after a section that ends its page for its attachments
    expect(shell(body('<div class="om-pack-section-end"></div><div class="om-figure om-page-break"><img src="x"></div>')).breakRows.length).toBe(0);
    // a page break inside a page of its own: that page starts a page already
    expect(shell(body('<div class="om-solo-page"><div class="om-table-block om-page-break"><table class="om-grid"><tr><td>1</td></tr></table></div></div>')).breakRows.length).toBe(0);
    // otherwise it breaks
    expect(shell(body('<h3 class="om-sub-heading om-page-break">1.1 B</h3><p>y</p>')).breakRows.length).toBe(1);
  });

  it('text PDF: a page break, before the heading kept with the item; none inside a page of its own', () => {
    const kinds = (html: string) => blocksFromHtmlForTests(html).map((b) => b.kind).join(',');
    expect(kinds('<p>a</p><h3 class="om-sub-heading">1.1 B</h3><div class="om-table-block om-page-break"><p>t</p></div>')).toBe('p,break,h3,p');
    expect(kinds('<p>a</p><h3 class="om-sub-heading om-page-break">1.1 B</h3><p>b</p>')).toBe('p,break,h3,p');
    expect(kinds('<p>a</p><div class="om-solo-page"><div class="om-figure om-page-break"><p>f</p></div></div>')).not.toMatch(/break,.*break/);
  });

  it('the flag is stored only when on, and survives save and merge', () => {
    const m = media(false);
    expect('startOnNewPage' in withStartOnNewPage(m, false)).toBe(false);
    expect(withStartOnNewPage(withStartOnNewPage(m, true), false)).toEqual(m);
    expect('startOnNewPage' in withTableOptions(m.tables[0], { startOnNewPage: undefined })).toBe(false);
    const on: MediaMap = { s1: { ...media(true), startOnNewPage: true } };
    const saved = mediaMapForDraftSave(on).s1;
    expect(saved.startOnNewPage).toBe(true);
    expect(saved.images[0].startOnNewPage).toBe(true);
    expect(saved.tables[0].startOnNewPage).toBe(true);
    expect(getMedia(mergeMediaMaps(on, {}), 's1').startOnNewPage).toBe(true);
    // off: the saved media carry no flag at all (books without a break store what they did)
    expect(JSON.stringify(mediaMapForDraftSave({ s1: media(false) }))).not.toContain('startOnNewPage');
  });
});
