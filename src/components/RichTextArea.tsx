'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  indentLevelOf,
  INDENT_UNIT,
  INDENT_PX,
  isSafeHttpUrl,
  normalizeHex,
  displayLineHtml,
  serializeLineEl,
  stripColorMarkers,
} from '@/lib/om-rich-text';

type Props = {
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  placeholder?: string;
  className?: string;
  compact?: boolean;
};

type Line = { indent: number; text: string };

function parseLines(raw: string): Line[] {
  const parts = String(raw || '').replace(/\r\n|\r/g, '\n').split('\n');
  if (!parts.length) return [{ indent: 0, text: '' }];
  return parts.map((line) => {
    const m = line.match(/^([ \t]*)([\s\S]*)$/);
    return { indent: indentLevelOf(m ? m[1] : ''), text: m ? m[2] : line };
  });
}

function joinLines(lines: Line[]): string {
  return lines.map((l) => INDENT_UNIT.repeat(Math.max(0, l.indent)) + l.text).join('\n');
}

function lineEls(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('[data-om-line]')];
}

function styleLine(el: HTMLElement, indent: number) {
  el.dataset.omLine = '1';
  el.dataset.indent = String(indent);
  el.style.paddingLeft = `${8 + indent * INDENT_PX}px`;
  el.style.minHeight = '1.35em';
  el.style.outline = 'none';
  el.style.whiteSpace = 'pre-wrap';
  el.style.wordBreak = 'break-word';
}

function makeLine(indent: number, text: string): HTMLElement {
  const el = document.createElement('div');
  styleLine(el, indent);
  el.innerHTML = displayLineHtml(text);
  return el;
}

function paint(root: HTMLElement, raw: string) {
  root.innerHTML = '';
  parseLines(raw).forEach((line) => root.appendChild(makeLine(line.indent, line.text)));
}

function readLines(root: HTMLElement): Line[] {
  const els = lineEls(root);
  if (!els.length) return [{ indent: 0, text: '' }];
  return els.map((el) => ({
    indent: Math.max(0, parseInt(el.dataset.indent || '0', 10) || 0),
    text: serializeLineEl(el),
  }));
}

function closestLine(node: Node | null): HTMLElement | null {
  if (!node) return null;
  const el = node.nodeType === Node.ELEMENT_NODE ? (node as HTMLElement) : node.parentElement;
  return (el?.closest?.('[data-om-line]') as HTMLElement | null) || null;
}

function caretLine(): HTMLElement | null {
  const sel = window.getSelection();
  return closestLine(sel?.anchorNode || null);
}

function selectedLineEls(root: HTMLElement): HTMLElement[] {
  const sel = window.getSelection();
  const all = lineEls(root);
  if (!sel || sel.rangeCount === 0) {
    const one = caretLine();
    return one ? [one] : [];
  }
  const range = sel.getRangeAt(0);
  if (range.collapsed) {
    const one = caretLine();
    return one ? [one] : [];
  }
  const hit = all.filter((el) => range.intersectsNode(el));
  return hit.length ? hit : caretLine() ? [caretLine() as HTMLElement] : [];
}

function offsetsInLine(el: HTMLElement, range: Range): { start: number; end: number } {
  const pre = document.createRange();
  pre.selectNodeContents(el);
  try {
    pre.setEnd(range.startContainer, range.startOffset);
  } catch {
    return { start: 0, end: (el.textContent || '').length };
  }
  const start = pre.toString().length;
  const mid = document.createRange();
  mid.selectNodeContents(el);
  try {
    mid.setEnd(range.endContainer, range.endOffset);
  } catch {
    return { start, end: (el.textContent || '').length };
  }
  return { start, end: mid.toString().length };
}

function placeCaret(el: HTMLElement, offset: number) {
  const sel = window.getSelection();
  if (!sel) return;
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let left = offset;
  let node = walker.nextNode();
  while (node) {
    const len = (node.textContent || '').length;
    if (left <= len) {
      const r = document.createRange();
      r.setStart(node, Math.max(0, left));
      r.collapse(true);
      sel.removeAllRanges();
      sel.addRange(r);
      return;
    }
    left -= len;
    node = walker.nextNode();
  }
  const r = document.createRange();
  r.selectNodeContents(el);
  r.collapse(false);
  sel.removeAllRanges();
  sel.addRange(r);
}

function wrapSelection(open: string, close: string) {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return;
  const range = sel.getRangeAt(0);
  const text = range.toString();
  const next =
    text.startsWith(open) && text.endsWith(close) && text.length >= open.length + close.length
      ? text.slice(open.length, text.length - close.length)
      : open + text + close;
  range.deleteContents();
  range.insertNode(document.createTextNode(next));
  sel.removeAllRanges();
}

function wordBounds(text: string, pos: number): { start: number; end: number } {
  const isWord = (ch: string) => /[\w@.+-]/.test(ch);
  let start = pos;
  let end = pos;
  while (start > 0 && isWord(text[start - 1])) start -= 1;
  while (end < text.length && isWord(text[end])) end += 1;
  if (start === end) return { start: 0, end: text.length };
  return { start, end };
}

