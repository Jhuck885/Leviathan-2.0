/** Thin 1px grid. Never stroke the <table> itself or the outer edge doubles. */
export const OM_GRID_STYLE =
  '.om-grid{border-collapse:collapse;border:0;outline:0;}' +
  '.om-grid th,.om-grid td{border:1px solid #111;}';

export const OM_PRINT_TABLE_BORDER_CSS = `
  table:not(.om-print-shell):not(.om-cover-frame) {
    border: none !important;
    outline: none !important;
    box-shadow: none !important;
    border-collapse: collapse !important;
  }
  table:not(.om-print-shell):not(.om-cover-frame) th,
  table:not(.om-print-shell):not(.om-cover-frame) td {
    border: 1px solid #111 !important;
  }
`;
