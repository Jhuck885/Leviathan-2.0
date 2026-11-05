// @vitest-environment jsdom
// Lock table: the flag (only a stored true locks), the builder (a locked table shows the same HTML print draws,
// controls hidden, Locked chip with Unlock, focus moves to the counterpart button, the section's Attachment Index
// button leaves a locked index alone), and output (locked prints exactly like unlocked). Also: an empty section
// body or text box above a table prints nothing.
import * as React from 'react';
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'fs';
import { createHash } from 'crypto';
import { SectionMediaControls } from '@/components/SectionMediaControls';
import { TablePrintContext, captionLookup, type TablePrintContextValue } from '@/components/om-table-print-context';
import { renderPageTableHtml, renderSectionTableHtml } from '@/lib/om-preview-media';
import { SoloPageCard } from '@/components/OmBuilderCanvas';
import { isTableLocked, withTableLocked, withTableOptions, tableHeaderBlue, type MediaMap, type SectionMedia, type SectionTable } from '@/lib/om-media';
import { buildDocumentTableCaptions, buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { writeOmPdfBytes } from '@/lib/om-pdf-write';
import type { CustomSection } from '@/components/OmSectionInsert';
import { itemLabel, sectionMenuItems } from './fixtures/section-menu';

const g = globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean; React: typeof React; CSS?: { escape?: (s: string) => string } };
g.IS_REACT_ACT_ENVIRONMENT = true;
g.React = React;
if (!g.CSS?.escape) g.CSS = { ...(g.CSS || {}), escape: (s: string) => s };

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
});

const table = (extra: Partial<SectionTable> = {}): SectionTable => ({
  id: 'tbl_lock1',
  title: 'Cleaning log',
  headers: ['Date: MM/DD/YEAR', '__/__/___', '{b}Bold head{/b}'],
  rows: [
    ['Stage/Pass Cleaned', 'A', 'B'],
    ['Section A', '', ''],
    ['TDS of Permeate', '{b}12{/b}', 'Pick\n{check:on}Yes\n{check:off}No'],
  ],
  rowKinds: ['data', 'header', 'data'],
  colWidths: [40, 30, 30],
  ...extra,
});

const BLUE = '#1565A3';
async function mount(tbl: SectionTable, opts: { tables?: SectionTable[]; editorOnly?: boolean; print?: TablePrintContextValue | null; blue?: string } = {}) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const tables = opts.tables || [tbl];
  const state: { media: SectionMedia } = { media: { images: [], alerts: [], tables, blockOrder: tables.map((t) => ({ kind: 'table' as const, id: t.id })) } };
  function Harness() {
    const [media, setMedia] = useState(state.media);
    const controls = createElement(SectionMediaControls, {
      media,
      headerBlue: opts.blue || BLUE,
      editorOnly: opts.editorOnly ?? true,
      onChange: (next: SectionMedia) => {
        state.media = next;
        setMedia(next);
      },
    });
    return opts.print === undefined ? controls : createElement(TablePrintContext.Provider, { value: opts.print }, controls);
  }
  await act(async () => {
    root = createRoot(host);
    root.render(createElement(Harness));
  });
  return { host, state };
}
const buttons = (host: Element) => [...host.querySelectorAll('button')].map((b) => (b.textContent || '').trim());
async function click(el: Element | null | undefined) {
  expect(el).toBeTruthy();
  await act(async () => {
    (el as HTMLElement).click();
    await new Promise((r) => setTimeout(r, 0));
  });
}
const byText = (host: Element, text: string) => [...host.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === text);
const EDIT_BUTTONS = ['+ Row', '+ Column', '+ Header', '+ Title row', 'Remove count', 'Delete table', 'Lock table'];
const MOVE_BUTTONS = ['↑', '↓'];
function expectEditor(host: Element) {
  const shown = buttons(host);
  [...EDIT_BUTTONS, ...MOVE_BUTTONS].forEach((b) => expect(shown, b).toContain(b));
  expect(host.querySelector('select[aria-label="Symbol"]')).toBeTruthy();
  expect(host.querySelectorAll('input[type="range"]').length).toBeGreaterThan(0);
  expect(host.querySelectorAll('button[aria-label="Cell options"]').length).toBeGreaterThan(0);
  expect(host.querySelectorAll('button[aria-label="Row options"]').length).toBeGreaterThan(0);
  expect(host.querySelectorAll('textarea, [data-om-rich-cell]').length).toBeGreaterThan(0);
  expect(host.querySelector('[data-testid="table-locked-chip"]')).toBeNull();
}
function expectLocked(host: Element) {
  const shown = buttons(host);
  EDIT_BUTTONS.forEach((b) => expect(shown, b).not.toContain(b));
  expect(host.querySelector('select')).toBeNull();
  expect(host.querySelectorAll('input[type="range"]').length).toBe(0);
  expect(host.querySelectorAll('[aria-haspopup], button[aria-label$="options"]').length).toBe(0);
  // read-only: no form fields at all (choices print as drawn boxes)
  expect(host.querySelectorAll('textarea, input, select, [contenteditable]').length).toBe(0);
  const chip = host.querySelector('[data-testid="table-locked-chip"]');
  expect(chip?.textContent).toContain('Locked');
  // MoveButtons stay: lock blocks content edits, not reordering among section blocks.
  expect(shown).toEqual([...MOVE_BUTTONS, 'Unlock']);
}

