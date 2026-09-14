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
} from '@/lib/om-rich-text';
import { applyMultiLineFontColor } from '@/lib/om-font-color-apply';

type Props = {
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  placeholder?: string;
  className?: string;
  compact?: boolean;
};

type Line = { indent: number; text: string };

type SavedSel = {
  startLine: HTMLElement;
  endLine: HTMLElement;
  start: number;
  end: number;
};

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

function refreshLine(el: HTMLElement) {
  const indent = parseInt(el.dataset.indent || '0', 10) || 0;
  const text = serializeLineEl(el);
  el.innerHTML = displayLineHtml(text);
  styleLine(el, indent);
}

function refreshLineKeepSel(el: HTMLElement, start: number, end: number) {
  refreshLine(el);
  placeSelection(el, start, end);
}

function currentOffsets(line: HTMLElement | null): { start: number; end: number } {
  const sel = window.getSelection();
  if (!line || !sel || !sel.rangeCount) return { start: 0, end: 0 };
  const { start, end } = offsetsInLine(line, sel.getRangeAt(0));
  return { start: Math.min(start, end), end: Math.max(start, end) };
}

function applyInlineTag(tagName: 'strong' | 'em') {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return;
  const range = sel.getRangeAt(0);
  const line = closestLine(range.commonAncestorContainer);
  if (!line) return;
  const kept = currentOffsets(line);
  if (range.collapsed) return;
  const ancestor =
    range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
      ? (range.commonAncestorContainer as HTMLElement)
      : range.commonAncestorContainer.parentElement;
  const existing = ancestor?.closest(tagName) as HTMLElement | null;
  if (existing && line.contains(existing)) {
    const text = document.createTextNode(existing.textContent || '');
    existing.replaceWith(text);
    refreshLineKeepSel(line, kept.start, kept.end);
    return;
  }
  const tag = document.createElement(tagName);
  tag.className = tagName === 'strong' ? 'om-b' : 'om-i';
  if (tagName === 'strong') tag.style.fontWeight = '700';
  else tag.style.fontStyle = 'italic';
  try {
    tag.appendChild(range.extractContents());
    range.insertNode(tag);
  } catch {
    return;
  }
  refreshLineKeepSel(line, kept.start, kept.end);
}

function colorSelection(hex: string, root: HTMLElement): HTMLElement[] {
  return applyMultiLineFontColor(hex, root);
}
