/** Preview + print share this. Do not also border the <table> or the strokes double. */
export const OM_GRID_STYLE =
  '.om-grid{border-collapse:collapse;border:0;outline:0;}' +
  '.om-grid th,.om-grid td{border:0;border-right:1px solid #111;border-bottom:1px solid #111;}' +
  '.om-grid tr:first-child th,.om-grid tr:first-child td{border-top:1px solid #111;}' +
  '.om-grid th:first-child,.om-grid td:first-child{border-left:1px solid #111;}';

export const OM_PRINT_TABLE_BORDER_CSS = `
  ${OM_GRID_STYLE}
  table:not(.om-print-shell):not(.om-cover-frame):not(.om-grid) {
    border: none !important;
    outline: none !important;
  }
  table:not(.om-print-shell):not(.om-cover-frame):not(.om-grid) th,
  table:not(.om-print-shell):not(.om-cover-frame):not(.om-grid) td {
    border: none !important;
    border-right: 1px solid #111 !important;
    border-bottom: 1px solid #111 !important;
  }
  table:not(.om-print-shell):not(.om-cover-frame):not(.om-grid) tr:first-child th,
  table:not(.om-print-shell):not(.om-cover-frame):not(.om-grid) tr:first-child td {
    border-top: 1px solid #111 !important;
  }
  table:not(.om-print-shell):not(.om-cover-frame):not(.om-grid) th:first-child,
  table:not(.om-print-shell):not(.om-cover-frame):not(.om-grid) td:first-child {
    border-left: 1px solid #111 !important;
  }
`;
