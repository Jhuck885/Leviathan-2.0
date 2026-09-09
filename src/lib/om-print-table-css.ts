/** Even 1px grid: draw only top+left on the first row/col, right+bottom on every cell. */
export const OM_PRINT_TABLE_BORDER_CSS = `
  table:not(.om-print-shell):not(.om-cover-frame) {
    border: none !important;
    outline: none !important;
    border-collapse: collapse !important;
    width: 100% !important;
  }
  table:not(.om-print-shell):not(.om-cover-frame) th,
  table:not(.om-print-shell):not(.om-cover-frame) td {
    border: none !important;
    border-right: 1px solid #111 !important;
    border-bottom: 1px solid #111 !important;
  }
  table:not(.om-print-shell):not(.om-cover-frame) tr:first-child th,
  table:not(.om-print-shell):not(.om-cover-frame) tr:first-child td {
    border-top: 1px solid #111 !important;
  }
  table:not(.om-print-shell):not(.om-cover-frame) th:first-child,
  table:not(.om-print-shell):not(.om-cover-frame) td:first-child {
    border-left: 1px solid #111 !important;
  }
  @media print {
    table:not(.om-print-shell):not(.om-cover-frame) {
      border: none !important;
      outline: none !important;
    }
    table:not(.om-print-shell):not(.om-cover-frame) th,
    table:not(.om-print-shell):not(.om-cover-frame) td {
      border: none !important;
      border-right: 1px solid #111 !important;
      border-bottom: 1px solid #111 !important;
    }
    table:not(.om-print-shell):not(.om-cover-frame) tr:first-child th,
    table:not(.om-print-shell):not(.om-cover-frame) tr:first-child td {
      border-top: 1px solid #111 !important;
    }
    table:not(.om-print-shell):not(.om-cover-frame) th:first-child,
    table:not(.om-print-shell):not(.om-cover-frame) td:first-child {
      border-left: 1px solid #111 !important;
    }
  }
`;
