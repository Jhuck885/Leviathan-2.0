/**
 * Test files that print or lay out in a real Chrome (puppeteer or the chrome CLI) and read the PDF
 * back with poppler (pdfinfo / pdftotext). Their expected page breaks are measured on the build box's
 * Chrome and fonts.
 *
 * The GitHub runner (2 CPUs, no poppler, other fonts, a Chrome that will not start single-process)
 * cannot run them faithfully, and with them the Test step never finished inside the 15 minute limit.
 * So on CI (CI set) `npm test` leaves them out and says so; `npm run test:chrome` runs exactly these,
 * everywhere else and on a runner set up for them (LEV2_CHROME_TESTS=1). Locally `npm test` still
 * runs everything.
 */
export const CHROME_PRINT_TESTS = [
  'src/__tests__/builder-print-attach-publish.test.ts',
  'src/__tests__/cover-one-page.test.ts',
  'src/__tests__/cover-page-order.test.ts',
  'src/__tests__/om-cell-alert-icon-line1-chrome.test.ts',
  'src/__tests__/om-cell-alert-row-break-chrome.test.ts',
  'src/__tests__/om-chromium-publish-gate.test.ts',
  'src/__tests__/header-doc-number-10pt-rendered-chrome.test.ts',
  'src/__tests__/om-inert-html-chrome.test.ts',
  'src/__tests__/om-landscape-canvas-chrome.test.ts',
  'src/__tests__/om-nav-docked-chrome.test.ts',
  'src/__tests__/om-nav-phone-long-number-chrome.test.ts',
  'src/__tests__/om-page-break-chrome.test.ts',
  'src/__tests__/om-print-break-spill-chrome.test.ts',
  'src/__tests__/om-print-pages-chrome.test.ts',
  'src/__tests__/om-print-row-break-chrome.test.ts',
  'src/__tests__/om-publish-asset-inline.test.ts',
  'src/__tests__/om-publish-landscape-css.test.ts',
  'src/__tests__/om-sec-markers-strip.test.ts',
  'src/__tests__/om-table-checklist-chrome.test.ts',
  'src/__tests__/om-tall-keep-head-chrome.test.ts',
  'src/__tests__/rules/rule-suite-chrome.test.ts',
];

/** Which part of the suite this run is: everything, all but the Chrome print tests (CI), or only them. */
export function chromePrintMode(env: Record<string, string | undefined> = process.env): 'all' | 'without' | 'only' {
  if (env.LEV2_CHROME_TESTS === 'only') return 'only';
  if (env.CI && env.LEV2_CHROME_TESTS !== '1') return 'without';
  return 'all';
}
