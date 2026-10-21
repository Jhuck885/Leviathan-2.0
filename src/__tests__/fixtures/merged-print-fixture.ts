/**
 * A print window with a merged-cell table, for measuring in real Chrome (om-print-pages-chrome.test.ts).
 * Every line has a fixed line height and does not wrap, so page breaks do not depend on the fonts
 * installed. `pad` px of space above the table moves its rows past the page breaks.
 * Rows carry R<i>Z and merged cells L<g>Z, which find them in a printed PDF.
 */

/** Merged cells: [first row, rows] in column 0, and column 1 inside group 3 (as in the WET table 6-1). */
export const MERGED_GROUPS: { row: number; span: number; col: number }[] = [
  { row: 0, span: 7, col: 0 },
  { row: 7, span: 3, col: 0 },
  { row: 10, span: 7, col: 0 },
  { row: 17, span: 8, col: 0 },
  { row: 17, span: 2, col: 1 },
  { row: 19, span: 3, col: 1 },
  { row: 22, span: 3, col: 1 },
  { row: 25, span: 4, col: 0 },
];

/** Lines in each row's last cell. */
const LINES = [2, 1, 3, 1, 2, 2, 3, 2, 1, 1, 4, 2, 3, 3, 1, 2, 2, 2, 1, 1, 1, 1, 2, 1, 1, 1, 1, 1, 1];
export const MERGED_ROWS = LINES.length;

const lines = (first: string, n: number) => [first, ...Array.from({ length: n - 1 }, (_, i) => `line ${i + 2}`)].join('<br>');

/** Inner HTML of #om-root: the print shell (running header) with `pad` px above the table. */
export function mergedPrintRoot(pad: number): string {
  const cell = 'padding:5px 8px;border:1px solid #111;vertical-align:top;';
  const inGroup = (col: number, r: number) => MERGED_GROUPS.some((m) => m.col === col && r >= m.row && r < m.row + m.span);
  const rows = LINES.map((n, r) => {
    const tds: string[] = [];
    [0, 1].forEach((col) => {
      const g = MERGED_GROUPS.findIndex((m) => m.col === col && m.row === r);
      if (g >= 0) tds.push(`<td class="om-merged" rowspan="${MERGED_GROUPS[g].span}" style="${cell}">L${g}Z label</td>`);
      else if (!inGroup(col, r) && !(col === 1 && inGroup(0, r) && MERGED_GROUPS.some((m) => m.col === 1 && m.row <= r && r < m.row + m.span)))
        tds.push(`<td style="${cell}">cause ${r}</td>`);
    });
    tds.push(`<td style="${cell}">${lines(`R${r}Z remedy`, n)}</td>`);
    return `<tr>${tds.join('')}</tr>`;
  }).join('');
  const table =
    `<table class="om-table" style="width:100%;border-collapse:collapse;table-layout:fixed;">` +
    `<colgroup><col style="width:15%"><col style="width:30%"><col style="width:55%"></colgroup>` +
    `<thead><tr><th style="${cell}height:20px;">Problem</th><th style="${cell}height:20px;">Cause</th><th style="${cell}height:20px;">Remedy</th></tr></thead>` +
    `<tbody>${rows}</tbody></table>`;
  return (
    `<table class="om-print-shell"><thead><tr><td><div style="height:48px">Header</div></td></tr></thead>` +
    `<tbody><tr class="om-shell-flow"><td><div style="height:${1500 + pad}px">Before the table</div>${table}<div>After the table</div></td></tr></tbody></table>`
  );
}

export const MERGED_PRINT_CSS = `
@page { size: letter; margin: 0.55in 0.5in 0.55in 0.5in; }
html, body { margin: 0; padding: 0; }
body { font: 10px/18px monospace; white-space: nowrap; }
table.om-print-shell { width: 100%; border-collapse: collapse; border: none; table-layout: fixed; }
table.om-print-shell > thead { display: table-header-group; }
table.om-print-shell > thead > tr > td { padding: 0 0 6px 0; vertical-align: top; }
table.om-print-shell > tbody > tr > td { padding: 0; vertical-align: top; }
`;

/** The whole print window for one pad, with an optional script at the end of the body. */
export function mergedPrintFixture(pad: number, script = ''): string {
  return `<!doctype html><html><head><style>${MERGED_PRINT_CSS}</style></head><body><div id="om-root">${mergedPrintRoot(pad)}</div>${
    script ? `<script>${script}</script>` : ''
  }</body></html>`;
}

/**
 * Merged labels taller than the rows they cover (om-print-pages-chrome.test.ts): 32 one-line rows,
 * column 0 merged in fours and column 1 in twos, every label `labelLines` lines tall, so Chrome shares
 * each label's extra height out over its rows. Rows carry R<i>Z and labels L<g>Z (column 0 groups
 * first). The page CSS is TALL_LABEL_CSS.
 */
export function tallLabelPrintRoot(pad: number, labelLines: number): string {
  const cell = 'padding:5px 8px;border:1px solid #111;vertical-align:top;';
  const merges = [
    ...Array.from({ length: 8 }, (_, i) => ({ row: i * 4, col: 0, span: 4 })),
    ...Array.from({ length: 16 }, (_, i) => ({ row: i * 2, col: 1, span: 2 })),
  ];
  const rows = Array.from({ length: 32 }, (_, r) => {
    const tds: string[] = [];
    for (let col = 0; col < 3; col += 1) {
      const g = merges.findIndex((m) => m.col === col && m.row === r);
      const covered = merges.some((m) => m.col === col && r > m.row && r < m.row + m.span);
      if (g >= 0)
        tds.push(`<td class="om-merged" rowspan="${merges[g].span}" style="${cell}">L${g}Z label${Array.from({ length: labelLines - 1 }, (_, k) => `<br>g${g}x${k + 2}`).join('')}</td>`);
      else if (!covered) tds.push(`<td style="${cell}">c${r}.${col}</td>`);
    }
    tds.push(`<td style="${cell}">R${r}Z remedy</td>`);
    return `<tr>${tds.join('')}</tr>`;
  }).join('');
  const th = `<tr>${['A0', 'B', 'C', 'D'].map((t) => `<th style="${cell}height:20px;">${t}</th>`).join('')}</tr>`;
  const table =
    `<table class="om-table" style="width:100%;border-collapse:collapse;table-layout:fixed;">` +
    `<colgroup><col style="width:15%"><col style="width:15%"><col style="width:15%"><col style="width:55%"></colgroup>` +
    `<thead>${th}</thead><tbody>${rows}</tbody></table>`;
  return (
    `<table class="om-print-shell"><thead><tr><td><div style="height:48px">Header</div></td></tr></thead>` +
    `<tbody><tr class="om-shell-flow"><td><div style="height:${pad}px">Before the table</div>${table}<div>After the table</div></td></tr></tbody></table>`
  );
}

/** MERGED_PRINT_CSS with the product's breakable data table rows. */
export const TALL_LABEL_CSS = `${MERGED_PRINT_CSS}
table:not(.om-print-shell) tr, table:not(.om-print-shell) th, table:not(.om-print-shell) td { break-inside: auto !important; }
`;
