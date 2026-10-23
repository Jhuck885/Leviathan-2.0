import { applyRichStyle, normalizeHex, parseRichRuns, type RichRun } from './om-rich-text';

/**
 * Text formatting in a table cell's field. The field holds the stored text, marks included
 * ({b} {i} {u} {color:#hex}); a command works on the visible characters (as print shows them) and
 * goes through applyRichStyle, the same path body text uses. Nothing here runs until a command does,
 * so cells nobody formats keep their text as it is.
 */
export type CellStyleKind = 'b' | 'i' | 'u';
/** Visible character offsets; `caret` is where the caret was when nothing was selected. */
export type CellScope = { selection: boolean; from: number; to: number; caret?: number };
export type CellEdit = { text: string; start: number; end: number };

type Ch = Pick<RichRun, 'b' | 'i' | 'u' | 'color'>;

function visibleChars(raw: string): Ch[] {
  const out: Ch[] = [];
  parseRichRuns(raw).forEach((run) => {
    Array.from(run.text).forEach(() => out.push({ b: run.b, i: run.i, u: run.u, color: run.color }));
  });
  return out;
}

const visibleLength = (raw: string) => visibleChars(raw).length;

/**
 * For each position of the field (0..length), the number of visible characters before it. A position
 * inside a mark (or link syntax) counts as the visible position the mark sits at.
 */
export function visibleOffsets(raw: string): number[] {
  const s = String(raw || '');
  const at: number[] = [];
  for (let p = 0; p <= s.length; p += 1) at.push(visibleLength(s.slice(0, p)));
  // A part-typed mark reads as literal text until it closes; the smallest count at or after a
  // position is the one print gives it.
  for (let p = s.length - 1; p >= 0; p -= 1) at[p] = Math.min(at[p], at[p + 1]);
  return at;
}

/** The scope a command acts on: the selected characters, or the whole cell when nothing is selected. */
export function cellScope(raw: string, selStart: number, selEnd: number): CellScope {
  const at = visibleOffsets(raw);
  const clamp = (n: number) => Math.max(0, Math.min(at.length - 1, n));
  const a = at[clamp(Math.min(selStart, selEnd))];
  const b = at[clamp(Math.max(selStart, selEnd))];
  if (b > a) return { selection: true, from: a, to: b };
  return { selection: false, from: 0, to: at[at.length - 1], caret: a };
}

export type CellStyleState = {
  /** The scope has characters to format. */
  some: boolean;
  /** Each is true only when every character in the scope has it. */
  b: boolean;
  i: boolean;
  u: boolean;
  /** The colour across the whole scope; null for the default ink; undefined when it is mixed. */
  color: string | null | undefined;
  /** Any of {b} {i} {u} {color} anywhere in the scope. */
  formatted: boolean;
};

export function cellStyleState(raw: string, scope: CellScope): CellStyleState {
  const chars = visibleChars(raw).slice(scope.from, scope.to);
  if (!chars.length) return { some: false, b: false, i: false, u: false, color: null, formatted: false };
  const first = chars[0].color;
  return {
    some: true,
    b: chars.every((c) => c.b),
    i: chars.every((c) => c.i),
    u: chars.every((c) => c.u),
    color: chars.every((c) => c.color === first) ? first : undefined,
    formatted: chars.some((c) => c.b || c.i || c.u || c.color),
  };
}

/** The field positions that select visible characters [from, to) of `text`, inside any marks. */
export function fieldRange(text: string, from: number, to: number): { start: number; end: number } {
  const at = visibleOffsets(text);
  let start = at.lastIndexOf(from);
  let end = at.indexOf(to);
  if (start < 0) start = text.length;
  if (end < 0) end = text.length;
  return { start: Math.min(start, end), end };
}

/** The new text, with the selection put back: the same characters, or the caret where it was. */
function edit(scope: CellScope, text: string): CellEdit {
  if (scope.selection) return { text, ...fieldRange(text, scope.from, scope.to) };
  const at = visibleOffsets(text);
  const p = at.indexOf(Math.min(scope.caret ?? at[at.length - 1], at[at.length - 1]));
  const caret = p < 0 ? text.length : p;
  return { text, start: caret, end: caret };
}

