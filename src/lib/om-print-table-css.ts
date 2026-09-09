/** Single 1px black grid. No table outline — that doubled the left/top rules. */
export const OM_PRINT_TABLE_BORDER_CSS = `
  table:not(.om-print-shell):not(.om-cover-frame) {
    border: none !important;
    outline: none !important;
  }
  table:not(.om-print-shell):not(.om-cover-frame) th,
  table:not(.om-print-shell):not(.om-cover-frame) td {
    border: 1px solid #111 !important;
  }
  @media print {
    table:not(.om-print-shell):not(.om-cover-frame) {
      border: none !important;
      outline: none !important;
    }
    table:not(.om-print-shell):not(.om-cover-frame) th,
    table:not(.om-print-shell):not(.om-cover-frame) td {
      border: 1px solid #111 !important;
    }
  }
`;
