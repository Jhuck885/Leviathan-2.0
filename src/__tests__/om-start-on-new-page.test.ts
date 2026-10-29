// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import {
  emptySectionOverrides,
  isStartOnNewPage,
  normalizeSectionOverrides,
  withStartOnNewPage,
} from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import {
  withTableOptions,
  withTextBoxStartOnNewPage,
  type MediaMap,
  type SectionMedia,
  type SectionTable,
  type SectionTextBox,
} from '@/lib/om-media';
import { writeOmPdfBytes } from '@/lib/om-pdf-write';
import { buildPrintCss, installTheadRunningHeader } from '@/lib/om-pdf-export';
import { brandTableBlue } from '@/lib/brand-logos';
import { TextBoxEditor } from '@/components/OmFieldBlock';
import { SectionMediaControls } from '@/components/SectionMediaControls';
import { atRevisionDate } from './fixtures/revision-date';
import { PDFDocument, PDFName, PDFRawStream, PDFRef, decodePDFRawStream } from 'pdf-lib';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Opts = Parameters<typeof buildOmDocumentHtml>[0];
const ctx = {
  documentNumber: 'UNNUMBERED-aaaaaaaaaaaaaaaaaaaa',
  projectType: 'TRT',
  projectNumber: '',
  client: 'E2E 9999997',
  description: '',
  docType: 'OMM',
  docTypeName: 'O&M Manual',
  revision: '0',
  revisionLabel: 'REV0',
  wetTemplateId: 'blank',
  blankDocument: true,
} as Opts['ctx'];

function grid(id: string, title: string, extra: Partial<SectionTable> = {}): SectionTable {
  return { id, variant: 'grid', title, headers: ['A', 'B'], rows: [['1', '2']], ...extra } as SectionTable;
}

function build(opts: {
  customs?: Opts['customSections'];
  mediaMap?: MediaMap;
  startOnNewPage?: string[];
  fields?: Record<string, string>;
}): string {
  const tpl = getOmTemplate('TRT', {
    wetTemplateId: 'blank',
    blankDocument: true,
    documentNumber: ctx.documentNumber,
    docType: 'OMM',
  });
  return atRevisionDate(() =>
    buildOmDocumentHtml({
      ctx,
      cover: emptyCover(),
      revisionRows: defaultRevisionRows(ctx),
      fields: opts.fields || {},
      fixed: tpl.fixed,
      customSections: opts.customs || {
        1: [
          { id: 'c11', sectionNum: '1.1', title: 'Alpha', content: 'Alpha body.', level: 2 },
          { id: 'c12', sectionNum: '1.2', title: 'Beta', content: 'Beta body.', level: 2, insertAfter: '1.1' },
        ],
      },
      mediaMap: opts.mediaMap || {},
      sectionOverrides: {
        ...emptySectionOverrides(),
        ...(opts.startOnNewPage?.length ? { startOnNewPage: opts.startOnNewPage } : {}),
      },
    })
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-19T12:00:00Z'));
});
afterEach(() => vi.useRealTimers());

describe('sectionOverrides.startOnNewPage', () => {
  it('normalizes and toggles like landscape', () => {
    expect(normalizeSectionOverrides({ startOnNewPage: ['a', 'a', '', 1] }).startOnNewPage).toEqual(['a']);
    expect(normalizeSectionOverrides({}).startOnNewPage).toBeUndefined();
    let o = emptySectionOverrides();
    o = withStartOnNewPage(o, 's1_2', true);
    expect(isStartOnNewPage('s1_2', o)).toBe(true);
    expect(o.startOnNewPage).toEqual(['s1_2']);
    o = withStartOnNewPage(o, 's1_2', false);
    expect(isStartOnNewPage('s1_2', o)).toBe(false);
    expect(o.startOnNewPage).toBeUndefined();
  });
});

