/**
 * A print window holding a troubleshooting table (Problem / Common Cause / Remedy, rows of 1 to 4
 * lines) drawn by the app's own table renderer under the app's print CSS, inside the print shell
 * the export builds (running header repeated on every page). Lines have a fixed height and do not
 * wrap, so the page breaks do not depend on the fonts installed. `pad` is a spacer above the table
 * that moves its rows across the page feet; `tallRow` makes one row taller than a page; `merge`
 * merges the Problem cell of rows 2 to 2 + merge - 1 (#67), a group that may be taller than a page;
 * `mergeLines` gives that merged cell that many lines of its own (more than a page holds at 70).
 * Headings after the table stand in for the TOC entries whose pages the measure must get right.
 */
import type { SectionTable } from '@/lib/om-media';
import { buildPrintCss } from '@/lib/om-pdf-export';
import { renderSectionTableHtml } from '@/lib/om-preview-media';

export const ROW_BREAK_BLUE = '#17B0E6';

/** 40 rows; row i has 1 + (i % 4) lines in its Remedy cell. */
export function rowBreakFixtureTable(tallRow = -1, merge = 0, mergeLines = 1): SectionTable {
  const rows: string[][] = [];
  for (let i = 0; i < 40; i += 1) {
    const lines = i === tallRow ? 90 : 1 + (i % 4);
    rows.push([
      i % 5 ? '' : `Problem ${i}`,
      `Cause ${i}`,
      Array.from({ length: lines }, (_, k) => `Remedy ${i} line ${k + 1}`).join('\n'),
    ]);
  }
  if (merge > 1) {
    rows[2][0] = mergeLines > 1 ? Array.from({ length: mergeLines }, (_, k) => `Merged problem line ${k + 1}`).join('\n') : 'Merged problem';
    for (let r = 3; r < 2 + merge; r += 1) rows[r][0] = '';
  }
  return {
    id: 'tbl_row_break_fixture',
    title: 'Table 6-1 - Troubleshooting Common Faults',
    headers: ['Problem', 'Common Cause', 'Remedy'],
    rows,
    rowKinds: rows.map(() => 'data'),
    colWidths: [20, 30, 50],
    ...(merge > 1 ? { merges: [{ row: 2, col: 0, rows: merge }] } : {}),
  } as SectionTable;
}

export const ROW_BREAK_PRINT_CSS =
  buildPrintCss(ROW_BREAK_BLUE) +
  `
  #om-root table.om-grid th, #om-root table.om-grid td, #om-root table.om-grid .om-indent, #om-root table.om-grid p {
    font-family: monospace !important; font-size: 11px !important; line-height: 14px !important;
    white-space: nowrap !important;
  }
  #om-root h6.om-mark { display: inline !important; font: inherit !important; margin: 0 !important; padding: 0 !important; }`;

/** The print window body: a cover page, then a print shell with the heading, the table and headings after it. */
export function rowBreakPrintRoot(pad: number, tallRow = -1, merge = 0, mergeLines = 1): string {
  const cell = (html: string) => `<tr class="om-shell-flow"><td>${html}</td></tr>`;
  return (
    `<div class="om-cover" style="height:200px">Cover</div>` +
    `<table class="om-print-shell"><thead><tr><td><div class="om-print-thead-header"><span>O&amp;M Manual</span></div></td></tr></thead><tbody>` +
    cell(`<div style="height:${pad}px"></div><h3 class="om-sub-heading" data-sec="6">6 Troubleshooting Guide</h3>`) +
    cell(renderSectionTableHtml(rowBreakFixtureTable(tallRow, merge, mergeLines), ROW_BREAK_BLUE)) +
    [1, 2, 3].map((k) => cell(`<h3 class="om-sub-heading" data-sec="6.${k}">6.${k} After the table</h3><div style="height:300px"></div>`)).join('') +
    `</tbody></table>`
  );
}
