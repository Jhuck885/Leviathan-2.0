// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createHash } from 'node:crypto';
import { asMainWetColors } from './fixtures/wet-main-colors';
import { PDFDocument, PDFName, PDFRawStream, PDFRef, decodePDFRawStream } from 'pdf-lib';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { withTableOptions, type MediaMap, type SectionMedia, type SectionTable } from '@/lib/om-media';
import { buildPrintCss, installTheadRunningHeader } from '@/lib/om-pdf-export';
import { printPageBox } from '@/lib/om-print-pages';
import { writeOmPdfBytes } from '@/lib/om-pdf-write';
import { SectionMediaControls } from '@/components/SectionMediaControls';
import { atRevisionDate } from './fixtures/revision-date';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const sha = (s: string) => createHash('sha256').update(asMainWetColors(s)).digest('hex');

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

/** Section 1.1 holds the checklist table and 1.2 and 1.3 one numbered table each. */
function manual(checklist: SectionTable, landscape?: string[]): string {
  const tpl = getOmTemplate('TRT', { wetTemplateId: 'blank', blankDocument: true, documentNumber: ctx.documentNumber, docType: 'OMM' });
  const media = (t: SectionTable): SectionMedia => ({ images: [], tables: [t], alerts: [] });
  const mediaMap: MediaMap = {
    c11: media(checklist),
    c12: media(grid('t12', 'Pump data')),
    c13: media(grid('t13', '')),
  };
  return atRevisionDate(() => buildOmDocumentHtml({
    ctx,
    cover: emptyCover(),
    revisionRows: defaultRevisionRows(ctx),
    fields: {},
    fixed: tpl.fixed,
    customSections: {
      1: [
        { id: 'c11', sectionNum: '1.1', title: 'Inspection Checklist', content: '', level: 2 },
        { id: 'c12', sectionNum: '1.2', title: 'Pumps', content: 'Pump text', level: 2, insertAfter: '1.1' },
        { id: 'c13', sectionNum: '1.3', title: 'Valves', content: 'Valve text', level: 2, insertAfter: '1.2' },
      ],
    } as Opts['customSections'],
    mediaMap,
    sectionOverrides: landscape ? { ...emptySectionOverrides(), landscape } : emptySectionOverrides(),
  }));
}

function grid(id: string, title: string): SectionTable {
  return { id, variant: 'grid', title, headers: ['A', 'B'], rows: [['1', '2']] } as SectionTable;
}

const checklistTable = (): SectionTable =>
  ({
    id: 'tck',
    variant: 'grid',
    title: '',
    headers: ['Description', 'Task', 'Frequency'],
    colWidths: [15, 57, 28],
    rows: [['Pumps', '', ''], ['Pump 1', 'Check seal', 'Weekly'], ['Valves', '', ''], ['Valve 1', 'Exercise', 'Monthly']],
    rowKinds: ['title', 'data', 'title', 'data'],
  }) as SectionTable;

const ALL = { titleAlign: 'left', tableStyle: 'checklist', keepTogether: true, numbered: false } as const;

function parse(html: string): Document {
  return new DOMParser().parseFromString(`<!DOCTYPE html><html><head></head><body><div id="om-root">${html}</div></body></html>`, 'text/html');
}
/** Table blocks print in section order: the checklist table (1.1), then 1.2 and 1.3. */
const block = (doc: Document, id: 'tck' | 't12' | 't13' = 'tck') =>
  [...doc.querySelectorAll('.om-table-block')].filter((el) => !el.closest('.om-revision'))[['tck', 't12', 't13'].indexOf(id)];
/** Body table captions (the Revision History page prints the Issue Legend title the same way). */
const captions = (html: string) =>
  [...parse(html).querySelectorAll('p.om-table-title')].filter((p) => !p.closest('.om-revision')).map((p) => p.textContent);

// buildOmDocumentHtml(manual(checklistTable())) on main 7977044, before the table options existed.
// Revision page now prints its tables like any other table; stubbing that page on main and this branch gives identical hashes, so nothing else changed.
// Table header cells print bold and centred (column headers at 700, title rows centred with om-tbl-title).
const MAIN_HASH = '6d824f0802470ca0a23f2b5f96e6a3d13e3675b4175967b24cd1c0aeb23ef96e';

