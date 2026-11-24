// @vitest-environment jsdom
// The front-matter Revision History and Issue Legend are regular tables: old books' stored rows load
// as one (in memory only, nothing rewritten), the regular table editor edits them, and print and the
// text PDF draw them like any other table.
import * as React from 'react';
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PDFDocument, PDFName, PDFRawStream, PDFRef, decodePDFRawStream } from 'pdf-lib';
import {
  ISSUE_LEGEND_TABLE_ID,
  REVISION_TABLE_ID,
  appendRevisionRows,
  defaultRevisionRows,
  emptyCover,
  issueLegendTable,
  legacyRevisionTable,
  renderRevisionPageHtml,
  revisionHistoryTable,
  revisionPageTable,
  revisionTableForCopy,
  withRevisionTable,
  type OmCoverData,
  type RevisionRow,
} from '@/lib/om-front-matter';
import { copyCover } from '@/lib/om-copy-reset';
import { mergeCoverRecords } from '@/lib/om-draft-merge';
import { unwrapBold } from '@/lib/om-rich-text';
import { WET_TABLE_BLUE, FLOWTRONEX_TABLE_BLUE, type SectionTable } from '@/lib/om-media';
import { renderPageTableHtml } from '@/lib/om-preview-media';
import { writeOmPdfBytes } from '@/lib/om-pdf-write';
import { OmCoverPanel } from '@/components/OmCoverPanel';
import { buildSectionTextEntries } from '@/components/om-builder-section-entries';
import { emptySectionOverrides } from '@/lib/om-section-overrides';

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

const OLD_ROWS: RevisionRow[] = [
  { issue: 'IFR', revision: '0.1', date: '03.04.2026', revisedSections: 'ALL', description: 'Initial draft for review' },
  { issue: 'IFA', revision: 'A', date: '04.05.2026', revisedSections: '3, 5', description: 'Client comments <incorporated> & fixed', rowAlign: 'center', extra: { c1: 'JH', c2: 'ok' } },
  { issue: '', revision: '', date: '', revisedSections: '', description: 'H{sub}2{/sub}O at 10{sup}3{/sup}' },
];
const OLD_COVER = {
  ...emptyCover(),
  revisionExtraColumns: [
    { id: 'c1', label: 'By' },
    { id: 'c2', label: 'Checked' },
  ],
  revisionHiddenColumns: ['revisedSections'],
  revisionHeaderLabels: { description: 'Change' },
  revisionTableWidth: 80,
  issueLegend: { title: 'Issue Legend', headers: ['Type', 'Meaning'], rows: [['IFR', 'For review'], ['IFC', 'For construction']], rowAlign: ['left', 'center'] },
} as unknown as OmCoverData;

const deep = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const plain = (tbl: SectionTable) => [tbl.headers.map((h) => unwrapBold(h)), ...tbl.rows.map((r) => r.map((c) => unwrapBold(c)))];

