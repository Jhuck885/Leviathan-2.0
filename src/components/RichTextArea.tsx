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
  BULLET_OPTIONS,
  listMarkOf,
  withListMark,
  canonicalizeRichText,
} from '@/lib/om-rich-text';
import {
  applyMultiLineBold,
  applyMultiLineFontColor,
  applyMultiLineItalic,
  type ColorSavedSel,
} from '@/lib/om-font-color-apply';
import { INDENT_ICON, OUTDENT_ICON } from '@/lib/om-indent-icons';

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
  if (!els.length) return [{ indent: 0, text: root.innerText || root.textContent || '' }];
  return els.map((el) => ({
    indent: Math.max(0, parseInt(el.dataset.indent || '0', 10) || 0),
    text: canonicalizeRichText(serializeLineEl(el)),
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

function offsetFromLineStart(el: HTMLElement, container: Node, offset: number): number {
  try {
    const pre = document.createRange();
    pre.selectNodeContents(el);
    pre.setEnd(container, offset);
    return pre.toString().length;
  } catch {
    return -1;
  }
}

function lineIntersection(el: HTMLElement, range: Range): { start: number; end: number } {
  const len = (el.textContent || '').length;
  const startAt = offsetFromLineStart(el, range.startContainer, range.startOffset);
  const endAt = offsetFromLineStart(el, range.endContainer, range.endOffset);
  let start = startAt >= 0 ? startAt : 0;
  let end = endAt >= 0 ? endAt : len;
  if (start > end) {
    const tmp = start;
    start = end;
    end = tmp;
  }
  return { start: Math.max(0, start), end: Math.min(len, end) };
}

function offsetsInLine(el: HTMLElement, range: Range): { start: number; end: number } {
  return lineIntersection(el, range);
}

function findTextPoint(el: HTMLElement, offset: number): { node: Node; offset: number } | null {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const points: { node: Node; at: number }[] = [];
  let seen = 0;
  let node = walker.nextNode();
  while (node) {
    const len = (node.textContent || '').length;
    points.push({ node, at: seen });
    seen += len;
    node = walker.nextNode();
  }
  if (!points.length) return null;
  for (let i = 0; i < points.length; i++) {
    const len = (points[i].node.textContent || '').length;
    if (offset <= points[i].at + len) {
      return { node: points[i].node, offset: Math.max(0, offset - points[i].at) };
    }
  }
  const last = points[points.length - 1];
  return { node: last.node, offset: (last.node.textContent || '').length };
}

function placeCaret(el: HTMLElement, offset: number) {
  placeSelection(el, offset, offset);
}

function placeSelection(el: HTMLElement, start: number, end: number) {
  placeSelectionAcross(el, start, el, end);
}

function placeSelectionAcross(
  startEl: HTMLElement,
  start: number,
  endEl: HTMLElement,
  end: number
) {
  const sel = window.getSelection();
  if (!sel) return;
  const a = findTextPoint(startEl, Math.max(0, start));
  const b = findTextPoint(endEl, Math.max(0, end));
  if (!a || !b) return;
  const r = document.createRange();
  try {
    r.setStart(a.node, a.offset);
    r.setEnd(b.node, b.offset);
  } catch {
    return;
  }
  sel.removeAllRanges();
  sel.addRange(r);
}

function repairLeakedMarkers(root: HTMLElement): void {
  lineEls(root).forEach((el) => {
    if (!/\{(?:\/)?b\}|\{(?:\/)?i\}|\{color:\s*#[0-9A-Fa-f]{3,8}\s*\}|\{\/color\}/i.test(el.textContent || '')) {
      return;
    }
    const indent = parseInt(el.dataset.indent || '0', 10) || 0;
    el.innerHTML = displayLineHtml(serializeLineEl(el));
    styleLine(el, indent);
  });
}

function refreshLine(el: HTMLElement) {
  const indent = parseInt(el.dataset.indent || '0', 10) || 0;
  const text = serializeLineEl(el);
  el.innerHTML = displayLineHtml(text);
  styleLine(el, indent);
}

function rangeOffsetsIn(el: HTMLElement, range: Range): { start: number; end: number } | null {
  try {
    const pre = document.createRange();
    pre.selectNodeContents(el);
    pre.setEnd(range.startContainer, range.startOffset);
    const start = pre.toString().length;
    pre.selectNodeContents(el);
    pre.setEnd(range.endContainer, range.endOffset);
    const end = pre.toString().length;
    return { start: Math.min(start, end), end: Math.max(start, end) };
  } catch {
    return null;
  }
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
  const savedSelRef = useRef<ColorSavedSel | null>(null);
  const [hex, setHex] = useState('#1C1C1C');
  const [bulletOpen, setBulletOpen] = useState(false);

  const rememberRange = () => {
    const root = rootRef.current;
    if (!root) return;
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return;
    const range = sel.getRangeAt(0);
    if (range.collapsed || !String(range).length) return;
    const all = lineEls(root);
    if (!all.length) {
      const off = rangeOffsetsIn(root, range);
      if (!off || off.end <= off.start) return;
      savedSelRef.current = { startIndex: 0, endIndex: 0, start: off.start, end: off.end };
      return;
    }
    const lines = selectedLineEls(root);
    if (!lines.length) {
      const off = rangeOffsetsIn(root, range);
      if (!off || off.end <= off.start) return;
      savedSelRef.current = { startIndex: 0, endIndex: 0, start: off.start, end: off.end };
      return;
    }
    const first = lineIntersection(lines[0], range);
    const last = lineIntersection(lines[lines.length - 1], range);
    savedSelRef.current = {
      startIndex: Math.max(0, all.indexOf(lines[0])),
      endIndex: Math.max(0, all.indexOf(lines[lines.length - 1])),
      start: first.start,
      end: last.end,
    };
  };

  const restoreSaved = () => {
    const root = rootRef.current;
    const saved = savedSelRef.current;
    if (!root || !saved) return;
    const all = lineEls(root);
    const startEl = all[saved.startIndex] || all[0];
    const endEl = all[saved.endIndex] || startEl;
    if (!startEl || !endEl) return;
    placeSelectionAcross(startEl, saved.start, endEl, saved.end);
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

  const prepareLines = () => {
    const root = rootRef.current;
    if (!root) return null;
    focusedRef.current = true;
    if (!lineEls(root).length) {
      paint(root, (root.innerText || root.textContent || '').replace(/\n$/, ''));
    }
    return root;
  };

  const applyBullet = (mark: string) => {
    const root = prepareLines();
    if (!root) return;
    restoreSaved();
    const lines = selectedLineEls(root);
    const targets = lines.length ? lines : caretLine() ? [caretLine() as HTMLElement] : [];
    targets.forEach((el) => {
      const indent = parseInt(el.dataset.indent || '0', 10) || 0;
      el.innerHTML = displayLineHtml(withListMark(serializeLineEl(el), mark));
      styleLine(el, indent);
    });
    const last = targets[targets.length - 1];
    if (last) placeCaret(last, (last.textContent || '').length);
    setBulletOpen(false);
    emit();
  };

  const applyWrap = (kind: 'bold' | 'italic') => {
    const root = prepareLines();
    if (!root) return;
    restoreSaved();
    if (kind === 'bold') applyMultiLineBold(root, savedSelRef.current);
    else applyMultiLineItalic(root, savedSelRef.current);
    emit();
  };

  const applyColor = (rawHex: string) => {
    const ok = normalizeHex(rawHex);
    if (!ok) return;
    setHex(ok);
    const root = prepareLines();
    if (!root) return;
    restoreSaved();
    applyMultiLineFontColor(ok, root, savedSelRef.current);
    emit();
  };

  const applyLink = () => {
    restoreSaved();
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
    const line = closestLine(a) || caretLine();
    if (line) refreshLine(line);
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
    let moving = full.slice(start);
    const mark = listMarkOf(before);
    if (mark && before.trim() === mark && !moving.trim()) {
      el.innerHTML = displayLineHtml('');
      placeCaret(el, 0);
      emit();
      return;
    }
    if (mark && !listMarkOf(moving)) moving = withListMark(moving, mark);
    el.innerHTML = displayLineHtml(before);
    const neu = makeLine(parseInt(el.dataset.indent || '0', 10) || 0, moving);
    el.after(neu);
    const caretAt = mark && moving.startsWith(mark) ? mark.length + 1 : 0;
    placeCaret(neu, caretAt);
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
      applyWrap('bold');
    } else if (key === 'i') {
      e.preventDefault();
      applyWrap('italic');
    } else if (key === 'k') {
      e.preventDefault();
      applyLink();
    }
  };

  const holdSel = (e: React.MouseEvent) => {
    e.preventDefault();
    rememberRange();
  };

  const btn =
    'inline-flex items-center justify-center rounded border border-gray-300 bg-white text-gray-700 hover:border-mci-red hover:text-mci-red font-semibold';

  return (
    <div className="w-full">
      <div className={compact ? 'flex items-center gap-1 mb-0.5 flex-wrap' : 'flex items-center gap-1.5 mb-1 flex-wrap'}>
        <button type="button" title="Bold (Ctrl+B)" onMouseDown={holdSel} onClick={() => applyWrap('bold')} className={`${btn} ${compact ? 'text-[10px] w-6 h-6' : 'text-[11px] w-7 h-7'}`}>
          <span className="font-bold">B</span>
        </button>
        <button type="button" title="Italic (Ctrl+I)" onMouseDown={holdSel} onClick={() => applyWrap('italic')} className={`${btn} ${compact ? 'text-[11px] w-6 h-6' : 'text-[11px] w-7 h-7'}`}>
          <span className="italic font-serif">I</span>
        </button>
        <span className="relative inline-flex">
          <button
            type="button"
            title="Bullet"
            aria-expanded={bulletOpen}
            aria-label="Bullet"
            onMouseDown={holdSel}
            onClick={() => setBulletOpen((open) => !open)}
            className={`${btn} ${compact ? 'text-[12px] w-6 h-6' : 'text-[14px] w-7 h-7'}`}
          >
            {'\u2022'}
          </button>
          {bulletOpen ? (
            <span className="absolute left-0 top-full z-20 mt-1 flex gap-1 rounded border border-gray-300 bg-white p-1 shadow-md">
              {BULLET_OPTIONS.map((opt) => (
                <button
                  key={opt.mark}
                  type="button"
                  title={opt.label}
                  aria-label={opt.label}
                  onMouseDown={holdSel}
                  onClick={() => applyBullet(opt.mark)}
                  className={`${btn} ${compact ? 'text-[12px] w-6 h-6' : 'text-[14px] w-7 h-7'}`}
                >
                  {opt.mark}
                </button>
              ))}
            </span>
          ) : null}
        </span>
        <button type="button" title="Hyperlink (Ctrl+K)" onMouseDown={holdSel} onClick={applyLink} className={`${btn} ${compact ? 'text-[10px] px-1.5 h-6' : 'text-[11px] px-2 h-7'}`}>
          <span className="underline font-bold text-[#1565A3]">Link</span>
        </button>
        <label
          className={`${btn} ${compact ? 'h-6 px-1' : 'h-7 px-1.5'} cursor-pointer`}
          title="Font color — select words, then pick a color"
          onMouseDown={holdSel}
        >
          <input
            type="color"
            value={normalizeHex(hex) || '#1C1C1C'}
            onMouseDown={holdSel}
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
          onFocus={rememberRange}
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
          title="Apply color to the selected words only"
          onMouseDown={holdSel}
          onClick={() => applyColor(hex)}
          className={`${btn} ${compact ? 'text-[10px] px-1.5 h-6' : 'text-[11px] px-2 h-7'}`}
        >
          Color
        </button>
        <button type="button" title="Indent (Tab)" aria-label="Indent" onMouseDown={holdSel} onClick={() => applyIndent(false)} className={`${btn} ${compact ? 'text-[13px] px-1.5 h-6' : 'text-[14px] px-2 h-7'}`}>
          {INDENT_ICON}
        </button>
        <button type="button" title="Outdent (Shift+Tab)" aria-label="Outdent" onMouseDown={holdSel} onClick={() => applyIndent(true)} className={`${btn} ${compact ? 'text-[13px] px-1.5 h-6' : 'text-[14px] px-2 h-7'}`}>
          {OUTDENT_ICON}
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
        onInput={() => {
          const root = rootRef.current;
          if (root) repairLeakedMarkers(root);
          emit();
        }}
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
