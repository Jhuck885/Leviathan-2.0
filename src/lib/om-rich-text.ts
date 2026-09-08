/**
 * Lightweight rich text for O&M fields.
 *
 * Writers store plain text with markers:
 *   **bold**              → <strong>
 *   *italic* / _italic_   → <em>
 *   [label](https://…)    → clickable link (bold + brand blue)
 *   bare https://…        → auto-linked the same way
 *   Tab / two spaces      → indent for 1. / a. lists
 *
 * HTML is escaped first so only these markers produce tags.
 */

export const INDENT_UNIT = '  ';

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
  linkColor?: string;
};

function preserveLeadingWhitespace(line: string): string {
  const m = line.match(/^([ \t]*)([\s\S]*)$/);
  if (!m) return line;
  const pad = m[1].replace(/\t/g, INDENT_UNIT).replace(/ /g, '&nbsp;');
  return pad + m[2];
}

export function formatRichText(
  raw: string,
  opts: FormatRichTextOptions = {}
): string {
  const linkColor = opts.linkColor || '#00468B';
  let s = escHtml(raw);

  s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_m, label: string, url: string) => {
    const href = url.trim();
    const decoded = href
      .replace(/&/g, '&')
      .replace(/</g, '<')
      .replace(/>/g, '>')
      .replace(/"/g, '"');
    if (!isSafeHttpUrl(decoded)) return _m;
    return linkHtml(decoded, label, linkColor);
  });

  s = s.replace(
    /(?<!href="|href=')(https?:\/\/[^\s<>"']+)/g,
    (url) => {
      const decoded = url
        .replace(/&/g, '&')
        .replace(/</g, '<')
        .replace(/>/g, '>')
        .replace(/"/g, '"');
      if (!isSafeHttpUrl(decoded)) return url;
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

  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*([^*]+)\*(?![*])/g, '$1<em>$2</em>');
  s = s.replace(/(^|[^_])_([^_]+)_(?![_])/g, '$1<em>$2</em>');

  s = s
    .replace(/\r\n|\r/g, '\n')
    .split('\n')
    .map(preserveLeadingWhitespace)
    .join('<br>');

  return s;
}

export function indentTextareaLines(
  value: string,
  start: number,
  end: number,
  outdent: boolean,
  unit = INDENT_UNIT
): { next: string; selStart: number; selEnd: number } {
  const lineStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
  const nlAfter = value.indexOf('\n', end);
  const lineEnd = nlAfter === -1 ? value.length : nlAfter;
  const block = value.slice(lineStart, lineEnd);
  const lines = block.split('\n');
  let deltaStart = 0;
  let deltaEnd = 0;

  const nextLines = lines.map((line, i) => {
    if (outdent) {
      let cut = 0;
      if (line.startsWith(unit)) cut = unit.length;
      else if (line.startsWith('\t')) cut = 1;
      else if (line.startsWith(' ')) cut = 1;
      if (i === 0) deltaStart -= cut;
      deltaEnd -= cut;
      return line.slice(cut);
    }
    if (i === 0) deltaStart += unit.length;
    deltaEnd += unit.length;
    return unit + line;
  });

  const nextBlock = nextLines.join('\n');
  const next = value.slice(0, lineStart) + nextBlock + value.slice(lineEnd);
  return {
    next,
    selStart: Math.max(lineStart, start + deltaStart),
    selEnd: Math.max(lineStart, end + deltaEnd),
  };
}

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