describe('old books load intact (in memory only)', () => {
  it('every visible column and every row keeps its text; hidden columns stay stored', () => {
    const rows = deep(OLD_ROWS);
    const cover = deep(OLD_COVER);
    const tbl = revisionHistoryTable(rows, cover);
    expect(tbl.id).toBe(REVISION_TABLE_ID);
    expect(plain(tbl)).toEqual([
      ['Issue', 'Revision', 'Date', 'Change', 'By', 'Checked'],
      ['IFR', '0.1', '03.04.2026', 'Initial draft for review', '', ''],
      ['IFA', 'A', '04.05.2026', 'Client comments <incorporated> & fixed', 'JH', 'ok'],
      ['', '', '', 'H{sub}2{/sub}O at 10{sup}3{/sup}', '', ''],
    ]);
    expect(tbl.headers).toHaveLength(6);
    // Issue column bold as the regular cell bold; empty cells stay empty.
    expect(tbl.rows[0][0]).not.toBe('IFR');
    expect(unwrapBold(tbl.rows[0][0])).toBe('IFR');
    expect(tbl.rows[2][0]).toBe('');
    // Old centred row is the regular per-cell alignment.
    expect(tbl.cellAlign?.[1].every((a) => a === 'center')).toBe(true);
    expect(tbl.cellAlign?.[0].every((a) => a === 'left')).toBe(true);
    expect(tbl.widthPct).toBe(80);
    // Nothing stored was touched.
    expect(rows).toEqual(OLD_ROWS);
    expect(cover).toEqual(OLD_COVER);
    expect('revisionTable' in cover).toBe(false);
  });

  it('a standard book is the five standard columns with the default revision date', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 9, 22, 12));
    try {
      const created = defaultRevisionRows({ revision: '0.1', revisionLabel: '' }, '2026-03-04T15:00:00Z');
      expect(created[0].date).toBe('03.04.2026');
      const tbl = revisionHistoryTable(created, emptyCover());
      expect(tbl.headers).toHaveLength(5);
      expect(tbl.colWidths).toEqual([10, 10, 12, 16, 52]);
      expect(plain(tbl)[1]).toEqual(['IFR', '0.1', '03.04.2026', 'ALL', 'Initial draft for review']);
      expect(revisionHistoryTable(defaultRevisionRows({ revision: '', revisionLabel: '' }), emptyCover()).rows[0][2]).toBe('10.22.2026');
    } finally {
      vi.useRealTimers();
    }
  });

  it('the issue legend loads as a table; deleted stays deleted; the standard one by default', () => {
    const legend = issueLegendTable(deep(OLD_COVER))!;
    expect(legend.id).toBe(ISSUE_LEGEND_TABLE_ID);
    expect(legend.title).toBe('Issue Legend');
    expect(plain(legend)).toEqual([['Type', 'Meaning'], ['IFR', 'For review'], ['IFC', 'For construction']]);
    expect(legend.cellAlign?.[1].every((a) => a === 'center')).toBe(true);
    expect(issueLegendTable({ ...emptyCover(), issueLegend: null } as never)).toBeNull();
    expect(plain(issueLegendTable(emptyCover())!)).toEqual([
      ['Revision Type', 'Definition'],
      ['IFR', 'ISSUED FOR REVIEW (INTERNAL/CLIENT)'],
      ['IFA', 'ISSUED FOR APPROVAL'],
    ]);
  });

  it('an edited (stored) table is what shows; the stored rows stay as they were', () => {
    const stored: SectionTable = { ...legacyRevisionTable(OLD_ROWS, OLD_COVER), rows: [['{b}X{/b}', 'B', 'C', 'D', 'E', 'F']] };
    const cover = { ...deep(OLD_COVER), revisionTable: stored } as OmCoverData;
    expect(revisionHistoryTable(OLD_ROWS, cover)).toBe(stored);
  });
});

describe('issuing a revision and copying a book', () => {
  const edited = (): SectionTable => ({
    ...legacyRevisionTable(OLD_ROWS, OLD_COVER),
    headers: ['Issue', 'Rev', 'Date', 'Change', 'By', 'New col'],
  });
  const issued: RevisionRow = { issue: 'IFA', revision: 'B', date: '10.22.2026', revisedSections: '', description: 'Issued revision', extra: { c1: 'VM' } };

  it('a new revision row lands under the columns that name it, Issue bold like the row above', () => {
    const next = appendRevisionRows(edited(), [issued], OLD_COVER);
    expect(next.rows).toHaveLength(4);
    expect(next.rows.slice(0, 3)).toEqual(edited().rows);
    const added = next.rows[3];
    expect(unwrapBold(added[0])).toBe('IFA');
    expect(added[0]).not.toBe('IFA');
    expect(added.slice(1)).toEqual(['B', '10.22.2026', 'Issued revision', 'VM', '']);
    expect(next.cellAlign).toHaveLength(4);
  });

  it('falls back to column position when a header names no revision field', () => {
    const tbl: SectionTable = { id: REVISION_TABLE_ID, title: '', headers: ['a', 'b', 'c'], rows: [] };
    const [row] = appendRevisionRows(tbl, [issued], emptyCover()).rows;
    expect(row.map((c) => unwrapBold(c))).toEqual(['IFA', 'B', '10.22.2026']);
    expect(row[0]).not.toBe('IFA');
  });

  it('a copy keeps the edited columns, not the rows, and shows its own first row', () => {
    const src = { ...deep(OLD_COVER), revisionTable: { ...edited(), merges: [{ r: 0, c: 0, rs: 2, cs: 1 }] } };
    const copied = copyCover(src, 'MCI-TRT-9999997-OMM-REV0') as unknown as OmCoverData;
    expect(copied.revisionTable?.headers).toEqual(edited().headers);
    expect(copied.revisionTable?.rows).toEqual([]);
    expect(copied.revisionTable?.merges).toBeUndefined();
    const first = defaultRevisionRows({ revision: '0', revisionLabel: 'Copied' }, '2026-10-22T15:00:00Z');
    expect(plain(revisionHistoryTable(first, copied))[1].slice(0, 4)).toEqual(['IFR', '0', '10.22.2026', 'Copied']);
    expect(revisionTableForCopy(undefined)).toBeUndefined();
    expect('revisionTable' in copyCover(deep(OLD_COVER), 'X')).toBe(false);
  });
});

