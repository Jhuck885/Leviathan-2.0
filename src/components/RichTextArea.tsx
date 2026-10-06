'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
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
  splitLineAlign,
  withLineAlign,
  stripRichMarkers,
  splitRichTextAt,
} from '@/lib/om-rich-text';
import {
  applyMultiLineBold,
  applyMultiLineFontSize,
  applyMultiLineFontColor,
  applyMultiLineItalic,
  applyMultiLineUnderline,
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
  /** Left, Center, Right, Justify for the highlighted lines. */
  alignButtons?: boolean;
};

type Line = { indent: number; text: string };

function parseLines(raw: string): Line[] {
  const parts = String(raw || '').replace(/\r\n|\r/g, '\n').split('\n');
  if (!parts.length) return [{ indent: 0, text: '' }];
  return parts.map((line) => {
    const m = line.match(/^([ \t\u00a0]*)([\s\S]*)$/);
    const lead = (m ? m[1] : '').replace(/\t/g, INDENT_UNIT).replace(/\u00a0/g, ' ');
    const level = Math.min(8, Math.floor(lead.length / INDENT_UNIT.length));
    const leftover = lead.slice(level * INDENT_UNIT.length);
    return { indent: level, text: leftover + (m ? m[2] : line) };
  });
}

function joinLines(lines: Line[]): string {
  return lines.map((l) => INDENT_UNIT.repeat(Math.max(0, l.indent)) + l.text).join('\n');
}

function lineEls(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('[data-om-line]')];
}

function styleLine(el: HTMLElement, indent: number, align?: 'left' | 'center' | 'right' | 'justify') {
  const next = align || (el.dataset.align as 'left' | 'center' | 'right' | 'justify') || 'left';
  el.dataset.omLine = '1';
  el.dataset.indent = String(indent);
  el.dataset.align = next;
  el.style.paddingLeft = `${8 + indent * INDENT_PX}px`;
  el.style.minHeight = '1.35em';
  el.style.outline = 'none';
  el.style.whiteSpace = 'pre-wrap';
  el.style.wordBreak = 'normal';
  el.style.overflowWrap = 'break-word';
  el.style.textAlign = next;
}

function makeLine(indent: number, text: string): HTMLElement {
  const split = splitLineAlign(text);
  const el = document.createElement('div');
  styleLine(el, indent, split.align);
  if (!split.text) el.appendChild(document.createElement('br'));
  else el.innerHTML = displayLineHtml(split.text);
  return el;
}

function paint(root: HTMLElement, raw: string) {
  root.innerHTML = '';
  parseLines(raw).forEach((line) => root.appendChild(makeLine(line.indent, line.text)));
}