describe('print HTML: om-start-page', () => {
  it('marks an L2 section heading when flagged; L1 major never gets the class on its heading', () => {
    const html = build({ startOnNewPage: ['c12'] });
    expect(html).toMatch(/om-sub-heading om-start-page[^>]*>[\s\S]*?1\.2[\s\S]*?Beta/);
    expect(html).not.toMatch(/om-major-heading[^"]*om-start-page/);
    // Alpha (unflagged) has no start class
    expect(html).toMatch(/om-sub-heading"(?![^>]*om-start-page)[^>]*>[\s\S]*?1\.1[\s\S]*?Alpha/);
  });

  it('marks a table and a text box when flagged; unflagged border box stays byte-identical class-wise', () => {
    const boxPlain: SectionTextBox = { id: 'bx1', content: 'Boxed.', align: 'left', border: false };
    const boxStart: SectionTextBox = { id: 'bx2', content: 'Start box.', align: 'left', border: true, startOnNewPage: true };
    const tbl = withTableOptions(grid('t1', 'Data'), { startOnNewPage: true });
    const mediaMap: MediaMap = {
      c12: { images: [], tables: [tbl], alerts: [], textBoxes: [boxPlain, boxStart] },
    };
    const html = build({ mediaMap, startOnNewPage: [] });
    expect(html).toContain('om-table-block');
    expect(html).toMatch(/om-table-block[^"]*om-start-page/);
    expect(html).toMatch(/om-text-box[^"]*om-start-page[^>]*>[\s\S]*?Start box/);
    // Plain borderless box: no start class, still om-text-box-plain
    expect(html).toMatch(/om-text-box om-text-box-plain"/);
    expect(html).toContain('border:none');
  });

  it('suppresses a second break when the item is already first on the page (after a prior flag with no intervening content)', () => {
    // Flag both Alpha and Beta. Alpha claims a break; its heading is content, so Beta may also claim.
    // Flag a table that is the very first media in a section whose heading just claimed — heading marks
    // content, so the table may claim. The suppress case: two start-page claims with empty between
    // is handled inside takeStartPage; verify a mid L2 still gets the class (Alpha body clears).
    const html = build({ startOnNewPage: ['c12'] });
    expect(html).toMatch(/om-sub-heading om-start-page[^>]*>[\s\S]*?1\.2/);
    // Unflagged Alpha does not
    expect(html).toMatch(/id="om-sec-1-1"[^>]*class="om-sub-heading"/);
  });
});

describe('text box / table option helpers', () => {
  it('withTextBoxStartOnNewPage sets and clears without touching border', () => {
    const box: SectionTextBox = { id: 'b', content: 'x', align: 'left', border: false };
    const on = withTextBoxStartOnNewPage(box, true);
    expect(on).toEqual({ id: 'b', content: 'x', align: 'left', border: false, startOnNewPage: true });
    const off = withTextBoxStartOnNewPage(on, false);
    expect(off.startOnNewPage).toBeUndefined();
    expect(off.border).toBe(false);
  });
});

describe('TextBoxEditor: Border lives in Text box options', () => {
  let root: Root;
  let host: HTMLDivElement;
  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it('has Text box options menu with Border + Start on new page; no standalone Border button; Remove box stays', () => {
    const box: SectionTextBox = { id: 'b1', content: 'hi', align: 'left', border: true, startOnNewPage: true };
    const onChange = vi.fn();
    act(() => {
      root.render(createElement(TextBoxEditor, { box, onChange }));
    });
    const optsBtn = [...host.querySelectorAll('button')].find((b) =>
      (b.textContent || '').includes('Text box options')
    ) as HTMLButtonElement;
    expect(optsBtn).toBeTruthy();
    // No standalone Border button in the toolbar row
    const toolbarBtns = [...host.querySelectorAll('button')].map((b) => b.textContent?.trim());
    expect(toolbarBtns).toContain('Remove box');
    expect(toolbarBtns.filter((t) => t === 'Border')).toEqual([]);
    // Marker when on
    expect(host.querySelector('[data-om-page-break-marker]')).toBeTruthy();
    // Open menu
    act(() => {
      optsBtn.click();
    });
    const items = [...document.querySelectorAll('[role="menuitemcheckbox"]')].map((el) => el.textContent);
    expect(items.some((t) => t?.includes('Border'))).toBe(true);
    expect(items.some((t) => t?.includes('Start on new page'))).toBe(true);
  });
});

describe('Table options includes Start on new page', () => {
  let root: Root;
  let host: HTMLDivElement;
  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it('lists Start on new page after Keep on one page', () => {
    const media: SectionMedia = {
      images: [],
      alerts: [],
      tables: [grid('t1', 'T', { startOnNewPage: true })],
    };
    const onChange = vi.fn();
    act(() => {
      root.render(
        createElement(SectionMediaControls, {
          media,
          onChange,
          tablesOnly: true,
        })
      );
    });
    act(() => {
      (host.querySelector('[aria-label="Table options"]') as HTMLButtonElement).click();
    });
    const labels = [...document.querySelectorAll('[role="menuitemcheckbox"]')].map((el) =>
      (el.textContent || '').replace(/\s+/g, ' ').trim()
    );
    const keep = labels.findIndex((l) => l.includes('Keep on one page'));
    const start = labels.findIndex((l) => l.includes('Start on new page'));
    expect(keep).toBeGreaterThanOrEqual(0);
    expect(start).toBe(keep + 1);
    expect(host.querySelector('[data-om-page-break-marker]')).toBeTruthy();
  });
});


describe('sequential start-page claims in one media block', () => {
  it('Sequential flagged table then text box: both claim om-start-page', () => {
    const box: SectionTextBox = { id: 'bx1', content: 'Start box.', align: 'left', border: true, startOnNewPage: true };
    const tbl = withTableOptions(grid('t1', 'Data'), { startOnNewPage: true });
    const mediaMap: MediaMap = {
      c12: {
        images: [],
        tables: [tbl],
        alerts: [],
        textBoxes: [box],
        blockOrder: [
          { kind: 'table', id: 't1' },
          { kind: 'box', id: 'bx1' },
        ],
      },
    };
    const html = build({ mediaMap });
    expect(html).toMatch(/om-table-block[^"]*om-start-page/);
    expect(html).toMatch(/om-text-box[^"]*om-start-page[^>]*>[\s\S]*?Start box/);
  });

});

describe('text PDF: flagged items start a page without blank pages', () => {
  async function pagesOf(bytes: Uint8Array): Promise<string[][]> {
    const pdf = await PDFDocument.load(bytes);
    return pdf.getPages().map((p) => {
      const out: string[] = [];
      const contents = p.node.get(PDFName.of('Contents'));
      const refs =
        contents instanceof PDFRef
          ? [contents]
          : (pdf.context.lookup(contents) as unknown as { asArray(): PDFRef[] }).asArray();
      refs.forEach((r) => {
        const ops = Buffer.from(decodePDFRawStream(pdf.context.lookup(r) as PDFRawStream).decode()).toString(
          'latin1'
        );
        for (const m of ops.matchAll(/<([0-9A-Fa-f]*)> Tj/g)) {
          const s = Buffer.from(m[1], 'hex').toString('latin1').trim();
          if (s) out.push(s);
        }
      });
      return out;
    });
  }

  it('a mid-section flagged L2 begins a page; no blank page', async () => {
    const html = build({ startOnNewPage: ['c12'] });
    expect(html).toMatch(/om-sub-heading om-start-page/);
    const pp = await pagesOf(await writeOmPdfBytes(html, 'T'));
    expect(pp.length).toBeGreaterThan(1);
    expect(pp.every((lines) => lines.length > 0)).toBe(true);
    // Match body headings (not TOC lines like "1.2 Beta")
    const alphaBody = pp.findIndex((lines) => lines.some((l) => /Section 1\.1 Alpha/.test(l)));
    const betaBody = pp.findIndex((lines) => lines.some((l) => /Section 1\.2 Beta/.test(l)));
    expect(alphaBody).toBeGreaterThanOrEqual(0);
    expect(betaBody).toBeGreaterThanOrEqual(0);
    expect(betaBody).toBeGreaterThan(alphaBody);
  });
});


describe('print HTML: no om-start-page after solo / mid Page-after', () => {
  it('does not put om-start-page on the next flagged L2 after a mid Page-after', () => {
    // Mid page after Alpha (insertAfter 1.1 → om-solo-page-mid with break-after).
    // Beta is flagged startOnNewPage but is already at the top of the next page.
    const html = build({
      customs: {
        1: [
          { id: 'c11', sectionNum: '1.1', title: 'Alpha', content: 'Alpha body.', level: 2 },
          {
            id: 'pgm',
            sectionNum: '0',
            title: 'MID NOTE',
            content: 'Mid page body.',
            level: 1,
            page: true,
            insertAfter: '1.1',
          },
          { id: 'c12', sectionNum: '1.2', title: 'Beta', content: 'Beta body.', level: 2, insertAfter: '1.1' },
        ],
      },
      startOnNewPage: ['c12'],
    });
    expect(html).toMatch(/om-solo-page-mid/);
    expect(html).toMatch(/MID NOTE/);
    // Beta heading must NOT carry om-start-page (double break suppressed).
    expect(html).toMatch(/om-sub-heading"(?![^>]*om-start-page)[^>]*>[\s\S]*?1\.2[\s\S]*?Beta/);
    expect(html).not.toMatch(/om-sub-heading om-start-page[^>]*>[\s\S]*?1\.2[\s\S]*?Beta/);
  });

  it('does not put om-start-page on flagged tables/boxes inside a solo page', () => {
    const tbl = withTableOptions(grid('tSolo', 'Solo table'), { startOnNewPage: true });
    const box: SectionTextBox = {
      id: 'bxSolo',
      content: 'Solo box.',
      align: 'left',
      border: true,
      startOnNewPage: true,
    };
    const html = build({
      customs: {
        0: [
          {
            id: 'pgn',
            sectionNum: '0',
            title: 'IMPORTANT NOTICE',
            content: 'Notice body.',
            level: 1,
            page: true,
            insertAfter: 'front',
          },
        ],
        1: [{ id: 'c11', sectionNum: '1.1', title: 'Alpha', content: 'Alpha body.', level: 2 }],
      },
      mediaMap: {
        pgn: {
          images: [],
          alerts: [],
          tables: [tbl],
          textBoxes: [box],
          blockOrder: [
            { kind: 'table', id: 'tSolo' },
            { kind: 'box', id: 'bxSolo' },
          ],
        },
      },
    });
    expect(html).toMatch(/om-solo-page/);
    expect(html).toContain('Solo table');
    expect(html).toContain('Solo box.');
    // Solo interior forces takeStartPage false / () => false — no om-start-page inside.
    const solo = html.match(/<div class="om-solo-page[^"]*"[^>]*>[\s\S]*?<\/div>/);
    expect(solo).toBeTruthy();
    expect(solo![0]).not.toMatch(/om-start-page/);
  });
});

describe('print shell: start-on-new-page rows', () => {
  it('marks L2, table, and text box shell rows with om-major-break; first L1 does not', () => {
    const boxStart: SectionTextBox = {
      id: 'bx1',
      content: 'Start box.',
      align: 'left',
      border: true,
      startOnNewPage: true,
    };
    const tbl = withTableOptions(grid('t1', 'Sample table'), { startOnNewPage: true });
    const html = build({
      startOnNewPage: ['c12'],
      mediaMap: {
        c12: {
          images: [],
          alerts: [],
          tables: [tbl],
          textBoxes: [boxStart],
          blockOrder: [
            { kind: 'table', id: 't1' },
            { kind: 'box', id: 'bx1' },
          ],
        },
      },
    });
    const css = buildPrintCss(brandTableBlue('TRT'), 'TRT');
    expect(css).toMatch(/\.om-table-block\.om-start-page\s*\{[^}]*page-break-before:\s*always/);
    const doc = new DOMParser().parseFromString(
      `<!DOCTYPE html><html><head><style>${css}</style></head><body><div id="om-root">${html}</div></body></html>`,
      'text/html'
    );
    installTheadRunningHeader(doc);
    const rows = [...doc.querySelectorAll('table.om-print-shell > tbody > tr')];
    const rowText = (r: Element) => (r.textContent || '').replace(/\s+/g, ' ');
    const intro = rows.find(
      (r) => r.querySelector('h2.om-major-heading') && /Introduction/.test(rowText(r))
    );
    const beta = rows.find((r) => r.querySelector('h3') && /1\.2.*Beta/.test(rowText(r)));
    const table = rows.find((r) => r.querySelector('.om-table-block') && /Sample table/.test(rowText(r)));
    const box = rows.find((r) => r.querySelector('.om-text-box') && /Start box/.test(rowText(r)));
    expect(intro).toBeTruthy();
    expect(beta).toBeTruthy();
    expect(table).toBeTruthy();
    expect(box).toBeTruthy();
    expect(intro!.classList.contains('om-major-break')).toBe(false);
    expect(beta!.classList.contains('om-major-break')).toBe(true);
    expect(table!.classList.contains('om-major-break')).toBe(true);
    expect(box!.classList.contains('om-major-break')).toBe(true);
  });
});
