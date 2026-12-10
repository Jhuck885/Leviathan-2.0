'use client';

import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import {
  cellEditorHtml,
  cellLinkText,
  domPosAt,
  rawOffsetAt,
  readCellEditor,
  RICH_CELL_KEY,
  type RichCellHandle,
} from '@/lib/om-cell-rich';
import { safeLinkHref, splitFieldLineAt, toggleFieldStyle } from '@/lib/om-rich-text';

type Snap = { raw: string; start: number; end: number };

/**
 * A table cell's text editor: bold, underline and sub/superscript show as they print (as in body text),
 * the stored text keeps its {b}/{u}/{sub}/{sup} marks byte for byte. A value that would not read back
 * exactly stays in the plain field (`fallback`), so no stored text is ever rewritten.
 */
export function OmRichCell({
  value,
  onChange,
  className,
  style,
  fallback,
}: {
  value: string;
  onChange: (next: string) => void;
  className: string;
  style?: CSSProperties;
  fallback: () => React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const shownRaw = useRef<string | null>(null);
  const lastSel = useRef({ start: value.length, end: value.length });
  const undo = useRef<Snap[]>([]);
  const redo = useRef<Snap[]>([]);
  const lastTyped = useRef(0);
  const [plain, setPlain] = useState(false);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  function selection(): { start: number; end: number } {
    const root = ref.current;
    const sel = root?.ownerDocument.getSelection();
    if (root && sel && sel.rangeCount && root.contains(sel.anchorNode) && root.contains(sel.focusNode)) {
      const r = sel.getRangeAt(0);
      const a = rawOffsetAt(root, r.startContainer, r.startOffset);
      const b = rawOffsetAt(root, r.endContainer, r.endOffset);
      lastSel.current = { start: Math.min(a, b), end: Math.max(a, b) };
    }
    return lastSel.current;
  }

  function select(start: number, end: number) {
    const root = ref.current;
    if (!root) return;
    const sel = root.ownerDocument.getSelection();
    if (!sel) return;
    const a = domPosAt(root, start);
    const b = domPosAt(root, end);
    const range = root.ownerDocument.createRange();
    range.setStart(a.node, a.offset);
    range.setEnd(b.node, b.offset);
    sel.removeAllRanges();
    sel.addRange(range);
    lastSel.current = { start, end };
  }

  function paint(raw: string): boolean {
    const root = ref.current;
    if (!root) return false;
    root.innerHTML = cellEditorHtml(raw);
    shownRaw.current = raw;
    if (readCellEditor(root).raw !== raw) {
      setPlain(true);
      return false;
    }
    return true;
  }

  function current(): string {
    return shownRaw.current ?? value;
  }

  function write(text: string, start: number, end: number, from?: Snap) {
    const before = from ?? { raw: current(), ...selection() };
    if (text === before.raw) {
      ref.current?.focus();
      select(start, end);
      return;
    }
    undo.current.push(before);
    redo.current = [];
    lastTyped.current = 0;
    if (!paint(text)) {
      onChangeRef.current(text);
      return;
    }
    onChangeRef.current(text);
    ref.current?.focus();
    select(start, end);
  }

  function restore(from: Snap[], to: Snap[]) {
    const snap = from.pop();
    if (!snap) return;
    to.push({ raw: current(), ...selection() });
    lastTyped.current = 0;
    paint(snap.raw);
    onChangeRef.current(snap.raw);
    select(snap.start, snap.end);
  }

  // A new line inside a bold or underline run closes the run on this line and reopens it on the next (as
  // body text does, splitRichTextAt), so the new line prints as it shows.
  function newLine() {
    const { start, end } = selection();
    const cut = splitFieldLineAt(current(), start, end);
    if (cut) write(cut.text, cut.caret, cut.caret);
    else splice('\n');
  }

  function splice(text: string) {
    const { start, end } = selection();
    const raw = current();
    write(raw.slice(0, start) + text + raw.slice(end), start + text.length, start + text.length);
  }

  // A link in the cell shows as its label: Ctrl+click opens it, double-click edits its address and text.
  function linkAt(target: EventTarget | null): HTMLAnchorElement | null {
    const a = (target as HTMLElement | null)?.closest?.('a[data-om-url]') as HTMLAnchorElement | null;
    return a && ref.current?.contains(a) ? a : null;
  }

  function editLink(a: HTMLAnchorElement) {
    const root = ref.current;
    const span = root && readCellEditor(root).spans.get(a);
    if (!span) return;
    const url = window.prompt('Link URL (https://\u2026, mailto:\u2026 or tel:\u2026)', a.dataset.omUrl || '');
    if (url === null) return;
    const label = window.prompt('Link text (what the reader sees)', a.textContent || '');
    if (label === null) return;
    const link = cellLinkText(label, url);
    if (!link) {
      window.alert('Use an http://, https://, mailto: or tel: address and plain link text.');
      return;
    }
    const raw = current();
    write(raw.slice(0, span.start) + link + raw.slice(span.end), span.start + link.length, span.start + link.length);
  }

  useLayoutEffect(() => {
    if (plain) return;
    const el = ref.current as (HTMLDivElement & { [RICH_CELL_KEY]?: RichCellHandle }) | null;
    if (!el) return;
    if (shownRaw.current !== value) paint(value);
    el[RICH_CELL_KEY] = { value: current, selection, write: (t, s, e) => write(t, s, e) };
  });

  if (plain) return <>{fallback()}</>;

  return (
    <div
      ref={ref}
      role="textbox"
      aria-multiline="true"
      contentEditable
      suppressContentEditableWarning
      data-om-rich-cell="1"
      className={className}
      style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', minHeight: '1.6em', ...style }}
      onKeyUp={() => selection()}
      onMouseUp={() => selection()}
      onClick={(e) => {
        const a = linkAt(e.target);
        if (!a) return;
        e.preventDefault();
        const href = (e.ctrlKey || e.metaKey) && safeLinkHref(a.dataset.omUrl || '');
        if (href) window.open(href, '_blank', 'noopener,noreferrer');
      }}
      onDoubleClick={(e) => {
        const a = linkAt(e.target);
        if (a) editLink(a);
      }}
      onBeforeInput={(e) => {
        const kind = (e.nativeEvent as InputEvent).inputType;
        if (kind === 'historyUndo' || kind === 'historyRedo') {
          e.preventDefault();
          if (kind === 'historyUndo') restore(undo.current, redo.current);
          else restore(redo.current, undo.current);
          return;
        }
        if (kind === 'insertParagraph' || kind === 'insertLineBreak') {
          e.preventDefault();
          newLine();
          return;
        }
        // Snapshot before a typing burst, so Ctrl+Z steps back a word or so at a time.
        const now = Date.now();
        if (now - lastTyped.current > 800) {
          undo.current.push({ raw: current(), ...selection() });
          redo.current = [];
        }
        lastTyped.current = now;
      }}
      onInput={() => {
        const root = ref.current;
        if (!root) return;
        const raw = readCellEditor(root).raw;
        shownRaw.current = raw;
        selection();
        onChangeRef.current(raw);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.nativeEvent.isComposing && e.nativeEvent.keyCode !== 229) {
          // Enter / Shift+Enter: one new line, written here (the browser would add its own blocks). Not the
          // Enter that commits an IME word (keyCode 229 in Safari, where isComposing is already false).
          e.preventDefault();
          newLine();
          return;
        }
        const mod = e.ctrlKey || e.metaKey;
        if (!mod || e.altKey) return;
        const k = e.key.toLowerCase();
        if (k === 'z' && !e.shiftKey) {
          e.preventDefault();
          restore(undo.current, redo.current);
        } else if (k === 'y' || (k === 'z' && e.shiftKey)) {
          e.preventDefault();
          restore(redo.current, undo.current);
        } else if (k === 'b' || k === 'u') {
          // Bold / Underline on the selection, as in body text (a caret alone changes nothing).
          e.preventDefault();
          const { start, end } = selection();
          const next = toggleFieldStyle(current(), start, end, k);
          if (next.text !== current()) write(next.text, next.start, next.end);
        } else if (k === 'i') {
          // No italic in a cell: keep the browser from adding its own.
          e.preventDefault();
        }
      }}
      onPaste={(e) => {
        e.preventDefault();
        splice(e.clipboardData.getData('text/plain').replace(/\r\n|\r/g, '\n'));
      }}
      onDrop={(e) => e.preventDefault()}
    />
  );
}