describe('tables without the options', () => {
  it('print byte-identical to main', () => {
    expect(sha(manual(checklistTable()))).toBe(MAIN_HASH);
  });

  it('options switched off again leave no field behind and print as before', () => {
    const on = withTableOptions(checklistTable(), ALL);
    const off = withTableOptions(on, { titleAlign: undefined, tableStyle: undefined, keepTogether: undefined, numbered: undefined });
    expect(Object.keys(off).sort()).toEqual(Object.keys(checklistTable()).sort());
    expect(sha(manual(off))).toBe(MAIN_HASH);
  });
});

describe('a stored titleAlign left (option removed)', () => {
  it('is ignored: title rows still print bold and centered, body cells keep their alignment', () => {
    const doc = parse(manual(withTableOptions(checklistTable(), { titleAlign: 'left' })));
    const t = block(doc)!.querySelector('table')!;
    const titleCells = [...t.querySelectorAll('td[colspan]')] as HTMLElement[];
    expect(titleCells.map((c) => c.style.textAlign)).toEqual(['center', 'center']);
    expect(titleCells.map((c) => c.style.fontWeight)).toEqual(['700', '700']);
    expect(sha(manual(withTableOptions(checklistTable(), { titleAlign: 'left' })))).toBe(MAIN_HASH);
    expect((t.querySelector('th') as HTMLElement).style.textAlign).toBe('center');
    expect((block(doc, 't12')!.querySelector('td') as HTMLElement).style.textAlign).not.toBe('');
  });
});

describe('tableStyle checklist', () => {
  it('prints compact rows with the outer border, the header row and a rule above each title row', () => {
    const doc = parse(manual(withTableOptions(checklistTable(), { tableStyle: 'checklist' })));
    const t = block(doc)!.querySelector('table') as HTMLElement;
    expect(t.classList.contains('om-tbl-checklist')).toBe(true);
    expect(t.style.border).toBe('1px solid rgb(17, 17, 17)');
    const groups = [...t.querySelectorAll('tr.om-tbl-group td')] as HTMLElement[];
    expect(groups).toHaveLength(2);
    groups.forEach((c) => {
      expect(c.style.borderTop).toBe('1px solid rgb(17, 17, 17)');
      expect(c.style.borderBottomStyle).not.toBe('solid');
      expect(c.style.textAlign).toBe('center');
    });
    const data = [...t.querySelectorAll('tr:not(.om-tbl-group) > td')] as HTMLElement[];
    expect(data).toHaveLength(6);
    data.forEach((c) => {
      expect(c.style.padding).toBe('1px 8px');
      expect(c.style.borderTopStyle).not.toBe('solid');
    });
    expect((t.querySelector('th') as HTMLElement).style.border).toBe('1px solid rgb(17, 17, 17)');
    // The other tables keep the full grid.
    expect(block(doc, 't12')!.querySelector('table')!.classList.contains('om-tbl-checklist')).toBe(false);
  });
});

