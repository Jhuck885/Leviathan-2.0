/** Thin 1px grid. Table is inset 2px so the right stroke is not clipped. */
export const OM_GRID_STYLE =
  '.om-grid{border-collapse:collapse;border:0;outline:0;width:calc(100% - 2px);max-width:calc(100% - 2px);}' +
  '.om-grid th,.om-grid td{border:1px solid #111;}' +
  '.om-safety-alert{width:calc(100% - 2px);max-width:calc(100% - 2px);box-sizing:border-box;border:1px solid #111;}';

/** MCI company face. Appended last so it wins over the Arial experiment. */
export const OM_PRINT_TABLE_BORDER_CSS = `
  html, body, #om-root,
  #om-root p, #om-root h1, #om-root h2, #om-root h3, #om-root h4,
  #om-root td, #om-root th, #om-root span, #om-root li, #om-root div, #om-root strong,
  #om-root .om-doc-number, .om-print-thead-header, .om-print-thead-header span {
    font-family: 'Century Gothic', CenturyGothic, sans-serif !important;
  }
  .om-revision, .om-toc, #om-root {
    overflow: visible !important;
  }
  table:not(.om-print-shell):not(.om-cover-frame) {
    border: none !important;
    outline: none !important;
    box-shadow: none !important;
    border-collapse: separate !important;
    border-spacing: 0 !important;
    width: calc(100% - 2px) !important;
    max-width: calc(100% - 2px) !important;
  }
  table:not(.om-print-shell):not(.om-cover-frame) th,
  table:not(.om-print-shell):not(.om-cover-frame) td {
    border: 0 !important;
    border-left: 1px solid #111 !important;
    border-bottom: 1px solid #111 !important;
  }
  table:not(.om-print-shell):not(.om-cover-frame) th:last-child,
  table:not(.om-print-shell):not(.om-cover-frame) td:last-child {
    border-right: 1px solid #111 !important;
  }
  table:not(.om-print-shell):not(.om-cover-frame) thead tr:first-child th,
  table:not(.om-print-shell):not(.om-cover-frame) thead tr:first-child td,
  table:not(.om-print-shell):not(.om-cover-frame) > tr:first-child > th,
  table:not(.om-print-shell):not(.om-cover-frame) > tr:first-child > td,
  table:not(.om-print-shell):not(.om-cover-frame) > tbody:first-child > tr:first-child > th,
  table:not(.om-print-shell):not(.om-cover-frame) > tbody:first-child > tr:first-child > td {
    border-top: 1px solid #111 !important;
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
