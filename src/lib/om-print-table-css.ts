
export const OM_GRID_STYLE =
  '.om-grid{border-collapse:collapse;border:0;outline:0;}' +
  '.om-grid th,.om-grid td{border:1px solid #111;}' +
  '.om-safety-alert{width:calc(100% - 2px);max-width:calc(100% - 2px);box-sizing:border-box;border:1px solid #111;}';


export const OM_PRINT_TABLE_BORDER_CSS = `
  html, body, #om-root,
  #om-root p, #om-root h1, #om-root h2, #om-root h3, #om-root h4,
  #om-root td, #om-root th, #om-root span, #om-root li, #om-root div, #om-root strong,
  #om-root .om-doc-number, .om-print-thead-header, .om-print-thead-header span {
    font-family: 'Century Gothic', sans-serif !important;
    font-synthesis: none !important;
  }
  #om-root p:not(.om-table-title):not(.om-figure-caption):not(.om-cover-banner):not(.om-cover-title):not(.om-cover-number), #om-root .om-indent, #om-root .om-hang, #om-root li {
    font-weight: 400 !important;
    font-synthesis: none !important;
  }
  .om-revision, .om-toc, #om-root {
    overflow: visible !important;
  }
  table.om-grid, table.om-table {
    margin-left: auto !important;
    margin-right: auto !important;
  }
  table:not(.om-print-shell):not(.om-cover-frame) {
    border: 1px solid #111 !important;
    outline: none !important;
    box-shadow: none !important;
    border-collapse: collapse !important;
    border-spacing: 0 !important;
    page-break-inside: auto !important;
    break-inside: auto !important;
  }
  table:not(.om-print-shell):not(.om-cover-frame) tr {
    page-break-inside: avoid !important;
    break-inside: avoid !important;
  }
  table:not(.om-print-shell):not(.om-cover-frame) th,
  table:not(.om-print-shell):not(.om-cover-frame) td {
    border: 1px solid #111 !important;
    page-break-inside: auto !important;
    break-inside: auto !important;
  }
  /* A table closed at each page break by its footer (a released row, om-print-pages): Chrome
     draws a merged cell split there with its bottom padding past the page's content box, so the
     footer's border falls off the page. These cells get no bottom padding. The 5px it held goes
     after their text instead, where it ends: print pushes text that crosses a page foot down by the
     part of a line left there, so text that filled its rows to the bottom ran under the next row's
     top border. */
  table:not(.om-print-shell):not(.om-cover-frame):has(> tfoot > tr[data-om-print-foot]) > tbody > tr > td.om-merged {
    padding-bottom: 0 !important;
  }
  table:not(.om-print-shell):not(.om-cover-frame):has(> tfoot > tr[data-om-print-foot]) > tbody > tr > td.om-merged::after {
    content: '';
    display: block;
    height: 5px;
  }
  .om-safety-alert {
    width: calc(100% - 2px) !important;
    max-width: calc(100% - 2px) !important;
    border: 1px solid #111 !important;
    box-sizing: border-box !important;
  }
  .om-figure {
    text-align: center !important;
  }
  .om-figure img {
    display: block !important;
    margin-left: auto !important;
    margin-right: auto !important;
  }
  .om-table-title {
    display: block !important;
    width: 100% !important;
    text-align: center !important;
    font-weight: 700 !important;
    font-style: normal !important;
    margin: 6px 0 4px !important;
    page-break-after: avoid !important;
    break-after: avoid !important;
  }
  .om-figure-caption {
    display: block !important;
    width: 100% !important;
    text-align: center !important;
    margin-left: auto !important;
    margin-right: auto !important;
    font-weight: 700 !important;
    font-style: normal !important;
  }
`;