describe('flag', () => {
  it('only a stored true locks', () => {
    expect(isTableLocked({ locked: true })).toBe(true);
    for (const v of ['false', 'true', 1, 0, null, undefined, {}, false]) expect(isTableLocked({ locked: v as never }), String(v)).toBe(false);
    expect(isTableLocked(undefined)).toBe(false);
  });
  it('unlock removes the flag, so an unlocked table is stored as before', () => {
    const t = table();
    const on = withTableLocked(t, true);
    expect(on.locked).toBe(true);
    expect(t).not.toHaveProperty('locked');
    const off = withTableLocked(on, false);
    expect(off).toEqual(t);
    expect('locked' in off).toBe(false);
  });
});

describe('builder', () => {
  it('Lock table hides every editing control; Unlock brings them back', async () => {
    const { host, state } = await mount(table());
    expectEditor(host);
    await click(byText(host, 'Lock table'));
    expect(state.media.tables[0].locked).toBe(true);
    expectLocked(host);
    // focus moves to the button that replaced the one clicked
    expect(document.activeElement).toBe(host.querySelector('button[aria-label="Unlock table"]'));
    await click(host.querySelector('button[aria-label="Unlock table"]'));
    expect('locked' in state.media.tables[0]).toBe(false);
    expect(state.media.tables[0]).toEqual(table());
    expectEditor(host);
    expect(document.activeElement).toBe(byText(host, 'Lock table'));
  });

  it('a locked table shows the HTML print draws for it (section: with its caption; page: without)', async () => {
    const t = table({ locked: true });
    const { host } = await mount(t, { print: { captionFor: (id) => (id === t.id ? 'Table 5-5 – Cleaning log' : undefined) } });
    expectLocked(host);
    const view = host.querySelector('[data-table-locked="tbl_lock1"] [data-testid="table-locked-print"]') as HTMLElement;
    const parse = (html: string) => {
      const d = document.createElement('div');
      d.innerHTML = html;
      return d.innerHTML;
    };
    expect(view.innerHTML).toBe(parse(renderSectionTableHtml(t, BLUE, 'Table 5-5 – Cleaning log')));
    expect(view.querySelector('.om-table-title')?.textContent).toBe('Table 5-5 – Cleaning log');
    act(() => root?.unmount());
    // a page ignores any caption (it prints without one)
    const page = await mount(t, { print: { page: true, captionFor: () => 'Table 5-5 – Cleaning log' } });
    const pageView = page.host.querySelector('[data-testid="table-locked-print"]') as HTMLElement;
    expect(pageView.innerHTML).toBe(parse(renderPageTableHtml(t, BLUE)));
    expect(pageView.querySelector('.om-table-title')?.textContent).toBe('Cleaning log');
  });

  it('a locked table keeps the print formatting: bold/italic/underline/colour, links, banner rows, choices, cell alignment', async () => {
    const t = table({
      locked: true,
      rows: [
        ['Use {b}only{/b} MCI parts', '{i}ital{/i} [link](https://x.y)', '{u}under{/u} {color:#FF0000}red{/color}'],
        ['Section A', '', ''],
        ['TDS of Permeate', '{b}12{/b}', 'Pick\n{check:on}Yes\n{check:off}No'],
      ],
      cellAlign: [['left', 'center', 'right'], ['left', 'left', 'left'], ['right', 'center', 'left']],
    });
    const { host } = await mount(t);
    const tbl = host.querySelector('[data-testid="table-locked-print"] table') as HTMLTableElement;
    expect(tbl.style.tableLayout).toBe('fixed');
    expect([...tbl.querySelectorAll('col')].map((c) => (c as HTMLElement).style.width)).toEqual(['40%', '30%', '30%']);
    expect(tbl.textContent).not.toMatch(/\{\/?[biu]\}|\{\/?color|\]\(|\{check/);
    const rows = [...tbl.querySelectorAll('tbody tr')];
    expect(rows.map((r) => r.children.length)).toEqual([3, 1, 3]);
    expect(rows[0].querySelector('strong')?.textContent).toBe('only');
    expect(rows[0].children[1].querySelector('em')?.textContent).toBe('ital');
    const link = rows[0].children[1].querySelector('a') as HTMLAnchorElement;
    expect([link.getAttribute('href'), link.target, link.textContent]).toEqual(['https://x.y', '_blank', 'link']);
    expect(rows[0].children[2].querySelector('u, [style*="underline"]')?.textContent).toBe('under');
    expect(rows[0].children[2].innerHTML.toLowerCase()).toContain('#ff0000');
    expect(rows[1].children[0].getAttribute('colspan')).toBe('3');
    expect(rows[1].textContent).toBe('Section A');
    expect(rows[2].children[1].querySelector('strong')?.textContent).toBe('12');
    expect(rows[2].children[2].textContent).toContain('Yes');
    expect(rows[2].children[2].textContent).toContain('✓');
    // cell alignment, as stored per cell
    const align = (ri: number) => [...rows[ri].children].map((td) => (td as HTMLElement).style.textAlign);
    expect(align(0)).toEqual(['left', 'center', 'right']);
    expect(align(2)).toEqual(['right', 'center', 'left']);
    expect(tbl.querySelectorAll('th')[2].querySelector('strong')?.textContent).toBe('Bold head');
  });

  it("a stored string 'false' does not lock", async () => {
    const { host } = await mount(table({ locked: 'false' as never }));
    expectEditor(host);
  });

  it('a locked table on a full page has no move arrows; unlocked it has', async () => {
    const page = { id: 'c9999997p', sectionNum: '0', title: 'P', level: 1, content: '', page: true } as CustomSection;
    const render = async (locked: boolean) => {
      const host = document.createElement('div');
      document.body.appendChild(host);
      const t = locked ? table({ locked: true }) : table();
      const media = { images: [], alerts: [], tables: [t], pdfs: [], hmiPlates: [], pageFlow: [{ kind: 'table' as const, id: t.id }] } as SectionMedia;
      await act(async () => {
        root?.unmount();
        root = createRoot(host);
        // the builder's section caption numbering is around it; a full page still prints its table without a caption
        root.render(createElement(TablePrintContext.Provider, { value: { captionFor: () => 'Table 9-9 – Cleaning log' } }, createElement(SoloPageCard, { page, media, projectType: 'TRT', onMediaChange: () => {}, onPatch: () => {}, onRemove: () => {}, onAddBeside: () => {} })));
      });
      // the page's own body block keeps its arrows; count the table block's
      const card = host.querySelector('[id="om-sec-c9999997p"]') as Element;
      const block = [...card.children].find((d) => d.querySelector('table'));
      expect(block).toBeTruthy();
      if (locked) expect(block!.querySelector('[data-testid="table-locked-print"] .om-table-title')?.textContent).toBe('Cleaning log');
      return block!.querySelectorAll(':scope > div > button[title="Move up"], :scope > div > button[title="Move down"]').length;
    };
    expect(await render(false)).toBeGreaterThan(0);
    expect(await render(true)).toBe(0);
  });
});

// ---- output ----
const ctx = { documentNumber: 'MCI-TRT-9999997-OMM-REV0', projectType: 'TRT', projectNumber: '9999997', docType: 'OMM', wetTemplateId: 'plh-goby', client: 'E2E 9999997' };
const tpl = getOmTemplate('TRT', { wetTemplateId: 'plh-goby', documentNumber: ctx.documentNumber } as never);
const fields: Record<string, string> = {};
tpl.fixed.forEach(([id]) => (fields[id] = `Body of ${id}.`));
const SEC = 'c9999997513';
const bookOpts = (content: string, media: Partial<SectionMedia>) =>
  ({
    ctx: ctx as never,
    cover: emptyCover(),
    revisionRows: defaultRevisionRows(ctx as never),
    fields,
    fixed: tpl.fixed,
    customSections: { 5: [{ id: SEC, sectionNum: '5.14', title: 'RO Cleaning Log Sheet', level: 2, content, insertAfter: '5.13' } as CustomSection] },
    mediaMap: { [SEC]: { images: [], alerts: [], pdfs: [], hmiPlates: [], tables: [], ...media } } as MediaMap,
    sectionOverrides: emptySectionOverrides(),
  }) as Parameters<typeof buildOmDocumentHtml>[0];
const book = (content: string, media: Partial<SectionMedia>) => buildOmDocumentHtml(bookOpts(content, media));
const FONT = new Uint8Array(readFileSync('public/fonts/dejavu/DejaVuSans.ttf'));
const sha = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex');
async function textPdf(h: string) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-20T12:00:00Z'));
  try {
    return sha(await writeOmPdfBytes(h, 'T', { loadSymbolFont: () => Promise.resolve(FONT) }));
  } finally {
    vi.useRealTimers();
  }
}
const tableOnly = (t: SectionTable) => ({ tables: [t], blockOrder: [{ kind: 'table' as const, id: t.id }] });

describe('output', () => {
  it('locked prints exactly like unlocked (export HTML and text PDF), and so does a stored "false"', async () => {
    const base = book('Body.', tableOnly(table()));
    expect(base).toContain('Cleaning log');
    expect(book('Body.', tableOnly(table({ locked: true })))).toBe(base);
    expect(book('Body.', tableOnly(table({ locked: 'false' as never })))).toBe(base);
    expect(base).not.toMatch(/locked/i);
    const pdf = await textPdf(base);
    expect(await textPdf(book('Body.', tableOnly(table({ locked: true }))))).toBe(pdf);
  }, 30000);

  it('an empty body or an empty text box above a table prints nothing: the table follows the heading', async () => {
    const none = book('', tableOnly(table()));
    const doc = new DOMParser().parseFromString(none, 'text/html');
    const head = doc.querySelector('[data-sec="5.14"]') as Element;
    expect(head.nextElementSibling?.className).toBe('om-table-block');
    const t = table();
    const variants = [
      book('   ', tableOnly(t)),
      book('\n\n  \n', tableOnly(t)),
      book('\t\u00a0\n', tableOnly(t)),
      book('', { tables: [t], textBoxes: [{ id: 'tb1', content: '', align: 'left', border: true }], blockOrder: [{ kind: 'box', id: 'tb1' }, { kind: 'table', id: t.id }] }),
      book('', { tables: [t], textBoxes: [{ id: 'tb1', content: ' \n ', align: 'left', border: true }], blockOrder: [{ kind: 'table', id: t.id }] }),
    ];
    variants.forEach((v, i) => expect(v, `variant ${i}`).toBe(none));
    expect(none).not.toMatch(/om-text-box|om-blank/);
    const pdf = await textPdf(none);
    for (const v of variants) expect(await textPdf(v)).toBe(pdf);
    // control: a real body does print between the heading and the table
    const withBody = new DOMParser().parseFromString(book('Real text.', tableOnly(t)), 'text/html');
    expect((withBody.querySelector('[data-sec="5.14"]') as Element).nextElementSibling?.className).toContain('om-indent');
  }, 60000);
});

describe('locked view vs the printed manual', () => {
  it('the locked view is the table block the manual prints, caption included (Table M-N from the same numbering)', async () => {
    const t = table({ locked: true, rows: [['Use {b}only{/b} MCI parts', 'See {xref:c9999997513}', '{i}ital{/i} [link](https://x.y)'], ['Section A', '', ''], ['x', 'y', 'z']] });
    const opts = bookOpts('', tableOnly(t));
    const captions = buildDocumentTableCaptions(opts);
    expect(captions.get(`${SEC}::${t.id}`)).toMatch(/^Table 5-\d+ – Cleaning log$/);
    const printed = new DOMParser().parseFromString(buildOmDocumentHtml(opts), 'text/html');
    const block = (printed.querySelector('[data-sec="5.14"]') as Element).nextElementSibling as Element;
    expect(block.className).toBe('om-table-block');
    // the builder passes each section the manual's header blue (tableHeaderBlue(projectType))
    const { host } = await mount(t, { print: { captionFor: captionLookup(captions) }, blue: tableHeaderBlue('TRT') });
    const view = host.querySelector('[data-testid="table-locked-print"]') as HTMLElement;
    const d = document.createElement('div');
    d.innerHTML = block.outerHTML;
    expect(view.innerHTML).toBe(d.innerHTML);
    expect(view.querySelector('.om-table-title')?.textContent).toBe(captions.get(`${SEC}::${t.id}`));
  });

  it('captionLookup: by table id, none for an id found in two sections', () => {
    const look = captionLookup(new Map([['s5_1::a', 'Table 5-1'], ['c1::b', 'Table 5-2'], ['c2::b', 'Table 5-3']]));
    expect([look('a'), look('b'), look('zz')]).toEqual(['Table 5-1', undefined, undefined]);
  });
});

describe('section toolbar: + Attachment Index (TOC)', () => {
  const toc = (id: string, extra: Partial<SectionTable> = {}): SectionTable => ({
    id,
    title: '',
    variant: 'toc',
    headers: ['Attachment', 'Page'],
    rows: [['Drawing A', '3']],
    rowKinds: ['data'],
    ...extra,
  });
  const addBtn = async (host: Element) => (await sectionMenuItems(host)).find((b) => itemLabel(b) === 'Attachment index (TOC)') as HTMLButtonElement;

  it('never adds a row to a locked index; the button is off while the only index is locked', async () => {
    const locked = toc('toc_l', { locked: true });
    const { host, state } = await mount(locked, { editorOnly: false });
    const btn = await addBtn(host);
    expect(btn).toBeTruthy();
    expect(btn.getAttribute('aria-disabled')).toBe('true');
    expect(btn.title).toMatch(/locked/i);
    await act(async () => {
      btn.click();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(state.media.tables).toEqual([locked]);
  });

  it('adds the row to an unlocked index next to a locked one', async () => {
    const locked = toc('toc_l', { locked: true });
    const open = toc('toc_u');
    const { host, state } = await mount(locked, { editorOnly: false, tables: [locked, open] });
    const btn = await addBtn(host);
    expect(btn.getAttribute('aria-disabled')).toBeNull();
    await click(btn);
    expect(state.media.tables[0]).toEqual(locked);
    expect(state.media.tables[1].rows.length).toBe(2);
  });

  it('unlocked index: still appends a row (as before)', async () => {
    const { host, state } = await mount(toc('toc_u'), { editorOnly: false });
    const btn = await addBtn(host);
    expect(btn.getAttribute('aria-disabled')).toBeNull();
    await click(btn);
    expect(state.media.tables[0].rows.length).toBe(2);
  });
});

describe('locked table with table options', () => {
  const OPTS = { titleAlign: 'left', tableStyle: 'checklist', keepTogether: true, numbered: false } as const;
  it('the option fields and the lock survive each other, in either order', () => {
    const t = table();
    const a = withTableLocked(withTableOptions(t, OPTS), true);
    const b = withTableOptions(withTableLocked(t, true), OPTS);
    for (const x of [a, b]) expect(x).toMatchObject({ ...OPTS, locked: true });
    expect(a).toEqual(b);
    // Turning the options off keeps the lock; unlocking keeps the options.
    const off = withTableOptions(a, { titleAlign: undefined, tableStyle: undefined, keepTogether: undefined, numbered: undefined });
    expect(off).toEqual(withTableLocked(t, true));
    expect(withTableLocked(a, false)).toEqual(withTableOptions(t, OPTS));
  });
  it('the locked view draws the checklist table with no caption when the table is unnumbered', async () => {
    const t = withTableLocked(withTableOptions(table({ rowKinds: ['data', 'title', 'data'] }), OPTS), true);
    const opts = bookOpts('', tableOnly(t));
    const captions = buildDocumentTableCaptions(opts);
    expect(captions.has(`${SEC}::${t.id}`)).toBe(false);
    const { host } = await mount(t, { print: { captionFor: captionLookup(captions) }, blue: tableHeaderBlue('TRT') });
    const view = host.querySelector('[data-testid="table-locked-print"]') as HTMLElement;
    expect(view.querySelector('table.om-tbl-checklist')).toBeTruthy();
    expect(view.querySelector('.om-table-keep')).toBeTruthy();
    // A stored titleAlign left is ignored: title rows are header rows, bold and centered.
    expect(view.querySelector('tr.om-tbl-group td')?.getAttribute('style')).toContain('text-align:center');
    expect(view.textContent).not.toMatch(/Table \d+-\d+/);
    // The title prints as the table's own title, without a number.
    expect(view.querySelector('.om-table-title')?.textContent).toBe('Cleaning log');
    expect(buttons(host)).toEqual([...MOVE_BUTTONS, 'Unlock']);
  });
});
