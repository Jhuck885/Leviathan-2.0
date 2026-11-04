/**
 * Designer placement: a section with attachments ends its page; attachment pages
 * follow; the next section starts on a fresh page. Implemented as print-HTML
 * breaks only when the book has attachments (per-section when pdfs[] is non-empty).
 */

/** Marker after a section that has packs — forces the section to end its page. */
export function packSectionEndBreakHtml(sectionKey: string): string {
  const key = String(sectionKey || '').replace(/[^a-zA-Z0-9_.-]/g, '');
  return (
    `<div class="om-pack-section-end" data-pack-section="${key}" ` +
    `style="page-break-after:always;break-after:page;height:0;margin:0;padding:0;border:0;line-height:0;font-size:0;" ` +
    `aria-hidden="true"></div>`
  );
}

/**
 * Ensure every section that lists packs ends with an om-pack-section-end break.
 * Idempotent when breaks for those sectionKeys already exist.
 */
export function injectPackSectionEndBreaks(htmlBody: string, sectionKeysWithPacks: string[]): string {
  const keys = sectionKeysWithPacks.filter(Boolean);
  if (!keys.length) return htmlBody;
  if (keys.every((key) => htmlBody.includes(`data-pack-section="${key}"`))) return htmlBody;

  let i = 0;
  return htmlBody.replace(/<div class="om-pdf-pack-note"[^>]*>[\s\S]*?<\/div>/gi, (note, offset, full) => {
    const key = keys[i++] || keys[keys.length - 1];
    if (!key) return note;
    if (htmlBody.includes(`data-pack-section="${key}"`)) return note;
    // Break already glued to this note?
    const after = String(full).slice(offset + note.length, offset + note.length + 120);
    if (/^\s*<div class="om-pack-section-end"/.test(after)) return note;
    if (/om-pack-section-end|data-pack-section=/.test(note)) return note;
    return note + packSectionEndBreakHtml(key);
  });
}

/** CSS reinforcing the break (also inlined on the marker). */
export const PACK_SECTION_END_CSS = `
  .om-pack-section-end {
    page-break-after: always !important;
    break-after: page !important;
    height: 0 !important;
    margin: 0 !important;
    padding: 0 !important;
    border: 0 !important;
  }
`;
