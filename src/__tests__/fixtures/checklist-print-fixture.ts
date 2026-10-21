/**
 * A print window holding the shape of the WET master's 5.11 table (2 columns, empty title rows,
 * borderless checklist rows) with all four table options, drawn by the app's own table renderer
 * under the app's print CSS. Lines have a fixed height and do not wrap, so the page breaks do not
 * depend on the fonts installed. `pad` is a spacer above the table that moves its rows across the
 * page feet. Data rows carry markers R<i>Z (i = body row index) for reading pages off a PDF.
 */
import type { SectionTable } from '@/lib/om-media';
import { buildPrintCss } from '@/lib/om-pdf-export';
import { renderSectionTableHtml } from '@/lib/om-preview-media';

const BLUE = '#17B0E6';

/** 7 groups, each an empty title row and its tasks; the list three times over, as in a long checklist. */
const GROUPS = [2, 8, 11, 8, 1, 5, 1];

export function checklistFixtureTable(): SectionTable {
  const rows: string[][] = [];
  const rowKinds: ('title' | 'data')[] = [];
  for (let q = 0; q < 3; q += 1) {
    GROUPS.forEach((n, g) => {
      rows.push(['', '']);
      rowKinds.push('title');
      for (let k = 0; k < n; k += 1) {
        rows.push([`R${rows.length}Z task ${q}.${g}.${k}`, k % 3 ? 'Daily' : 'As required']);
        rowKinds.push('data');
      }
    });
  }
  return {
    id: 'tbl_checklist_fixture',
    title: '',
    headers: ['{b}Task{/b}', '{b}Frequency{/b}'],
    rows,
    rowKinds,
    colWidths: [59, 41],
    widthPct: 68,
    titleAlign: 'left',
    tableStyle: 'checklist',
    keepTogether: true,
    numbered: false,
  } as SectionTable;
}

export const CHECKLIST_PRINT_CSS =
  buildPrintCss(BLUE) +
  `
  #om-root table.om-tbl-checklist th, #om-root table.om-tbl-checklist td, #om-root table.om-tbl-checklist .om-indent {
    font-family: monospace !important; line-height: 13px !important; white-space: nowrap !important; overflow: hidden !important;
  }`;

/** The print window body: a cover page, then the heading and the table under a pad of `pad` px. */
export function checklistPrintRoot(pad: number): string {
  return (
    `<div class="om-page om-cover" style="height:200px">Cover</div>` +
    `<div style="height:${pad}px"></div><h3 class="om-sub-heading">5.11 Inspection Checklist</h3>` +
    renderSectionTableHtml(checklistFixtureTable(), BLUE)
  );
}