describe('print', () => {
  const ctx = (projectType: string) => ({ documentNumber: 'MCI-TRT-9999997-OMM-REV0', projectType, description: '' });

  it('the revision page prints both tables with the regular table renderer and the brand header fill', () => {
    const html = renderRevisionPageHtml(ctx('TRT'), OLD_ROWS, OLD_COVER);
    expect(html).toContain(renderPageTableHtml(revisionPageTable(revisionHistoryTable(OLD_ROWS, OLD_COVER), 'history'), WET_TABLE_BLUE, { oneLine: true }));
    expect(html).toContain(renderPageTableHtml(revisionPageTable(issueLegendTable(OLD_COVER)!, 'legend'), WET_TABLE_BLUE, { oneLine: true }));
    expect(WET_TABLE_BLUE).toBe('#1F58A5');
    expect(html).toContain('#1F58A5');
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const text = doc.body.textContent || '';
    ['CLIENT COMMENTS <INCORPORATED> & FIXED', '04.05.2026', 'JH', 'FOR CONSTRUCTION', 'Revision History'].forEach((t) => expect(text).toContain(t));
    expect(doc.querySelector('sub')?.textContent).toBe('2');
    expect(doc.querySelector('sup')?.textContent).toBe('3');
    const ftx = renderRevisionPageHtml({ ...ctx('PS'), documentNumber: 'MCI-PS-9999997-OMM-REV0' }, OLD_ROWS, OLD_COVER);
    expect(ftx).toContain(FLOWTRONEX_TABLE_BLUE);
  });

  it('a deleted legend prints nothing', () => {
    const html = renderRevisionPageHtml(ctx('TRT'), OLD_ROWS, { ...OLD_COVER, issueLegend: null });
    expect(html).not.toContain('For construction');
  });
});

