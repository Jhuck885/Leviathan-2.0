// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createHash } from 'node:crypto';
import { PDFDocument, PDFName, PDFRawStream, PDFRef, decodePDFRawStream } from 'pdf-lib';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { withTableOptions, type MediaMap, type SectionMedia, type SectionTable } from '@/lib/om-media';
import { buildPrintCss, installTheadRunningHeader } from '@/lib/om-pdf-export';
import { writeOmPdfBytes } from '@/lib/om-pdf-write';
import { SectionMediaControls } from '@/components/SectionMediaControls';
import { atRevisionDate } from './fixtures/revision-date';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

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
function manual(checklist: SectionTable): string {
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
    sectionOverrides: emptySectionOverrides(),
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
const block = (doc: Document, id: 'tck' | 't12' | 't13' = 'tck') => doc.querySelectorAll('.om-table-block')[['tck', 't12', 't13'].indexOf(id)];
const captions = (html: string) => [...parse(html).querySelectorAll('p.om-table-title')].map((p) => p.textContent);

// buildOmDocumentHtml(manual(checklistTable())) on main 7977044, before the table options existed.
const MAIN_HASH = '3d30c0925eac829b6403dc21ef96dd841461aeae6a9a71b587f02c510829f20e';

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

describe('titleAlign left', () => {
  it('starts title rows at the left edge and leaves the rest centered', () => {
    const doc = parse(manual(withTableOptions(checklistTable(), { titleAlign: 'left' })));
    const t = block(doc)!.querySelector('table')!;
    const titleCells = [...t.querySelectorAll('td[colspan]')] as HTMLElement[];
    expect(titleCells.map((c) => c.style.textAlign)).toEqual(['left', 'left']);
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
  function printShell(table: SectionTable): Document {
    const doc = parse(manual(table));
    installTheadRunningHeader(doc);
    return doc;
  }
  const rowOf = (doc: Document, sel: string) => doc.querySelector(sel)!.closest('table.om-print-shell > tbody > tr') as HTMLElement;

  it('keeps the table, with its heading, in one print row', () => {
    const doc = printShell(withTableOptions(checklistTable(), { keepTogether: true }));
    const row = rowOf(doc, '.om-table-keep');
    expect(row.className).toBe('om-shell-keep');
    expect(row.textContent).toContain('Inspection Checklist');
    // Other tables still flow.
    expect(rowOf(doc, '.om-table-block:not(.om-table-keep)').className).toBe('om-shell-flow');
  });

  it('without the option the table flows apart from its heading as before', () => {
    const doc = printShell(checklistTable());
    const row = rowOf(doc, '.om-table-block');
    expect(row.className).toBe('om-shell-flow');
    expect(row.textContent).not.toContain('Inspection Checklist');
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
    ['Title rows left-aligned', { titleAlign: 'left' }],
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

  it('shows left-aligned title rows and an unnumbered title placeholder', async () => {
    await mount(withTableOptions(checklistTable(), { titleAlign: 'left', numbered: false }), () => {});
    const titleInputs = [...host.querySelectorAll('input')].filter((i) => i.value === 'Pumps' || i.value === 'Valves');
    expect(titleInputs).toHaveLength(2);
    titleInputs.forEach((i) => expect(i.className).toContain('text-left'));
    expect(host.querySelector('input[placeholder="Title (not numbered)"]')).not.toBeNull();
  });

  it('a table of contents has no table options', async () => {
    await mount({ id: 'toc', variant: 'toc', title: '', headers: ['A'], rows: [['x']] } as SectionTable, () => {});
    expect(host.querySelector('button[aria-label="Table options"]')).toBeNull();
  });
});
