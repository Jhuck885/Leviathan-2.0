'use client';

import { useCallback, useEffect, useRef } from 'react';
import {
  indentLevelOf,
  INDENT_UNIT,
  INDENT_PX,
  isSafeHttpUrl,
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
  el.contentEditable = 'true';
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
  el.textContent = text;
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
    text: (el.textContent || '').replace(/\n/g, ''),
  }));
}

function caretLine(): HTMLElement | null {
  const sel = window.getSelection();
  if (!sel || !sel.anchorNode) return null;
  const node =
    sel.anchorNode.nodeType === Node.ELEMENT_NODE
      ? (sel.anchorNode as HTMLElement)
      : sel.anchorNode.parentElement;
  return node?.closest?.('[data-om-line]') as HTMLElement | null;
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
  return all.filter((el) => range.intersectsNode(el));
}

/** Character offset of the range start/end inside a line element. */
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
  const node = el.firstChild && el.firstChild.nodeType === Node.TEXT_NODE ? el.firstChild : el;
  const max = node.nodeType === Node.TEXT_NODE ? (node.textContent || '').length : 0;
  const r = document.createRange();
  if (node.nodeType === Node.TEXT_NODE) r.setStart(node, Math.max(0, Math.min(offset, max)));
  else {
    r.selectNodeContents(el);
    r.collapse(true);
  }
  r.collapse(true);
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
    const els = selectedLineEls(root);
    els.forEach((el) => {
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
    wrapSelection(`[${label}](`, `${url.trim()})`);
    emit();
  };

  /** Word: Enter splits at caret. If text is highlighted, that text starts the new row. */
  const splitAtSelection = () => {
    const el = caretLine();
    if (!el) return;
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return;
    const range = sel.getRangeAt(0);
    const full = el.textContent || '';
    const { start, end } = offsetsInLine(el, range);
    const before = full.slice(0, start);
    const moving = full.slice(start); // highlighted + anything after — new row
    void end;
    el.textContent = before;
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
    const keep = prev.textContent || '';
    prev.textContent = keep + (el.textContent || '');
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
      <div className={compact ? 'flex items-center gap-1 mb-0.5' : 'flex items-center gap-1.5 mb-1'}>
        <button type="button" title="Bold (Ctrl+B)" onMouseDown={(e) => e.preventDefault()} onClick={() => applyWrap('**', '**')} className={`${btn} ${compact ? 'text-[10px] w-6 h-6' : 'text-[11px] w-7 h-7'}`}>
          <span className="font-bold">B</span>
        </button>
        <button type="button" title="Italic (Ctrl+I)" onMouseDown={(e) => e.preventDefault()} onClick={() => applyWrap('*', '*')} className={`${btn} ${compact ? 'text-[10px] w-6 h-6' : 'text-[11px] w-7 h-7'}`}>
          <span className="italic font-serif">I</span>
        </button>
        <button type="button" title="Hyperlink (Ctrl+K)" onMouseDown={(e) => e.preventDefault()} onClick={applyLink} className={`${btn} ${compact ? 'text-[10px] px-1.5 h-6' : 'text-[11px] px-2 h-7'}`}>
          <span className="underline font-bold text-[#1565A3]">Link</span>
        </button>
        <button type="button" title="Indent this paragraph only (Tab)" onMouseDown={(e) => e.preventDefault()} onClick={() => applyIndent(false)} className={`${btn} ${compact ? 'text-[10px] px-1.5 h-6' : 'text-[11px] px-2 h-7'}`}>
          ⇥
        </button>
        <button type="button" title="Outdent this paragraph only (Shift+Tab)" onMouseDown={(e) => e.preventDefault()} onClick={() => applyIndent(true)} className={`${btn} ${compact ? 'text-[10px] px-1.5 h-6' : 'text-[11px] px-2 h-7'}`}>
          ⇤
        </button>
      </div>
      <div
        ref={rootRef}
        role="textbox"
        aria-multiline="true"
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
        onPaste={(e) => {
          e.preventDefault();
          const text = e.clipboardData.getData('text/plain');
          document.execCommand('insertText', false, text);
        }}
        style={{ minHeight: Math.max(70, rows * 22) }}
        className={
          className ||
          'w-full text-[13px] py-2 pr-2.5 border border-mci-border rounded focus-within:border-mci-red bg-white'
        }
      />
    </div>
  );
}