/** Bold, italic or underline on the scope: on unless all of it has it already, then off. */
export function toggleCellStyle(raw: string, scope: CellScope, kind: CellStyleKind): CellEdit & { on: boolean } {
  const before = cellStyleState(raw, scope);
  if (!before.some) return { ...edit(scope, raw), on: false };
  const on = !before[kind];
  return { ...edit(scope, applyRichStyle(raw, scope.from, scope.to, kind)), on };
}

/** A colour on the scope; null (Default (ink)) removes the colour mark and never writes a hex. */
export function setCellColor(raw: string, scope: CellScope, hex: string | null): CellEdit {
  const ok = hex ? normalizeHex(hex) : null;
  if (!cellStyleState(raw, scope).some || (hex && !ok)) return edit(scope, raw);
  return edit(scope, applyRichStyle(raw, scope.from, scope.to, 'color', ok));
}

/** Clear formatting: {b} {i} {u} and {color} off across the scope. Alignment is the cell's, not the text's. */
export function clearCellFormatting(raw: string, scope: CellScope): CellEdit {
  let text = raw;
  for (const kind of ['b', 'i', 'u'] as const) {
    const chars = visibleChars(text).slice(scope.from, scope.to);
    if (!chars.some((c) => c[kind])) continue;
    // applyRichStyle turns a partly styled scope on first; a second pass turns all of it off.
    if (!chars.every((c) => c[kind])) text = applyRichStyle(text, scope.from, scope.to, kind);
    text = applyRichStyle(text, scope.from, scope.to, kind);
  }
  if (visibleChars(text).slice(scope.from, scope.to).some((c) => c.color)) {
    text = applyRichStyle(text, scope.from, scope.to, 'color', null);
  }
  return edit(scope, text);
}

/** The field holds formatting marks (so it renders formatted when it is not being edited). */
export function hasCellFormatting(raw: string): boolean {
  return /\{(?:b|i|u|color:\s*#[0-9A-Fa-f]{3,8}\s*)\}/i.test(String(raw || ''));
}

/** Ctrl/⌘+B, I or U (no Shift or Alt): the style it toggles. */
export function cellStyleForKey(e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }): CellStyleKind | null {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return null;
  const k = e.key.toLowerCase();
  return k === 'b' || k === 'i' || k === 'u' ? k : null;
}

export const CELL_STYLE_NAME: Record<CellStyleKind, string> = { b: 'Bold', i: 'Italic', u: 'Underline' };

/** "Bold on, selected text", for the polite live region. */
export function cellToggleAnnouncement(kind: CellStyleKind, on: boolean, scope: CellScope): string {
  return `${CELL_STYLE_NAME[kind]} ${on ? 'on' : 'off'}, ${scope.selection ? 'selected text' : 'whole cell'}`;
}

export type CellMarkKind = CellStyleKind | 'color';

const MARK_TOKEN = /\{(\/?)(b|i|u)\}|\{(\/)color\}|\{color:\s*(#[0-9A-Fa-f]{3,8})\s*\}/gi;

/**
 * The first {b} {i} {u} or {color:#hex} that is still open at the end of the field (print runs it to
 * the end of the cell), else null. Counts opens and closes the way the print parser does; a broken
 * colour mark ({color:#zz}) prints as text and is not a mark.
 */
export function unclosedCellMark(raw: string): CellMarkKind | null {
  const open: Record<CellMarkKind, number[]> = { b: [], i: [], u: [], color: [] };
  const s = String(raw || '');
  for (const m of s.matchAll(MARK_TOKEN)) {
    const at = m.index ?? 0;
    if (m[2]) {
      const kind = m[2].toLowerCase() as CellStyleKind;
      if (m[1]) open[kind].pop();
      else open[kind].push(at);
    } else if (m[3]) {
      open.color.pop();
    } else if (m[4] && normalizeHex(m[4])) {
      open.color.push(at);
    }
  }
  let first: CellMarkKind | null = null;
  let firstAt = Infinity;
  for (const kind of ['b', 'i', 'u', 'color'] as const) {
    const at = open[kind][0];
    if (at !== undefined && at < firstAt) {
      first = kind;
      firstAt = at;
    }
  }
  return first;
}

const MARK_WORD: Record<CellMarkKind, string> = { b: 'bold', i: 'italic', u: 'underline', color: 'the text color' };

/** The active-cell hint for an unclosed mark: "Unclosed {b}: bold runs to the end of the cell." */
export function unclosedMarkHint(kind: CellMarkKind): string {
  return `Unclosed {${kind}}: ${MARK_WORD[kind]} runs to the end of the cell.`;
}