describe('keepTogether', () => {
  function printShell(table: SectionTable, landscape?: string[]): Document {
    const doc = parse(manual(table, landscape));
    installTheadRunningHeader(doc);
    return doc;
  }
  const rowOf = (doc: Document, sel: string) =>
    [...doc.querySelectorAll(sel)].find((el) => !el.closest('.om-revision'))!.closest('table.om-print-shell > tbody > tr') as HTMLElement;

  it('keeps the table, with its heading, in one print row', () => {
    const doc = printShell(withTableOptions(checklistTable(), { keepTogether: true }));
    const row = rowOf(doc, '.om-table-keep');
    expect(row.className).toBe('om-shell-keep');
    expect(row.textContent).toContain('Inspection Checklist');
    // Other tables still flow.
    expect(rowOf(doc, '.om-table-block:not(.om-table-keep)').className).toBe('om-shell-flow');
  });

  // jsdom has no layout. The 1.1 heading's border box starts at 100px and the kept table block
  // ends at 100 + h; in the print shell's keep row the heading has an 8px top margin above it and
  // the block an 18px bottom margin below it. The running header row is 54px.
  function withLayout(h: number) {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const box = (top: number, height: number) => ({ top, bottom: top + height, left: 0, right: 720, width: 720, height, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
      if (this.tagName === 'THEAD') return box(0, 54);
      if (/^H[234]$/.test(this.tagName) && this.textContent?.includes('Inspection Checklist')) return box(100, 20);
      if (this.matches('.om-table-block') && this.textContent?.includes('Pump 1')) return box(130, h - 30);
      if (this.matches('table.om-print-shell tr.om-shell-keep') && this.textContent?.includes('Pump 1')) return box(92, 8 + h + 18);
      return box(0, 0);
    });
  }
  afterEach(() => vi.restoreAllMocks());
  const pageHeight = () => printPageBox(parse('')).height;

  // What the kept row fills on a page: from the top of the row (the heading's top margin counts)
  // to the bottom of the table block; the block's bottom margin may run past the page foot.
  const fullPage = () => pageHeight() - 54 - 8;

  it('a kept table taller than a page prints as it does without the option, heading with the first rows', () => {
    withLayout(fullPage() + 1);
    const kept = printShell(withTableOptions(checklistTable(), ALL));
    const plain = printShell(withTableOptions(checklistTable(), { ...ALL, keepTogether: undefined }));
    expect(kept.querySelector('.om-table-keep')).toBeNull();
    expect(rowOf(kept, '.om-table-block').className).toBe('om-shell-flow');
    expect(kept.getElementById('om-root')!.outerHTML).toBe(plain.getElementById('om-root')!.outerHTML);
  });

  it('a kept table that fits on a page under the running header stays kept with its heading', () => {
    withLayout(fullPage());
    const doc = printShell(withTableOptions(checklistTable(), ALL));
    const row = rowOf(doc, '.om-table-keep');
    expect(row.className).toBe('om-shell-keep');
    expect(row.textContent).toContain('Inspection Checklist');
    expect(doc.getElementById('om-root')!.hasAttribute('style')).toBe(false);
    expect([...doc.querySelectorAll('style')].some((st) => st.textContent?.includes('max-width: none'))).toBe(false);
  });

  describe('in a landscape section', () => {
    // jsdom drops @page rules, so the sheets are stubbed: Letter at 0.55in/0.5in margins (950.4px
    // tall) and the named landscape page at 11in x 8.5in (710.4px tall).
    function withPages() {
      const rules = [
        ['', { size: 'letter', 'margin-top': '0.55in', 'margin-right': '0.5in', 'margin-bottom': '0.55in', 'margin-left': '0.5in' }],
        ['landscape', { size: '11in 8.5in' }],
      ].map(([selectorText, props]) => ({ type: 6, selectorText, style: { getPropertyValue: (k: string) => (props as Record<string, string>)[k] || '' } }));
      const real = Object.getOwnPropertyDescriptor(Document.prototype, 'styleSheets')!.get!;
      vi.spyOn(Document.prototype, 'styleSheets', 'get').mockImplementation(function (this: Document) {
        return [...Array.from(real.call(this) as StyleSheetList), { cssRules: rules }] as unknown as StyleSheetList;
      });
    }
    const keptRow = (doc: Document) => doc.querySelector('.om-table-keep')?.closest('table.om-print-shell > tbody > tr');
    const fullOn = (box: { height: number }) => box.height - 54 - 8;
    const LAND = { height: 710.4 };
    const PORT = { height: 950.4 };

    it('a kept table between the landscape and the portrait page height is released in landscape, kept in portrait', () => {
      withPages();
      withLayout(fullOn(LAND) + 1);
      const land = printShell(withTableOptions(checklistTable(), ALL), ['c11']);
      const landPlain = printShell(withTableOptions(checklistTable(), { ...ALL, keepTogether: undefined }), ['c11']);
      expect(land.querySelector('table.om-print-shell.om-print-landscape')?.textContent).toContain('Pump 1');
      expect(land.querySelector('.om-table-keep')).toBeNull();
      expect(land.getElementById('om-root')!.outerHTML).toBe(landPlain.getElementById('om-root')!.outerHTML);
      // The same table in a portrait book fits its taller page and stays kept with its heading.
      const port = printShell(withTableOptions(checklistTable(), ALL));
      expect(keptRow(port)?.className).toBe('om-shell-keep');
      expect(keptRow(port)?.textContent).toContain('Inspection Checklist');
    });

    it('a kept table that fills the landscape page under the running header stays kept, with its heading', () => {
      withPages();
      withLayout(fullOn(LAND));
      const doc = printShell(withTableOptions(checklistTable(), ALL), ['c11']);
      const row = keptRow(doc)!;
      expect(row.className).toBe('om-shell-keep');
      expect(row.closest('table.om-print-shell')!.classList.contains('om-print-landscape')).toBe(true);
      expect(row.textContent).toContain('Inspection Checklist');
    });

    it('a portrait kept table after a landscape section is still checked against the portrait page', () => {
      withPages();
      withLayout(fullOn(PORT));
      // 1.2 is landscape, so 1.1's kept table prints in the portrait run before it.
      const doc = printShell(withTableOptions(checklistTable(), ALL), ['c12']);
      const row = keptRow(doc)!;
      expect(row.className).toBe('om-shell-keep');
      expect(row.closest('table.om-print-shell')!.classList.contains('om-print-landscape')).toBe(false);
      expect(doc.querySelector('table.om-print-shell.om-print-landscape')?.textContent).toContain('Pump text');
      withLayout(fullOn(PORT) + 1);
      expect(printShell(withTableOptions(checklistTable(), ALL), ['c12']).querySelector('.om-table-keep')).toBeNull();
    });
  });

  it('only keepTogether true keeps a table; a stored "false" string does not', () => {
    const odd = { ...checklistTable(), keepTogether: 'false' } as unknown as SectionTable;
    expect(sha(manual(odd))).toBe(MAIN_HASH);
  });

  it('without the option the heading still stays with its table; the table shell flows', () => {
    // keep-head glues the heading to the table even when keepTogether is off; the option only
    // forces om-table-keep / om-shell-keep (whole table on one page when it fits).
    const doc = printShell(checklistTable());
    const row = rowOf(doc, '.om-table-block');
    expect(row.className).toBe('om-shell-flow');
    expect(row.textContent).toContain('Inspection Checklist');
  });
});

