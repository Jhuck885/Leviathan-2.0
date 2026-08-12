/**
 * MCI mark for login / register headers.
 * Embedded SVG so auth never depends on a missing public/ PNG.
 * Official PNG can still live at public/branding/MCI_Primary_Red_Logo.png for cover use.
 */

export const MCI_LOGO_PATH = '/branding/MCI_Primary_Red_Logo.png';

/** Red MCI wordmark — charcoal header, HEADER_LOGO_HEIGHT (28px). */
export const MCI_LOGO_DATA =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="36" viewBox="0 0 200 36">` +
      `<text x="0" y="27" font-family="Arial,Helvetica,sans-serif" font-size="26" font-weight="700" fill="#C41230" letter-spacing="3">MCI</text>` +
      `</svg>`
  );
