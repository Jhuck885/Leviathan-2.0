/**
 * Main drew a bare web address with its scheme as the link text ("https://example.com/x"); links
 * now show it without ("example.com/x", see linkDisplayText). The byte-identity pins hash main's
 * output, so put the scheme back on link text that is exactly the href without its scheme:
 * everything else must still match main byte for byte. The pinned
 * fixtures have no link whose stored label is already the href without its scheme.
 */
export function asMainLinkText(html: string): string {
  return html.replace(
    /(<a class="om-link" href="(https?:\/\/)([^"]*)"[^>]*>)([^<]*)<\/a>/g,
    (whole, open: string, scheme: string, rest: string, text: string) =>
      text === rest ? open + scheme + rest + '</a>' : whole
  );
}
