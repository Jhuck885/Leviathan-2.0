/** Shared black grid for printed O&M tables. Appended last so it wins over brand-blue header strokes. */
export const OM_PRINT_TABLE_BORDER_CSS = `
  table:not(.om-print-shell):not(.om-cover-frame) {
    border: 1px solid #111 !important;
    outline: 1px solid #111 !important;
  }
  table:not(.om-print-shell):not(.om-cover-frame) th,
  table:not(.om-print-shell):not(.om-cover-frame) td {
    border: 1px solid #111 !important;
  }
  @media print {
    table:not(.om-print-shell):not(.om-cover-frame),
    table:not(.om-print-shell):not(.om-cover-frame) th,
    table:not(.om-print-shell):not(.om-cover-frame) td {
      border-color: #111 !important;
    }
    table:not(.om-print-shell):not(.om-cover-frame) {
      outline: 1px solid #111 !important;
    }
  }
`;