export function RichTextArea({
  value,
  onChange,
  rows = 3,
  placeholder,
  className,
  compact = false,
}: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const focusedRef = useRef(false);
  const lastRef = useRef(value);
  const savedRangeRef = useRef<Range | null>(null);
  const [hex, setHex] = useState('#1C1C1C');

  const rememberRange = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount) savedRangeRef.current = sel.getRangeAt(0).cloneRange();
  };

  const emit = useCallback(() => {
    const root = rootRef.current;
    if (!root) return;
    const next = joinLines(readLines(root));
    lastRef.current = next;
    onChange(next);
  }, [onChange]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    if (focusedRef.current) return;
    if (lastRef.current === value && root.childElementCount) return;
    paint(root, value);
    lastRef.current = value;
  }, [value]);

  const applyIndent = (outdent: boolean) => {
    const root = rootRef.current;
    if (!root) return;
    selectedLineEls(root).forEach((el) => {
      let n = parseInt(el.dataset.indent || '0', 10) || 0;
      n = outdent ? Math.max(0, n - 1) : Math.min(8, n + 1);
      styleLine(el, n);
    });
    emit();
  };

  const applyWrap = (open: string, close: string) => {
    wrapSelection(open, close);
    emit();
  };

  const applyColor = (rawHex: string) => {
    const ok = normalizeHex(rawHex);
    if (!ok) return;
    setHex(ok);
    const root = rootRef.current;
    if (!root) return;

    const sel = window.getSelection();
    if (savedRangeRef.current) {
      try {
        sel?.removeAllRanges();
        sel?.addRange(savedRangeRef.current);
      } catch {
        /* range from a detached node — fall through */
      }
    }

    const line = caretLine() || lineEls(root)[0];
    if (!line) return;
    const live = window.getSelection();
    const range = live && live.rangeCount ? live.getRangeAt(0) : null;
    const full = serializeLineEl(line);
    let start = 0;
    let end = full.length;
    if (range && line.contains(range.commonAncestorContainer)) {
      const off = offsetsInLine(line, range);
      start = off.start;
      end = off.end;
    }
    if (start === end) {
      const bounds = wordBounds(full, start);
      start = bounds.start;
      end = bounds.end;
    }
    if (start > end) {
      const t = start;
      start = end;
      end = t;
    }
    const selected = full.slice(start, end);
    if (!selected) return;
    const next =
      full.slice(0, start) +
      `{color:${ok}}` +
      stripColorMarkers(selected) +
      `{/color}` +
      full.slice(end);
    line.innerHTML = displayLineHtml(next);
    emit();
  };

  const applyLink = () => {
    const sel = window.getSelection();
    const selected = sel && sel.rangeCount ? sel.toString().trim() : '';
    const url = window.prompt(
      'Enter URL (https://\u2026)',
      selected.startsWith('http') ? selected : 'https://'
    );
    if (!url || !url.trim()) return;
    if (!isSafeHttpUrl(url.trim())) {
      alert('Only http:// or https:// links are allowed.');
      return;
    }
    const label =
      selected && !selected.startsWith('http')
        ? selected
        : window.prompt('Link text (what the reader sees)', selected || 'link') || 'link';
    const a = document.createElement('a');
    a.className = 'om-link';
    a.href = url.trim();
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.style.color = '#1565A3';
    a.style.fontWeight = '700';
    a.style.textDecoration = 'underline';
    a.textContent = label;
    const live = window.getSelection();
    if (live && live.rangeCount && !live.getRangeAt(0).collapsed) {
      live.getRangeAt(0).deleteContents();
      live.getRangeAt(0).insertNode(a);
    } else {
      caretLine()?.appendChild(a);
    }
    emit();
  };

  const splitAtSelection = () => {
    const el = caretLine();
    if (!el) return;
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return;
    const range = sel.getRangeAt(0);
    const full = serializeLineEl(el);
    const { start } = offsetsInLine(el, range);
    const before = full.slice(0, start);
    const moving = full.slice(start);
    el.innerHTML = displayLineHtml(before);
    const neu = makeLine(parseInt(el.dataset.indent || '0', 10) || 0, moving);
    el.after(neu);
    placeCaret(neu, 0);
    emit();
  };

  const mergeWithPrevious = () => {
    const el = caretLine();
    const prev = el?.previousElementSibling as HTMLElement | null;
    if (!el || !prev || !prev.dataset.omLine) return false;
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount || !sel.isCollapsed) return false;
    const { start } = offsetsInLine(el, sel.getRangeAt(0));
    if (start > 0) return false;
    const keep = serializeLineEl(prev);
    const add = serializeLineEl(el);
    prev.innerHTML = displayLineHtml(keep + add);
    el.remove();
    placeCaret(prev, keep.length);
    emit();
    return true;
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      applyIndent(e.shiftKey);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      splitAtSelection();
      return;
    }
    if (e.key === 'Backspace') {
      if (mergeWithPrevious()) e.preventDefault();
      return;
    }
    if (!(e.ctrlKey || e.metaKey)) return;
    const key = e.key.toLowerCase();
    if (key === 'b') {
      e.preventDefault();
      applyWrap('**', '**');
    } else if (key === 'i') {
      e.preventDefault();
      applyWrap('*', '*');
    } else if (key === 'k') {
      e.preventDefault();
      applyLink();
    }
  };

  const btn =
    'inline-flex items-center justify-center rounded border border-gray-300 bg-white text-gray-700 hover:border-mci-red hover:text-mci-red font-semibold';

  return (
    <div className="w-full">
      <div className={compact ? 'flex items-center gap-1 mb-0.5 flex-wrap' : 'flex items-center gap-1.5 mb-1 flex-wrap'}>
        <button type="button" title="Bold (Ctrl+B)" onMouseDown={(e) => e.preventDefault()} onClick={() => applyWrap('**', '**')} className={`${btn} ${compact ? 'text-[10px] w-6 h-6' : 'text-[11px] w-7 h-7'}`}>
          <span className="font-bold">B</span>
        </button>
        <button type="button" title="Italic (Ctrl+I)" onMouseDown={(e) => e.preventDefault()} onClick={() => applyWrap('*', '*')} className={`${btn} ${compact ? 'text-[11px] w-6 h-6' : 'text-[11px] w-7 h-7'}`}>
          <span className="italic font-serif">I</span>
        </button>
        <button type="button" title="Hyperlink (Ctrl+K) — clickable in builder and PDF" onMouseDown={(e) => e.preventDefault()} onClick={applyLink} className={`${btn} ${compact ? 'text-[10px] px-1.5 h-6' : 'text-[11px] px-2 h-7'}`}>
          <span className="underline font-bold text-[#1565A3]">Link</span>
        </button>
        <label
          className={`${btn} ${compact ? 'h-6 px-1' : 'h-7 px-1.5'} cursor-pointer`}
          title="Font color"
          onMouseDown={(e) => {
            e.preventDefault();
            rememberRange();
          }}
        >
          <input
            type="color"
            value={normalizeHex(hex) || '#1C1C1C'}
            onMouseDown={(e) => {
              e.preventDefault();
              rememberRange();
            }}
            onChange={(e) => applyColor(e.target.value)}
            className={compact ? 'w-5 h-4 p-0 border-0 bg-transparent cursor-pointer' : 'w-6 h-5 p-0 border-0 bg-transparent cursor-pointer'}
          />
        </label>
        <input
          type="text"
          value={hex}
          spellCheck={false}
          title="Hex color"
          placeholder="#1C1C1C"
          onChange={(e) => setHex(e.target.value)}
          onBlur={() => {
            const ok = normalizeHex(hex);
            if (ok) setHex(ok);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              applyColor(hex);
            }
          }}
          className={
            compact
              ? 'w-[72px] h-6 text-[10px] px-1 border border-gray-300 rounded font-mono'
              : 'w-[84px] h-7 text-[11px] px-1.5 border border-gray-300 rounded font-mono'
          }
        />
        <button
          type="button"
          title="Apply hex color to selection"
          onMouseDown={(e) => {
            e.preventDefault();
            rememberRange();
          }}
          onClick={() => applyColor(hex)}
          className={`${btn} ${compact ? 'text-[10px] px-1.5 h-6' : 'text-[11px] px-2 h-7'}`}
        >
          Color
        </button>
        <button type="button" title="Indent selected paragraph(s) (Tab)" onMouseDown={(e) => e.preventDefault()} onClick={() => applyIndent(false)} className={`${btn} ${compact ? 'text-[10px] px-1.5 h-6' : 'text-[11px] px-2 h-7'}`}>
          ⇥
        </button>
        <button type="button" title="Outdent selected paragraph(s) (Shift+Tab)" onMouseDown={(e) => e.preventDefault()} onClick={() => applyIndent(true)} className={`${btn} ${compact ? 'text-[10px] px-1.5 h-6' : 'text-[11px] px-2 h-7'}`}>
          ⇤
        </button>
      </div>
      <div
        ref={rootRef}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        spellCheck
        lang="en"
        data-placeholder={placeholder || ''}
        onFocus={() => {
          focusedRef.current = true;
        }}
        onBlur={() => {
          focusedRef.current = false;
          emit();
        }}
        onInput={() => emit()}
        onKeyDown={onKeyDown}
        onMouseUp={rememberRange}
        onKeyUp={rememberRange}
        onClick={(e) => {
          rememberRange();
          const a = (e.target as HTMLElement | null)?.closest?.('a') as HTMLAnchorElement | null;
          if (!a || !a.href) return;
          e.preventDefault();
          e.stopPropagation();
          window.open(a.href, '_blank', 'noopener,noreferrer');
        }}
        onPaste={(e) => {
          e.preventDefault();
          const text = e.clipboardData.getData('text/plain');
          document.execCommand('insertText', false, text);
        }}
        style={{ minHeight: Math.max(70, rows * 22) }}
        className={
          className ||
          'w-full text-[13px] py-2 pr-2.5 border border-mci-border rounded focus:outline-none focus:border-mci-red bg-white'
        }
      />
    </div>
  );
}