describe('text PDF', () => {
  async function printed(bytes: Uint8Array): Promise<string> {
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

  it('prints every revision row and the legend', async () => {
    const html = renderRevisionPageHtml({ documentNumber: 'MCI-TRT-9999997-OMM-REV0', projectType: 'TRT', description: '' }, OLD_ROWS, OLD_COVER);
    const text = await printed(await writeOmPdfBytes(html, 'T', { loadSymbolFont: () => Promise.resolve(null) }));
    ['Revision History', 'INITIAL DRAFT FOR REVIEW', '03.04.2026', '04.05.2026', 'JH', 'ISSUE LEGEND', 'FOR CONSTRUCTION'].forEach((t) => expect(text).toContain(t));
  });
});

describe('builder: the regular table editor', () => {
  async function mount(cover: OmCoverData, rows: RevisionRow[]) {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const state = { cover, rowCalls: 0 };
    function Harness() {
      const [c, setC] = useState(cover);
      return createElement(OmCoverPanel, {
        cover: c,
        onCoverChange: (next: OmCoverData) => {
          state.cover = next;
          setC(next);
        },
        revisionRows: rows,
        onRevisionChange: () => {
          state.rowCalls += 1;
        },
        documentNumber: 'MCI-TRT-9999997-OMM-REV0',
        projectType: 'TRT',
      });
    }
    await act(async () => {
      root = createRoot(host);
      root.render(createElement(Harness));
    });
    return { host, state };
  }
  const section = (host: Element) => {
    const h = [...host.querySelectorAll('h2')].find((el) => /Revision History/.test(el.textContent || ''))!;
    return h.closest('div')!.parentElement!;
  };
  const buttons = (el: Element) => [...el.querySelectorAll('button')].map((b) => (b.textContent || '').trim());

  it('shows the regular toolbar; + Row stores the table and leaves the stored rows alone', async () => {
    const rows = deep(OLD_ROWS);
    const { host, state } = await mount(deep(OLD_COVER), rows);
    const sec = section(host);
    const shown = buttons(sec);
    expect(shown).toContain('Table Functions');
    const fns = [...sec.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === 'Table Functions')!;
    await act(async () => {
      fns.click();
    });
    const menuItems = [...document.querySelectorAll('[role=menu] button')].map((b) => (b.textContent || '').trim());
    expect(menuItems).toEqual(['+ Row', '+ Column', '+ Header', '+ Title row']);
    expect(sec.querySelectorAll('button[aria-label="Cell options"]').length).toBeGreaterThan(0);
    expect(sec.querySelector('[data-testid="format-menu-trigger"]')).toBeTruthy();
    const text = sec.textContent || '';
    const cellText = [
      ...[...sec.querySelectorAll('textarea')].map((el) => (el as HTMLTextAreaElement).value),
      ...[...sec.querySelectorAll('[data-om-rich-cell]')].map((el) => el.textContent || ''),
    ];
    expect(cellText).toContain('Client comments <incorporated> & fixed');
    expect(text).not.toContain('undefined');
    const add = [...document.querySelectorAll<HTMLButtonElement>('[role=menu] button')].find((b) => (b.textContent || '').trim() === '+ Row')!;
    await act(async () => {
      add.click();
      await new Promise((r) => setTimeout(r, 0));
    });
    const stored = state.cover.revisionTable!;
    expect(stored.id).toBe(REVISION_TABLE_ID);
    expect(stored.rows).toHaveLength(4);
    expect(plain({ ...stored, rows: stored.rows.slice(0, 3) })).toEqual(plain(legacyRevisionTable(OLD_ROWS, OLD_COVER)));
    expect(rows).toEqual(OLD_ROWS);
    expect(state.rowCalls).toBe(0);
    expect(state.cover.revisionExtraColumns).toEqual(OLD_COVER.revisionExtraColumns);
  });
});

describe('review fixes', () => {
  const issued: RevisionRow = { issue: 'IFA', revision: 'B', date: '10.22.2026', revisedSections: '', description: 'Issued revision', extra: { c1: 'VM', c2: 'ok' } };
  // An added column headed like a standard one: a second "Date".
  const dupCover = { ...deep(OLD_COVER), revisionExtraColumns: [{ id: 'c1', label: 'By' }, { id: 'c2', label: 'Date' }] } as unknown as OmCoverData;

  it('a second column with a standard name does not take the standard field (revise and stored rows)', () => {
    const tbl = legacyRevisionTable(OLD_ROWS, dupCover);
    expect(tbl.headers.map((h) => unwrapBold(h))).toEqual(['Issue', 'Revision', 'Date', 'Change', 'By', 'Date']);
    expect(plain(tbl)[2]).toEqual(['IFA', 'A', '04.05.2026', 'Client comments <incorporated> & fixed', 'JH', 'ok']);
    const revised = appendRevisionRows(tbl, [issued], dupCover);
    expect(plain(revised)[4]).toEqual(['IFA', 'B', '10.22.2026', 'Issued revision', 'VM', 'ok']);
    // A copied table with that column: the stored rows come back the same way.
    const copied = { ...deep(dupCover), revisionTable: { ...tbl, rows: [] }, revisionTableCopied: true } as OmCoverData;
    expect(plain(revisionHistoryTable([issued], copied))[1]).toEqual(['IFA', 'B', '10.22.2026', 'Issued revision', 'VM', 'ok']);
  });

  it('deleting every row of an edited table stays empty after save and reload; a copy still shows its first row', () => {
    const shown = revisionHistoryTable(OLD_ROWS, OLD_COVER);
    const saved = deep(withRevisionTable(deep(OLD_COVER), { ...shown, rows: [] }));
    expect(revisionHistoryTable(OLD_ROWS, saved).rows).toEqual([]);
    // Copy: columns kept, its own first row shows; an edit after that clears the copy mark.
    const copied = copyCover(deep({ ...OLD_COVER, revisionTable: shown }), 'MCI-TRT-9999997-OMM-REV0') as unknown as OmCoverData;
    expect(copied.revisionTableCopied).toBe(true);
    const first = defaultRevisionRows({ revision: '0', revisionLabel: 'Copied' }, '2026-10-22T15:00:00Z');
    expect(plain(revisionHistoryTable(first, deep(copied)))[1].slice(0, 3)).toEqual(['IFR', '0', '10.22.2026']);
    const editedCopy = withRevisionTable(copied, { ...revisionHistoryTable(first, copied), rows: [] });
    expect(editedCopy.revisionTableCopied).toBe(false);
    expect(revisionHistoryTable(first, deep(editedCopy)).rows).toEqual([]);
    expect(copied.revisionTableCopied).toBe(true);
    // Merging the edited cover over the older copy's cover keeps it empty (the flag cannot come back).
    const merged = mergeCoverRecords(deep(editedCopy) as never, deep(copied) as never) as unknown as OmCoverData;
    expect(merged.revisionTableCopied).toBe(false);
    expect(revisionHistoryTable(first, merged).rows).toEqual([]);
    // A book that was never a copy gets no new key from an edit.
    expect('revisionTableCopied' in saved).toBe(false);
  });

  it('an old book without a stored table still loads its stored rows, and loading writes nothing', () => {
    const rows = deep(OLD_ROWS);
    const cover = deep(OLD_COVER);
    expect(plain(revisionHistoryTable(rows, cover)).slice(1).map((r) => r[2])).toEqual(['03.04.2026', '04.05.2026', '']);
    const stored = { ...deep(OLD_COVER), revisionTable: { ...legacyRevisionTable(OLD_ROWS, OLD_COVER), rows: [] } } as OmCoverData;
    const before = deep(stored);
    revisionHistoryTable(rows, stored);
    appendRevisionRows(stored.revisionTable!, [issued], stored);
    expect(stored).toEqual(before);
    expect(rows).toEqual(OLD_ROWS);
    expect(cover).toEqual(OLD_COVER);
  });

  it('a converted narrow table gives Date room for a full date; a standard book is unchanged', () => {
    expect(legacyRevisionTable(OLD_ROWS, OLD_COVER).colWidths).toEqual([9, 9, 15, 44, 11, 11]); // was Date 11, Change 48
    expect(legacyRevisionTable(OLD_ROWS, { ...OLD_COVER, revisionTableWidth: 100 }).colWidths).toEqual([9, 9, 12, 47, 11, 11]);
    expect(legacyRevisionTable(OLD_ROWS, dupCover).colWidths).toEqual([9, 9, 15, 40, 11, 15]);
    expect(legacyRevisionTable(OLD_ROWS, emptyCover()).colWidths).toEqual([10, 10, 12, 16, 52]);
    // A stored (edited) table keeps its own widths.
    const stored = { ...legacyRevisionTable(OLD_ROWS, OLD_COVER), colWidths: [10, 10, 10, 50, 10, 10] };
    expect(revisionHistoryTable(OLD_ROWS, { ...deep(OLD_COVER), revisionTable: stored } as OmCoverData).colWidths).toEqual([10, 10, 10, 50, 10, 10]);
  });

  it('the text PDF keeps the space above the legend; print gives it no height', () => {
    const html = renderRevisionPageHtml({ documentNumber: 'MCI-TRT-9999997-OMM-REV0', projectType: 'TRT', description: '' }, OLD_ROWS, OLD_COVER);
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const gap = doc.querySelector('.om-pdf-gap[data-pdf-gap]') as HTMLElement;
    expect(gap.getAttribute('data-pdf-gap')).toBe('11');
    expect(gap.style.height).toBe('0px');
    expect(renderRevisionPageHtml({ documentNumber: 'X', projectType: 'TRT', description: '' }, OLD_ROWS, { ...OLD_COVER, issueLegend: null })).not.toContain('data-pdf-gap');
  });

  it('builder search and spell check read the edited table, not the stale stored rows', () => {
    const entries = (cover: OmCoverData) =>
      buildSectionTextEntries({ fixed: [], fields: {}, customSections: {}, sectionOverrides: emptySectionOverrides(), cover, revisionRows: OLD_ROWS });
    const legacy = entries(deep(OLD_COVER)).find((e) => e.key === 'revision')?.body;
    expect(legacy).toContain('IFR 0.1 03.04.2026 ALL Initial draft for review');
    const edited = withRevisionTable(deep(OLD_COVER), { ...legacyRevisionTable(OLD_ROWS, OLD_COVER), rows: [['{b}IFC{/b}', '1', '01.10.2026', 'Edited row', 'VM', '']] });
    const body = entries(edited).find((e) => e.key === 'revision')?.body || '';
    expect(body).toContain('01.10.2026 Edited row VM');
    expect(body).not.toContain('Initial draft for review');
    expect(entries(withRevisionTable(deep(OLD_COVER), { ...legacyRevisionTable(OLD_ROWS, OLD_COVER), rows: [] })).find((e) => e.key === 'revision')).toBeUndefined();
  });
});

describe('revision page prints in capitals on one line', () => {
  it('upper-cases headers and cells and keeps marks and link targets', () => {
    const tbl: SectionTable = {
      id: 't',
      headers: ['Issue', 'Notes'],
      rows: [['{b}ifa{/b}', 'see [the spec](https://example.com/Spec) {color:#1f58a5}red{/color}']],
    } as SectionTable;
    const out = revisionPageTable(tbl, 'history');
    expect(out.headers).toEqual(['ISSUE', 'NOTES']);
    expect(out.rows[0]).toEqual(['{b}IFA{/b}', 'SEE [THE SPEC](https://example.com/Spec) {color:#1f58a5}RED{/color}']);
    expect(tbl.rows[0][0]).toBe('{b}ifa{/b}');
  });

  it('a stored table still holding the old stock change header prints DESCRIPTION OF CHANGE; a typed header only goes to capitals', () => {
    const tbl = { id: 't', headers: ['Issue', 'Amendment / Description Of Change'], rows: [['IFR', 'x']] } as SectionTable;
    expect(revisionPageTable(tbl, 'history').headers).toEqual(['ISSUE', 'DESCRIPTION OF CHANGE']);
    expect(revisionPageTable({ ...tbl, headers: ['Issue', 'Amendment / Description'] }, 'history').headers[1]).toBe('DESCRIPTION OF CHANGE');
    expect(revisionPageTable({ ...tbl, headers: ['Issue', 'Amendment notes'] }, 'history').headers[1]).toBe('AMENDMENT NOTES');
    expect(revisionHistoryTable(OLD_ROWS, {}).headers).toContain('Description of Change');
  });

  it('only the stock legend cell gets the settled status word; typed cells keep their words', () => {
    const legend = { id: 'l', headers: ['Revision Type', 'Definition'], rows: [['{b}IFA{/b}', 'ISSUE FOR APPROVAL'], ['XYZ', 'ISSUE FOR APPROVAL'], ['IFA', 'Issue for approval by owner']] } as SectionTable;
    expect(revisionPageTable(legend, 'legend').rows.map((r) => r[1])).toEqual(['ISSUED FOR APPROVAL', 'ISSUE FOR APPROVAL', 'ISSUE FOR APPROVAL BY OWNER']);
    // Nowhere else: a revision row typed with the old words only goes to capitals.
    const history = { id: 'h', headers: ['Issue', 'Description of Change'], rows: [['IFA', 'Issue for approval']] } as SectionTable;
    expect(revisionPageTable(history, 'history').rows[0][1]).toBe('ISSUE FOR APPROVAL');
  });

  it('no revision page cell wraps', () => {
    const html = renderRevisionPageHtml({ documentNumber: 'MCI-PS-9999997-OMM-REV0', projectType: 'PS', description: '' }, OLD_ROWS, OLD_COVER);
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const cells = [...doc.querySelectorAll('.om-revision table td, .om-revision table th')];
    expect(cells.length).toBeGreaterThan(0);
    cells.forEach((c) => expect(c.getAttribute('style')).toContain('white-space:nowrap'));
  });
});
