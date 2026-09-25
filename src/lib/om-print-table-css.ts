/** Preview grid. Print borders live once, in the print sheet. */
export const OM_GRID_STYLE =
  '.om-grid{border-collapse:collapse;border:0;outline:0;width:calc(100% - 2px);max-width:calc(100% - 2px);}' +
  '.om-grid th,.om-grid td{border:1px solid #111;}' +
  '.om-safety-alert{width:calc(100% - 2px);max-width:calc(100% - 2px);box-sizing:border-box;border:1px solid #111;}';

/** Figure and safety rules that are not part of the data-table grid. */
export const OM_PRINT_TABLE_BORDER_CSS = `
  .om-revision, .om-toc, #om-root {
    overflow: visible !important;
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
  .om-figure-caption {
    display: block !important;
    width: 100% !important;
    text-align: center !important;
    margin-left: auto !important;
    margin-right: auto !important;
    font-style: italic !important;
  }
`;