/**
 * Lightweight rich text for O&M fields.
 *
 * Writers store plain text with markers:
 *   **bold**   → <strong>
 *   *italic*   → <em>
 *   _italic_   → <em>
 *
 * HTML is escaped first so only these markers produce tags.
 */

export function escHtml(s: string): string {
  return String(s || '')
    .replace(/&/g, '&')
    .replace(/</g, '<')
    .replace(/>/g, '>')
    .replace(/"/g, '"');
}

/**
 * Convert writer markers to safe HTML (with <br> for newlines).
 * Use for body paragraphs, safety messages, captions, table cells.
 */
export function formatRichText(raw: string): string {
  let s = escHtml(raw);

  // Bold: **text** (non-greedy, no nested **)
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

  // Italic: *text* — avoid leftover stars from bold
  s = s.replace(/(^|[^*])\*([^*]+)\*(?![*])/g, '$1<em>$2</em>');

  // Underscore italic: _text_
  s = s.replace(/(^|[^_])_([^_]+)_(?![_])/g, '$1<em>$2</em>');

  // Line breaks
  s = s.replace(/\r\n|\n|\r/g, '<br>');

  return s;
}

/** Wrap the current selection in a textarea with open/close markers. */
export function wrapTextareaSelection(
  el: HTMLTextAreaElement,
  open: string,
  close: string
): string {
  const start = el.selectionStart ?? 0;
  const end = el.selectionEnd ?? 0;
  const value = el.value;
  const selected = value.slice(start, end);

  // Toggle off if already wrapped
  if (
    selected.startsWith(open) &&
    selected.endsWith(close) &&
    selected.length >= open.length + close.length
  ) {
    const inner = selected.slice(open.length, selected.length - close.length);
    const next = value.slice(0, start) + inner + value.slice(end);
    return next;
  }

  // If nothing selected, insert markers and place cursor between them (caller sets selection)
  const insertion = open + selected + close;
  return value.slice(0, start) + insertion + value.slice(end);
}

export function selectionOffsetsAfterWrap(
  start: number,
  end: number,
  open: string,
  close: string,
  hadSelection: boolean
): { start: number; end: number } {
  if (!hadSelection) {
    // Cursor between markers
    return { start: start + open.length, end: start + open.length };
  }
  return { start, end: end + open.length + close.length };
}