describe('print CSS', () => {
  it('compacts checklist tables and keeps kept tables whole over the forced table rules', () => {
    const css = buildPrintCss('#1565A3').replace(/\s+/g, ' ');
    expect(css).toContain('#om-root table.om-tbl-checklist td { border: none !important; padding: 1px 8px !important;');
    expect(css).toContain('#om-root table.om-tbl-checklist tr.om-tbl-group td { border-top: 1px solid #111 !important;');
    expect(css).toMatch(/#om-root \.om-table-keep, #om-root \.om-table-keep table, #om-root \.om-table-keep tr \{ page-break-inside: avoid !important; break-inside: avoid !important; \}/);
  });
});

describe('numbered false', () => {
  it('prints no number and the tables after it close up', () => {
    expect(captions(manual(checklistTable()))).toEqual(['Table 1-1', 'Table 1-2 – Pump data', 'Table 1-3']);
    expect(captions(manual(withTableOptions(checklistTable(), { numbered: false })))).toEqual(['Table 1-1 – Pump data', 'Table 1-2']);
  });

  it('a typed title prints without a number, an old number taken off', () => {
    const t = withTableOptions({ ...checklistTable(), title: 'Table 1-1 Inspection list' }, { numbered: false });
    expect(captions(manual(t))).toEqual(['Inspection list', 'Table 1-1 – Pump data', 'Table 1-2']);
  });
});

describe('text PDF', () => {
  async function printed(html: string): Promise<string> {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-19T12:00:00Z'));
    let bytes: Uint8Array;
    try {
      bytes = await writeOmPdfBytes(html, 'T', { loadSymbolFont: () => Promise.resolve(null) });
    } finally {
      vi.useRealTimers();
    }
    const pdf = await PDFDocument.load(bytes);
    const parts: string[] = [];
    pdf.getPages().forEach((page) => {
      const contents = page.node.get(PDFName.of('Contents'));
      const refs = contents instanceof PDFRef ? [contents] : (pdf.context.lookup(contents) as unknown as { asArray(): PDFRef[] }).asArray();
      refs.forEach((r) => {
        const ops = Buffer.from(decodePDFRawStream(pdf.context.lookup(r) as PDFRawStream).decode()).toString('latin1');
        for (const m of ops.matchAll(/<([0-9A-Fa-f]*)> Tj/g)) parts.push(Buffer.from(m[1], 'hex').toString('latin1'));
      });
    });
    return parts.join(' ').replace(/\s+/g, ' ');
  }

  it('prints every row and the closed-up numbers with all four options on', async () => {
    const text = await printed(manual(withTableOptions(checklistTable(), ALL)));
    ['Pumps', 'Pump 1 | Check seal | Weekly', 'Valves', 'Valve 1 | Exercise | Monthly', 'Table 1-2 A'].forEach((s) =>
      expect(text).toContain(s)
    );
    expect(text).toMatch(/Table 1-1\W+Pump data/);
    expect(text).not.toContain('Table 1-3');
    expect(text).not.toMatch(/Inspection Checklist Table/);
  });
});

describe('editor table options', () => {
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
  const media = (t: SectionTable): SectionMedia => ({ images: [], tables: [t], alerts: [] });
  async function mount(t: SectionTable, onChange: (m: SectionMedia) => void) {
    await act(async () => root.render(createElement(SectionMediaControls, { media: media(t), onChange })));
  }
  async function pick(label: string) {
    await act(async () => (host.querySelector('button[aria-label="Table options"]') as HTMLButtonElement).click());
    const item = [...document.querySelectorAll('[role="menuitemcheckbox"]')].find((b) => b.textContent?.includes(label)) as HTMLButtonElement;
    expect(item, label).toBeDefined();
    await act(async () => item.click());
  }

  it.each([
    ['Checklist style', { tableStyle: 'checklist' }],
    ['Keep on one page', { keepTogether: true }],
    ['Show table number', { numbered: false }],
  ] as const)('%s sets the option and clearing it removes the field', async (label, patch) => {
    const seen: SectionMedia[] = [];
    await mount(checklistTable(), (m) => seen.push(m));
    await pick(label);
    expect(seen[0].tables[0]).toEqual({ ...checklistTable(), ...patch });
    await mount(seen[0].tables[0], (m) => seen.push(m));
    await pick(label);
    expect(seen[1].tables[0]).toEqual(checklistTable());
  });

  it('has no title-row alignment option; a stored left still shows title rows bold and centered', async () => {
    await mount(withTableOptions(checklistTable(), { titleAlign: 'left', numbered: false }), () => {});
    await act(async () => (host.querySelector('button[aria-label="Table options"]') as HTMLButtonElement).click());
    const labels = [...document.querySelectorAll('[role="menuitemcheckbox"],[role="menuitem"]')].map((b) => b.textContent || '');
    expect(labels.some((l) => /left-aligned|title rows/i.test(l))).toBe(false);
    await act(async () => (host.querySelector('button[aria-label="Table options"]') as HTMLButtonElement).click());
    const titleInputs = [...host.querySelectorAll('input')].filter((i) => i.value === 'Pumps' || i.value === 'Valves');
    expect(titleInputs).toHaveLength(2);
    titleInputs.forEach((i) => {
      expect(i.className).toContain('text-center');
      expect(i.className).toContain('font-bold');
      expect(i.className).not.toContain('text-left');
    });
    expect(host.querySelector('input[placeholder="Title (not numbered)"]')).not.toBeNull();
  });

  it('a stored "false" string shows Keep on one page unchecked', async () => {
    await mount({ ...checklistTable(), keepTogether: 'false' } as unknown as SectionTable, () => {});
    await act(async () => (host.querySelector('button[aria-label="Table options"]') as HTMLButtonElement).click());
    const item = [...document.querySelectorAll('[role="menuitemcheckbox"]')].find((b) => b.textContent?.includes('Keep on one page'));
    expect(item?.getAttribute('aria-checked')).toBe('false');
  });

  it('a table of contents has no table options', async () => {
    await mount({ id: 'toc', variant: 'toc', title: '', headers: ['A'], rows: [['x']] } as SectionTable, () => {});
    expect(host.querySelector('button[aria-label="Table options"]')).toBeNull();
  });
});
