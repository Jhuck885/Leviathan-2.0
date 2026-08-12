/**
 * Lightweight rich text for O&M fields.
 *
 * Writers store plain text with markers:
 *   **bold**              → <strong>
 *   *italic* / _italic_   → <em>
 *   [label](https://…)    → clickable link (bold + brand blue)
 *   bare https://…        → auto-linked the same way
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

function escAttr(s: string): string {
  return escHtml(s).replace(/'/g, '&#39;');
}

/** Only http(s) URLs — no javascript: etc. */
export function isSafeHttpUrl(url: string): boolean {
  try {
    const u = new URL(url.trim());
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

function linkHtml(href: string, label: string, color: string): string {
  const c = color || '#00468B';
  return (
    `<a class="om-link" href="${escAttr(href)}" target="_blank" rel="noopener noreferrer" ` +
    `style="color:${c};font-weight:700;text-decoration:underline;">${label}</a>`
  );
}

export type FormatRichTextOptions = {
  /** Division brand blue (Flowtronex #00468B / WET #17B0E6) */
  linkColor?: string;
};

/**
 * Convert writer markers to safe HTML (with <br> for newlines).
 * Links are bold + brand-colored and remain selectable/clickable in preview + PDF.
 */
export function formatRichText(
  raw: string,
  opts: FormatRichTextOptions = {}
): string {
  const linkColor = opts.linkColor || '#00468B';
  let s = escHtml(raw);

  // Markdown links: [label](url) — process before bold so * inside labels is fine
  s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_m, label: string, url: string) => {
    const href = url.trim();
    // URL was escaped; unescape common entities for validation
    const decoded = href
      .replace(/&/g, '&')
      .replace(/</g, '<')
      .replace(/>/g, '>')
      .replace(/"/g, '"');
    if (!isSafeHttpUrl(decoded)) return _m;
    return linkHtml(decoded, label, linkColor);
  });

  // Bare URLs (not already inside an href="…")
  s = s.replace(
    /(?<!href="|href=')(https?:\/\/[^\s<>"']+)/g,
    (url) => {
      const decoded = url
        .replace(/&/g, '&')
        .replace(/</g, '<')
        .replace(/>/g, '>')
        .replace(/"/g, '"');
      if (!isSafeHttpUrl(decoded)) return url;
      // Strip trailing punctuation often stuck to URLs
      let core = decoded;
      let trail = '';
      while (/[.,);:\]]$/.test(core)) {
        trail = core.slice(-1) + trail;
        core = core.slice(0, -1);
      }
      if (!isSafeHttpUrl(core)) return url;
      return linkHtml(core, escHtml(core), linkColor) + trail;
    }
  );

  // Bold: **text**
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

  // Italic: *text*
  s = s.replace(/(^|[^*])\*([^*]+)\*(?![*])/g, '$1<em>$2</em>');

  // Underscore italic: _text_
  s = s.replace(/(^|[^_])_([^_]+)_(?![_])/g, '$1<em>$2</em>');

  // Line breaks
  s = s.replace(/\r\n|\n|\r/g, '<br>');

  return s;
}

/** Wrap selection as [label](url). Returns new value + preferred selection range. */
export function insertMarkdownLink(
  value: string,
  start: number,
  end: number,
  url: string,
  labelFallback = 'link'
): { next: string; selStart: number; selEnd: number } {
  const selected = value.slice(start, end);
  const label = selected.trim() || labelFallback;
  const href = url.trim();
  const insertion = `[${label}](${href})`;
  const next = value.slice(0, start) + insertion + value.slice(end);
  return {
    next,
    selStart: start,
    selEnd: start + insertion.length,
  };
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

  if (
    selected.startsWith(open) &&
    selected.endsWith(close) &&
    selected.length >= open.length + close.length
  ) {
    const inner = selected.slice(open.length, selected.length - close.length);
    return value.slice(0, start) + inner + value.slice(end);
  }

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
    return { start: start + open.length, end: start + open.length };
  }
  return { start, end: end + open.length + close.length };
}