function readLines(root: HTMLElement): Line[] {
  const out: Line[] = [];
  const pushRaw = (raw: string, baseIndent: number) => {
    String(raw || '')
      .replace(/\r\n|\r/g, '\n')
      .split('\n')
      .forEach((part) => {
        const parsed = parseLines(part)[0] || { indent: 0, text: '' };
        out.push({
          indent: Math.min(8, baseIndent + parsed.indent),
          text: canonicalizeRichText(parsed.text),
        });
      });
  };
  const nodes = [...root.childNodes];
  if (!nodes.length) return [{ indent: 0, text: '' }];
  nodes.forEach((node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const t = node.textContent || '';
      if (!t.replace(/\n/g, '').length) return;
      pushRaw(t, 0);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const base = Math.max(0, parseInt(el.dataset.indent || '0', 10) || 0);
    const align = (el.dataset.align || 'left') as 'left' | 'center' | 'right' | 'justify';
    pushRaw(withLineAlign(serializeLineEl(el), align), base);
  });
  return out.length ? out : [{ indent: 0, text: '' }];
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
  const point = findTextPoint(el, Math.max(0, offset));
  if (point) {
    placeSelection(el, offset, offset);
    return;
  }
  const sel = window.getSelection();
  if (!sel) return;
  const r = document.createRange();
  r.selectNodeContents(el);
  r.collapse(true);
  sel.removeAllRanges();
  sel.addRange(r);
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
    if (!/\{(?:\/)?(?:b|i|u|size|color|align)\b/i.test(el.textContent || '')) return;
    const indent = parseInt(el.dataset.indent || '0', 10) || 0;
    const align = (el.dataset.align || 'left') as 'left' | 'center' | 'right' | 'justify';
    const text = serializeLineEl(el);
    el.innerHTML = displayLineHtml(text);
    styleLine(el, indent, align);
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
  alignButtons = false,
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

  const applySize = (dir: 1 | -1) => {
    const root = prepareLines();
    if (!root) return;
    restoreSaved();
    applyMultiLineFontSize(root, dir, savedSelRef.current);
    emit();
  };

  const applyWrap = (kind: 'bold' | 'italic' | 'underline') => {
    const root = prepareLines();
    if (!root) return;
    restoreSaved();
    if (kind === 'bold') applyMultiLineBold(root, savedSelRef.current);
    else if (kind === 'underline') applyMultiLineUnderline(root, savedSelRef.current);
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
    repairLeakedMarkers(root);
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
    if (!el.contains(range.startContainer)) return;
    if (!range.collapsed) range.deleteContents();
    const live = window.getSelection();
    const current = live && live.rangeCount ? live.getRangeAt(0) : range;

    const indent = parseInt(el.dataset.indent || '0', 10) || 0;
    const align = (el.dataset.align || 'left') as 'left' | 'center' | 'right' | 'justify';
    const full = serializeLineEl(el);
    const total = stripRichMarkers(full).length;
    let tailText = '';
    try {
      const rest = document.createRange();
      rest.selectNodeContents(el);
      rest.setStart(current.endContainer, current.endOffset);
      tailText = rest.toString();
    } catch {
      tailText = '';
    }
    const at = tailText ? Math.max(0, total - tailText.length) : total;
    const parts = splitRichTextAt(full, at);
    const before = parts.before;
    let moving = parts.after;
    const plainBefore = stripRichMarkers(before);
    const mark = listMarkOf(plainBefore);
    if (mark && plainBefore.trim() === mark && !stripRichMarkers(moving).trim()) {
      el.innerHTML = displayLineHtml(before);
      styleLine(el, indent, align);
      const neu = makeLine(indent, '');
      el.after(neu);
      placeCaret(neu, 0);
      emit();
      return;
    }
    if (mark && !listMarkOf(stripRichMarkers(moving))) moving = withListMark(moving, mark);
    el.innerHTML = displayLineHtml(before);
    styleLine(el, indent, align);
    const neu = makeLine(indent, withLineAlign(moving, align));
    el.after(neu);
    const plainMoving = stripRichMarkers(moving);
    const caretAt = mark && plainMoving.startsWith(mark) ? mark.length + 1 : 0;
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
    const keepVisible = (prev.textContent || '').replace(/\n/g, '').length;
    while (el.firstChild) prev.appendChild(el.firstChild);
    el.remove();
    refreshLine(prev);
    placeCaret(prev, keepVisible);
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
    } else if (key === 'u') {
      e.preventDefault();
      applyWrap('underline');
    } else if (key === 'k') {
      e.preventDefault();
      applyLink();
    }
  };

  const holdSel = (e: React.MouseEvent) => {
    e.preventDefault();
    rememberRange();
  };

  const [lineAlign, setLineAlign] = useState<'left' | 'center' | 'right' | 'justify'>('left');

  const applyLineAlign = (next: 'left' | 'center' | 'right' | 'justify') => {
    const root = prepareLines();
    if (!root) return;
    restoreSaved();
    const lines = selectedLineEls(root);
    const targets = lines.length ? lines : caretLine() ? [caretLine() as HTMLElement] : [];
    targets.forEach((el) => styleLine(el, parseInt(el.dataset.indent || '0', 10) || 0, next));
    setLineAlign(next);
    emit();
  };

  const btn =
    'inline-flex items-center justify-center rounded border border-gray-300 bg-white text-gray-700 hover:border-mci-red hover:text-mci-red font-semibold';

  return (
    <div className="w-full">
      <div className={compact ? 'flex items-center gap-1 mb-0.5 flex-wrap' : 'flex items-center gap-1.5 mb-1 flex-wrap'}>
        <button type="button" title="Smaller text" onMouseDown={holdSel} onClick={() => applySize(-1)} className={`${btn} ${compact ? 'text-[10px] px-1 h-6' : 'text-[11px] px-1.5 h-7'}`}>
          A-
        </button>
        <button type="button" title="Larger text" onMouseDown={holdSel} onClick={() => applySize(1)} className={`${btn} ${compact ? 'text-[12px] px-1 h-6' : 'text-[14px] px-1.5 h-7'}`}>
          A+
        </button>
        <button type="button" title="Bold (Ctrl+B)" onMouseDown={holdSel} onClick={() => applyWrap('bold')} className={`${btn} ${compact ? 'text-[10px] w-6 h-6' : 'text-[11px] w-7 h-7'}`}>
          <span className="font-bold">B</span>
        </button>
        <button type="button" title="Italic (Ctrl+I)" onMouseDown={holdSel} onClick={() => applyWrap('italic')} className={`${btn} ${compact ? 'text-[11px] w-6 h-6' : 'text-[11px] w-7 h-7'}`}>
          <span className="italic font-serif">I</span>
        </button>
        <button type="button" title="Underline (Ctrl+U)" onMouseDown={holdSel} onClick={() => applyWrap('underline')} className={`${btn} ${compact ? 'text-[11px] w-6 h-6' : 'text-[11px] w-7 h-7'}`}>
          <span className="underline">U</span>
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
        <button type="button" title="Indent (Tab)" aria-label="Indent" onMouseDown={holdSel} onClick={() => applyIndent(false)} className={`${btn} ${compact ? 'text-[13px] px-1.5 h-6' : 'text-[14px] px-2 h-7'}`}>
          {INDENT_ICON}
        </button>
        <button type="button" title="Outdent (Shift+Tab)" aria-label="Outdent" onMouseDown={holdSel} onClick={() => applyIndent(true)} className={`${btn} ${compact ? 'text-[13px] px-1.5 h-6' : 'text-[14px] px-2 h-7'}`}>
          {OUTDENT_ICON}
        </button>
        {alignButtons
          ? (['left', 'center', 'right', 'justify'] as const).map((side) => (
              <button
                key={side}
                type="button"
                title={side === 'justify' ? 'Justify the highlighted lines' : side[0].toUpperCase() + side.slice(1) + ' the highlighted lines'}
                onMouseDown={holdSel}
                onClick={() => applyLineAlign(side)}
                className={`${btn} ${compact ? 'text-[10px] px-1.5 h-6' : 'text-[11px] px-2 h-7'}`}
                style={
                  lineAlign === side
                    ? { background: '#1565A3', color: '#fff', borderColor: '#1565A3' }
                    : undefined
                }
              >
                {side === 'left' ? 'Left' : side === 'center' ? 'Center' : side === 'right' ? 'Right' : 'Justify'}
              </button>
            ))
          : null}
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
          if (!text) return;
          const root = rootRef.current;
          if (!root) return;
          focusedRef.current = true;
          if (!lineEls(root).length) paint(root, root.innerText || '');
          const lines = readLines(root);
          const pasted = parseLines(text);
          let startLine = Math.max(0, lines.length - 1);
          let endLine = startLine;
          let startOff = lines[startLine]?.text.length || 0;
          let endOff = startOff;
          const sel = window.getSelection();
          if (sel && sel.rangeCount) {
            const range = sel.getRangeAt(0);
            const nodes = lineEls(root);
            const a = closestLine(range.startContainer);
            const b = closestLine(range.endContainer);
            if (a) {
              const idx = nodes.indexOf(a);
              if (idx >= 0) {
                startLine = idx;
                const off = offsetFromLineStart(a, range.startContainer, range.startOffset);
                startOff = off >= 0 ? off : (lines[idx]?.text.length || 0);
              }
            }
            if (b) {
              const idx = nodes.indexOf(b);
              if (idx >= 0) {
                endLine = idx;
                const off = offsetFromLineStart(b, range.endContainer, range.endOffset);
                endOff = off >= 0 ? off : (lines[idx]?.text.length || 0);
              }
            }
          }
          if (startLine > endLine || (startLine === endLine && startOff > endOff)) {
            const sl = startLine;
            const so = startOff;
            startLine = endLine;
            startOff = endOff;
            endLine = sl;
            endOff = so;
          }
          const before = (lines[startLine]?.text || '').slice(0, startOff);
          const after = (lines[endLine]?.text || '').slice(endOff);
          const baseIndent = lines[startLine]?.indent || 0;
          const merged: Line[] = lines.slice(0, startLine);
          if (pasted.length === 1) {
            merged.push({
              indent: before ? baseIndent : baseIndent + pasted[0].indent,
              text: before + pasted[0].text + after,
            });
          } else {
            merged.push({
              indent: before ? baseIndent : baseIndent + pasted[0].indent,
              text: before + pasted[0].text,
            });
            for (let i = 1; i < pasted.length - 1; i++) merged.push(pasted[i]);
            const last = pasted[pasted.length - 1];
            merged.push({ indent: last.indent, text: last.text + after });
          }
          merged.push(...lines.slice(endLine + 1));
          const next = joinLines(merged);
          paint(root, next);
          lastRef.current = next;
          onChange(next);
          const caretLineIndex = startLine + pasted.length - 1;
          const caretOff =
            pasted.length === 1
              ? before.length + pasted[0].text.length
              : pasted[pasted.length - 1].text.length;
          const el = lineEls(root)[caretLineIndex];
          if (el) placeCaret(el, caretOff);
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
