/** One weight everywhere. Cell border only — never also stroke the <table>. */
export const OM_GRID_STYLE =
  '.om-grid{border-collapse:collapse;border:0;outline:0;}' +
  '.om-grid th,.om-grid td{border:2px solid #111;}';

export const OM_PRINT_TABLE_BORDER_CSS = `
  table:not(.om-print-shell):not(.om-cover-frame) {
    border: none !important;
    outline: none !important;
    border-collapse: collapse !important;
  }
  table:not(.om-print-shell):not(.om-cover-frame) th,
  table:not(.om-print-shell):not(.om-cover-frame) td {
    border: 2px solid #111 !important;
  }
`;
