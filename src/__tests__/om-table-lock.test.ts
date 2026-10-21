// @vitest-environment jsdom
// Lock table: the flag (only a stored true locks), the builder (plain fixed table, controls hidden, Locked chip
// with Unlock), and output (locked prints exactly like unlocked). Also: an empty section body or text box above a
// table prints nothing.
import * as React from 'react';
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'fs';
import { createHash } from 'crypto';
import { SectionMediaControls } from '@/components/SectionMediaControls';
import { SoloPageCard } from '@/components/OmBuilderCanvas';
import { isTableLocked, withTableLocked, type MediaMap, type SectionMedia, type SectionTable } from '@/lib/om-media';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { writeOmPdfBytes } from '@/lib/om-pdf-write';
import type { CustomSection } from '@/components/OmSectionInsert';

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

async function mount(tbl: SectionTable) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const state: { media: SectionMedia } = { media: { images: [], alerts: [], tables: [tbl], blockOrder: [{ kind: 'table', id: tbl.id }] } };
  function Harness() {
    const [media, setMedia] = useState(state.media);
    return createElement(SectionMediaControls, {
      media,
      editorOnly: true,
      onChange: (next: SectionMedia) => {
        state.media = next;
        setMedia(next);
      },
    });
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
const EDIT_BUTTONS = ['+ Row', '+ Column', '+ Header', '+ Title row', 'Remove count', 'Delete table', 'Lock table', '↑', '↓'];
function expectEditor(host: Element) {
  const shown = buttons(host);
  EDIT_BUTTONS.forEach((b) => expect(shown, b).toContain(b));
  expect(host.querySelector('select[aria-label="Symbol"]')).toBeTruthy();
  expect(host.querySelectorAll('input[type="range"]').length).toBeGreaterThan(0);
  expect(host.querySelectorAll('button[aria-label="Cell options"]').length).toBeGreaterThan(0);
  expect(host.querySelectorAll('button[aria-label="Row options"]').length).toBeGreaterThan(0);
  expect(host.querySelectorAll('textarea').length).toBeGreaterThan(0);
  expect(host.querySelector('[data-testid="table-locked-chip"]')).toBeNull();
}
function expectLocked(host: Element) {
  const shown = buttons(host);
  EDIT_BUTTONS.forEach((b) => expect(shown, b).not.toContain(b));
  expect(host.querySelector('select')).toBeNull();
  expect(host.querySelectorAll('input[type="range"]').length).toBe(0);
  expect(host.querySelectorAll('[aria-haspopup], button[aria-label$="options"]').length).toBe(0);
  // read-only: no text fields at all; choices show as disabled boxes
  expect(host.querySelectorAll('textarea, input:not([type="checkbox"])').length).toBe(0);
  expect([...host.querySelectorAll('input[type="checkbox"]')].every((c) => (c as HTMLInputElement).disabled)).toBe(true);
  const chip = host.querySelector('[data-testid="table-locked-chip"]');
  expect(chip?.textContent).toContain('Locked');
  expect(shown).toEqual(['Unlock']);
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
    await click(host.querySelector('button[aria-label="Unlock table"]'));
    expect('locked' in state.media.tables[0]).toBe(false);
    expect(state.media.tables[0]).toEqual(table());
    expectEditor(host);
  });

  it('a locked table shows as a plain fixed table with its text, widths and title', async () => {
    const { host } = await mount(table({ locked: true }));
    expectLocked(host);
    const tbl = host.querySelector('[data-table-locked="tbl_lock1"] table') as HTMLTableElement;
    expect(tbl.style.tableLayout).toBe('fixed');
    expect([...tbl.querySelectorAll('col')].map((c) => (c as HTMLElement).style.width)).toEqual(['40%', '30%', '30%']);
    expect([...tbl.querySelectorAll('th')].map((th) => th.textContent)).toEqual(['Date: MM/DD/YEAR', '__/__/___', 'Bold head']);
    expect(tbl.querySelectorAll('th')[2].className).toContain('font-bold');
    const rows = [...tbl.querySelectorAll('tbody tr')];
    expect(rows.map((r) => r.children.length)).toEqual([3, 1, 3]);
    expect(rows[1].querySelector('td')?.getAttribute('colspan')).toBe('3');
    expect(rows[1].textContent).toBe('Section A');
    expect(rows[2].children[1].textContent).toBe('12');
    expect(rows[2].children[1].className).toContain('font-bold');
    const boxes = [...rows[2].children[2].querySelectorAll('input[type="checkbox"]')] as HTMLInputElement[];
    expect(boxes.map((b) => [b.checked, b.disabled])).toEqual([[true, true], [false, true]]);
    expect(rows[2].children[2].textContent).toBe('PickYesNo');
    expect(host.textContent).toContain('Cleaning log');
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
        root.render(createElement(SoloPageCard, { page, media, projectType: 'TRT', onMediaChange: () => {}, onPatch: () => {}, onRemove: () => {}, onAddBeside: () => {} }));
      });
      // the page's own body block keeps its arrows; count the table block's
      const card = host.querySelector('[id="om-sec-c9999997p"]') as Element;
      const block = [...card.children].find((d) => d.querySelector('table'));
      expect(block).toBeTruthy();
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
const book = (content: string, media: Partial<SectionMedia>) =>
  buildOmDocumentHtml({
    ctx: ctx as never,
    cover: emptyCover(),
    revisionRows: defaultRevisionRows(ctx as never),
    fields,
    fixed: tpl.fixed,
    customSections: { 5: [{ id: SEC, sectionNum: '5.14', title: 'RO Cleaning Log Sheet', level: 2, content, insertAfter: '5.13' } as CustomSection] },
    mediaMap: { [SEC]: { images: [], alerts: [], pdfs: [], hmiPlates: [], tables: [], ...media } } as MediaMap,
    sectionOverrides: emptySectionOverrides(),
  } as never);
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
