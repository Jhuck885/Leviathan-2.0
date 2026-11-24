'use client';

import { OM_BODY_CSS_VAR, OM_BODY_TYPO } from '@/lib/om-body-typo';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  INDENT_UNIT,
  INDENT_PX,
  safeLinkHref,
  linkDisplayText,
  normalizeHex,
  displayLineHtml,
  serializeLineEl,
  listMarkOf,
  withListMark,
  canonicalizeRichText,
  splitLineAlign,
  withLineAlign,
  stripRichMarkers,
  splitRichTextAt,
  insertRichText,
  visibleRichText,
  xrefToken,
  type RichScript,
  scriptForKey,
  richAllBold,
  setRichBold,
} from '@/lib/om-rich-text';
import {
  applyMultiLineBold,
  applyMultiLineFontSize,
  applyMultiLineFontColor,
  applyMultiLineItalic,
  applyMultiLineScript,
  applyMultiLineUnderline,
  type ColorSavedSel,
} from '@/lib/om-font-color-apply';
import { createLink, linkAtRange, unlinkKeepText, updateLink } from '@/lib/om-rich-link-edit';
import { displaySectionNum } from '@/lib/om-section-numbering';
import { XREF_MISSING_TEXT } from '@/lib/om-xref';
import { xrefJumpHint } from '@/lib/om-xref-jump';
import { useXrefContext, type XrefContextValue } from './om-xref-context';
import { FormatMenu, type FormatAction, type FormatActive, type FormatAlign } from './FormatMenu';

const CARET_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown']);

type Props = {
  /** The editor's accessible name (a section's number and title). */
  ariaLabel?: string;
  value: string;
  /** `boldDefault` comes with a change that turned a `boldDefault` editor's default bold on or off. */
  onChange: (value: string, meta?: { boldDefault: boolean }) => void;
  rows?: number;
  placeholder?: string;
  className?: string;
  compact?: boolean;
  
  alignButtons?: boolean;
  /** The text's own size in px: Larger and Smaller step up and down from it. */
  baseSize?: number;
  /** When true (default), font-size tracks --om-body-px. Set false for titles/chrome. */
  trackBodySize?: boolean;
  /**
   * Bold by default (a page's title): a pressed Bold button, and Bold on a selection sets it regular.
   * False once part of it is regular: then only the bold marks are bold.
   */
  boldDefault?: boolean;
  /**
   * The toolbar goes into this element (a slot several fields share) and only while `shown`;
   * the field itself then has no toolbar above it.
   */
  toolbarSlot?: { el: HTMLElement | null; shown: boolean };
  /** False: no Cross-ref button (a page's title). */
  xrefButton?: boolean;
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

// The line holding a point, else the last line before it, else the first line after it.
function nearestLine(root: HTMLElement, node: Node, offset: number): { line: HTMLElement; after: boolean } | null {
  const own = closestLine(node);
  if (own && root.contains(own)) return { line: own, after: false };
  const lines = lineEls(root);
  if (!lines.length) return null;
  let point: Range;
  try {
    point = document.createRange();
    point.setStart(node, offset);
    point.collapse(true);
  } catch {
    return { line: lines[lines.length - 1], after: false };
  }
  const before = lines.filter((line) => point.comparePoint(line, 0) <= 0);
  return before.length ? { line: before[before.length - 1], after: false } : { line: lines[0], after: true };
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

// Text of a line outside its links; link text may hold literal braces such as "{b}".
function textOutsideLinks(el: HTMLElement): string {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let out = '';
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.parentElement?.closest('a')) out += node.textContent || '';
  }
  return out;
}

const LEAKED_MARKER = /\{(?:\/)?(?:b|i|u|sub|sup|size|color|align)\b/i;
// Marker text being typed is only turned into marks once a closing marker is complete, so a
// half-typed "{sub" or a word such as "{supply}" stays as typed.
const TYPED_CLOSE_MARKER = /\{\/(?:b|i|u|sub|sup|size|color)\}/i;
const TRAILING_CLOSE_MARKER = /\{\/(?:b|i|u|sub|sup|size|color)\}$/i;

type LineCaret = { head: number; total: number; closes: number };

// Where a collapsed caret sits in a line, and how many closing markers end the text before it.
function lineCaretOf(el: HTMLElement, range: Range): LineCaret | null {
  const head = offsetFromLineStart(el, range.startContainer, range.startOffset);
  if (head < 0) return null;
  let closes = 0;
  try {
    const pre = document.createRange();
    pre.selectNodeContents(el);
    pre.setEnd(range.startContainer, range.startOffset);
    const holder = document.createElement('div');
    holder.appendChild(pre.cloneContents());
    let before = serializeLineEl(holder);
    while (TRAILING_CLOSE_MARKER.test(before)) {
      before = before.replace(TRAILING_CLOSE_MARKER, '');
      closes += 1;
    }
  } catch {
    closes = 0;
  }
  return { head, total: (el.textContent || '').length, closes };
}

// Puts the caret back after a line is redrawn: at the same place when the visible text is
// unchanged, else the same number of characters from the end (markers before the caret
// became marks). Returns the mark a just-closed marker ended at the caret, which the next
// typed character goes after.
function restoreLineCaret(el: HTMLElement, caret: LineCaret): HTMLElement | null {
  const total = (el.textContent || '').length;
  const at = total === caret.total ? caret.head : Math.max(0, total - (caret.total - caret.head));
  placeCaret(el, at);
  if (!caret.closes) return null;
  const sel = window.getSelection();
  const node = sel && sel.rangeCount ? sel.getRangeAt(0).startContainer : null;
  let exit: HTMLElement | null = null;
  let left = caret.closes;
  for (let n = node?.parentElement || null; n && n !== el && el.contains(n) && left > 0; n = n.parentElement) {
    if (offsetFromLineStart(el, n, n.childNodes.length) !== at) break;
    exit = n;
    left -= 1;
  }
  return exit;
}

function repairLeakedMarkers(root: HTMLElement, typed = false): HTMLElement | null {
  const sel = window.getSelection();
  const range = sel && sel.rangeCount ? sel.getRangeAt(0) : null;
  let exit: HTMLElement | null = null;
  lineEls(root).forEach((el) => {
    if (!(typed ? TYPED_CLOSE_MARKER : LEAKED_MARKER).test(textOutsideLinks(el))) return;
    const caret = range && range.collapsed && el.contains(range.startContainer) ? lineCaretOf(el, range) : null;
    const indent = parseInt(el.dataset.indent || '0', 10) || 0;
    const align = (el.dataset.align || 'left') as 'left' | 'center' | 'right' | 'justify';
    const text = serializeLineEl(el);
    el.innerHTML = displayLineHtml(text);
    styleLine(el, indent, align);
    if (caret) exit = restoreLineCaret(el, caret);
  });
  return exit;
}

/** The cross-reference chip that is selected, holds the caret, or sits right next to a collapsed caret. */
function xrefChipAtCaret(root: HTMLElement): HTMLElement | null {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount) return null;
  const r = sel.getRangeAt(0);
  if (!root.contains(r.startContainer)) return null;
  const chipOf = (n: Node | null | undefined) =>
    ((n instanceof Element ? n : n?.parentElement)?.closest('[data-xref]') as HTMLElement | null) || null;
  const inside = chipOf(r.startContainer);
  if (inside) return inside;
  if (!r.collapsed) return [...root.querySelectorAll<HTMLElement>('[data-xref]')].find((c) => r.intersectsNode(c)) || null;
  const n = r.startContainer;
  const o = r.startOffset;
  const prev = n.nodeType === 3 ? (o === 0 ? n.previousSibling : null) : n.childNodes[o - 1];
  const next = n.nodeType === 3 ? (o === (n as Text).length ? n.nextSibling : null) : n.childNodes[o];
  const at = (x: Node | null | undefined) => (x instanceof HTMLElement && x.dataset.xref !== undefined ? x : null);
  return at(prev) || at(next);
}

function labelXrefChips(root: HTMLElement, xref: XrefContextValue) {
  const hint = xref.jump ? ` ${xrefJumpHint()} to go to the section.` : '';
  root.querySelectorAll<HTMLElement>('[data-xref]').forEach((chip) => {
    const r = xref.resolve(chip.dataset.xref || '');
    const page = r.state === 'missing' ? xref.fullPage?.(chip.dataset.xref || '') : null;
    const title =
      r.state === 'ok'
        ? `Cross-reference to ${`${r.label} ${r.title}`.trim()}. If that section is hidden, deleted or not printed, this reference prints as ${XREF_MISSING_TEXT}.${hint}`
        : r.state === 'hidden'
          ? `${r.label} is hidden. This reference prints as ${XREF_MISSING_TEXT}.`
          : page
            ? `The referenced section is now a full page${page.title ? ` ("${page.title}")` : ''}, which has no section number. This reference prints as ${XREF_MISSING_TEXT}.${hint.replace('the section', 'the page')}`
            : `The referenced section was deleted. This reference prints as ${XREF_MISSING_TEXT}.`;
    if (chip.dataset.label !== r.label) chip.dataset.label = r.label;
    if (chip.dataset.xrefState !== r.state) chip.dataset.xrefState = r.state;
    if (chip.title !== title) chip.title = title;
  });
}

/** Subscript or superscript at the caret or across the whole selection in this editor, else null. */
function scriptAtSelection(root: HTMLElement): RichScript | null {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount) return null;
  const range = sel.getRangeAt(0);
  if (!root.contains(range.startContainer)) return null;
  const scriptOf = (n: Node | null): RichScript | null => {
    const el = n instanceof Element ? n : n?.parentElement;
    const hit = el?.closest('sub, sup');
    return hit && root.contains(hit) ? (hit.tagName.toLowerCase() as RichScript) : null;
  };
  if (range.collapsed) return scriptOf(range.startContainer);
  if (range.commonAncestorContainer.nodeType === Node.TEXT_NODE) return scriptOf(range.commonAncestorContainer);
  const walker = document.createTreeWalker(range.commonAncestorContainer, NodeFilter.SHOW_TEXT);
  let found: RichScript | null = null;
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    const len = (t.textContent || '').length;
    const from = t === range.startContainer ? range.startOffset : 0;
    const to = t === range.endContainer ? range.endOffset : len;
    if (!range.intersectsNode(t) || to <= from) continue;
    const s = scriptOf(t);
    if (!s || (found && s !== found)) return null;
    found = s;
  }
  return found;
}


/** True when the caret is in, or every non-empty selected character has, the mark matching `sel`. */
function selectionHasMark(root: HTMLElement, sel: string): boolean {
  const selection = window.getSelection();
  if (!selection || !selection.rangeCount) return false;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.startContainer)) return false;
  const markAt = (node: Node) =>
    !!(node.nodeType === 1 ? (node as Element) : node.parentElement)?.closest(sel);
  if (range.collapsed) return markAt(range.startContainer);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let any = false;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!(n.nodeValue || '').trim() || !range.intersectsNode(n)) continue;
    any = true;
    if (!markAt(n)) return false;
  }
  return any;
}

function readFormatActive(root: HTMLElement | null, script: RichScript | null, boldPressed: boolean, boldDefault?: boolean): FormatActive {
  const align: FormatAlign = (() => {
    if (!root) return 'left';
    const sel = window.getSelection();
    const node = sel && sel.rangeCount ? sel.getRangeAt(0).startContainer : null;
    const line = node ? closestLine(node) : lineEls(root)[0];
    const a = (line?.dataset.align as FormatAlign | undefined) || 'left';
    return a === 'center' || a === 'right' || a === 'justify' ? a : 'left';
  })();
  const listMark = (() => {
    if (!root) return null;
    const sel = window.getSelection();
    const node = sel && sel.rangeCount ? sel.getRangeAt(0).startContainer : null;
    const line = node ? closestLine(node) : null;
    if (!line) return null;
    return listMarkOf(serializeLineEl(line));
  })();
  return {
    bold: boldDefault !== undefined ? boldPressed : !!(root && selectionHasMark(root, 'strong.om-b, .om-b')),
    italic: !!(root && selectionHasMark(root, 'em.om-i, .om-i')),
    underline: !!(root && selectionHasMark(root, 'u.om-u, .om-u')),
    sub: script === 'sub',
    sup: script === 'sup',
    listMark,
    align,
  };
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
  baseSize,
  trackBodySize = true,
  boldDefault,
  toolbarSlot,
  xrefButton = true,
  ariaLabel,
}: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const focusedRef = useRef(false);
  const lastRef = useRef(value);
  const savedSelRef = useRef<ColorSavedSel | null>(null);
  const linkRef = useRef<HTMLAnchorElement | null>(null);
  // The mark a just-typed closing marker ended at the caret; the next typed character goes after it.
  const exitMarkRef = useRef<HTMLElement | null>(null);
  const [hex, setHex] = useState('#1C1C1C');
  const xref = useXrefContext();
  const [xrefOpen, setXrefOpen] = useState(false);
  const [xrefQuery, setXrefQuery] = useState('');
  // Lights Subscript / Superscript in Format › Text style while the caret or selection is in that kind of text.
  const [script, setScript] = useState<RichScript | null>(null);
  const [canSymbol, setCanSymbol] = useState(false);
  const [, setSelTick] = useState(0);
  const readScript = () => {
    const root = rootRef.current;
    setScript(root ? scriptAtSelection(root) : null);
    setSelTick((n) => n + 1);
  };
  const [boldPressed, setBoldPressed] = useState(true);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || !xref) return;
    labelXrefChips(root, xref);
    const obs = new MutationObserver(() => labelXrefChips(root, xref));
    obs.observe(root, { childList: true, subtree: true });
    return () => obs.disconnect();
  }, [xref]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    // Browsers keep typing inside a mark that ends at the caret, so text typed right after
    // "{/sub}" would land in the subscript. Put that one character after the mark instead.
    // The caret, collapsed inside the mark at its very end (where the browser would type into it).
    const caretAtMarkEnd = (mark: HTMLElement) => {
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount || !root.contains(mark)) return null;
      const r = sel.getRangeAt(0);
      const line = closestLine(mark);
      if (!line || !r.collapsed || !mark.contains(r.startContainer)) return null;
      if (offsetFromLineStart(line, r.startContainer, r.startOffset) !== offsetFromLineStart(line, mark, mark.childNodes.length)) return null;
      return sel;
    };
    const onBeforeInput = (e: InputEvent) => {
      const mark = exitMarkRef.current;
      exitMarkRef.current = null;
      if (!mark || e.inputType !== 'insertText' || !e.data) return;
      const sel = caretAtMarkEnd(mark);
      if (!sel) return;
      e.preventDefault();
      const next = mark.nextSibling;
      let t: Text;
      if (next && next.nodeType === Node.TEXT_NODE) {
        t = next as Text;
        t.insertData(0, e.data);
      } else {
        t = document.createTextNode(e.data);
        mark.after(t);
      }
      const c = document.createRange();
      c.setStart(t, e.data.length);
      c.collapse(true);
      sel.removeAllRanges();
      sel.addRange(c);
      root.dispatchEvent(new Event('input', { bubbles: true }));
    };
    // An IME composition started there goes after the mark too. The caret moves into a text node after the
    // mark first; a browser that still composes inside the mark (Chrome) has the composed text moved after it
    // when the composition ends.
    const composeRef: { current: HTMLElement | null } = { current: null };
    const placeAfter = (mark: HTMLElement, sel: Selection, text: string) => {
      const next = mark.nextSibling;
      let t: Text;
      if (next && next.nodeType === Node.TEXT_NODE) {
        t = next as Text;
        t.insertData(0, text);
      } else {
        t = document.createTextNode(text);
        mark.after(t);
      }
      const c = document.createRange();
      c.setStart(t, text.length);
      c.collapse(true);
      sel.removeAllRanges();
      sel.addRange(c);
    };
    const onCompositionStart = () => {
      const mark = exitMarkRef.current;
      exitMarkRef.current = null;
      composeRef.current = null;
      const sel = mark ? caretAtMarkEnd(mark) : null;
      if (!mark || !sel) return;
      composeRef.current = mark;
      placeAfter(mark, sel, '');
    };
    const onCompositionEnd = (e: CompositionEvent) => {
      const was = composeRef.current;
      composeRef.current = null;
      const data = e.data || '';
      if (!was || !data) return;
      // A redraw while composing replaces the mark: use the same kind of mark around the caret.
      const at = window.getSelection()?.anchorNode || null;
      const mark = root.contains(was) ? was : ((at && (at.nodeType === 1 ? (at as Element) : at.parentElement)?.closest(was.tagName.toLowerCase())) as HTMLElement | null);
      if (!mark || !root.contains(mark)) return;
      const sel = caretAtMarkEnd(mark);
      if (!sel || !(mark.textContent || '').endsWith(data)) return;
      // Take the composed text off the end of the mark, then put it right after the mark.
      let left = data.length;
      const texts: Text[] = [];
      const w = document.createTreeWalker(mark, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) texts.push(n as Text);
      for (let i = texts.length - 1; i >= 0 && left > 0; i -= 1) {
        const cut = Math.min(left, texts[i].data.length);
        texts[i].deleteData(texts[i].data.length - cut, cut);
        left -= cut;
      }
      placeAfter(mark, sel, data);
      root.dispatchEvent(new Event('input', { bubbles: true }));
    };
    // Once the caret has moved away from the mark end (arrow keys, Home/End, a click), the next character
    // continues the mark as the browser does; only the character typed right after the closing marker goes after it.
    const onSelectionChange = () => {
      const mark = exitMarkRef.current;
      if (mark && !caretAtMarkEnd(mark)) exitMarkRef.current = null;
    };
    root.addEventListener('beforeinput', onBeforeInput);
    root.addEventListener('compositionstart', onCompositionStart);
    root.addEventListener('compositionend', onCompositionEnd);
    document.addEventListener('selectionchange', onSelectionChange);
    return () => {
      root.removeEventListener('beforeinput', onBeforeInput);
      root.removeEventListener('compositionstart', onCompositionStart);
      root.removeEventListener('compositionend', onCompositionEnd);
      document.removeEventListener('selectionchange', onSelectionChange);
    };
  }, []);

  const rememberRange = () => {
    const root = rootRef.current;
    if (!root) return;
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return;
    const range = sel.getRangeAt(0);
    if (root.contains(range.startContainer)) linkRef.current = linkAtRange(root, range);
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

  const emit = useCallback((nextBoldDefault?: boolean) => {
    const root = rootRef.current;
    if (!root) return;
    const next = joinLines(readLines(root));
    lastRef.current = next;
    if (nextBoldDefault === undefined) onChange(next);
    else onChange(next, { boldDefault: nextBoldDefault });
  }, [onChange]);

  // Bold shows pressed on a default-bold field, else when the caret or every selected character is bold.
  const syncBold = (isDefault = boldDefault) => {
    const root = rootRef.current;
    if (isDefault === undefined || !root) return;
    if (isDefault) return setBoldPressed(true);
    const sel = window.getSelection();
    const range = sel && sel.rangeCount ? sel.getRangeAt(0) : null;
    if (!range || !root.contains(range.startContainer)) return;
    const boldAt = (node: Node) => !!(node.nodeType === 1 ? (node as Element) : node.parentElement)?.closest('strong.om-b');
    if (range.collapsed) return setBoldPressed(boldAt(range.startContainer));
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let all = true;
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if ((n.nodeValue || '').trim() && range.intersectsNode(n) && !boldAt(n)) all = false;
    }
    setBoldPressed(all);
  };

  // Bold on a default-bold field: the whole field becomes bold marks, then the selection toggles as usual.
  // Everything bold again goes back to the default (no marks); nothing selected changes nothing.
  const toggleDefaultBold = (root: HTMLElement) => {
    const before = joinLines(readLines(root));
    const repaint = (on: boolean) =>
      lineEls(root).forEach((el) => {
        el.innerHTML = displayLineHtml(setRichBold(serializeLineEl(el), on));
        styleLine(el, parseInt(el.dataset.indent || '0', 10) || 0);
      });
    if (boldDefault) repaint(true);
    restoreSaved();
    applyMultiLineBold(root, savedSelRef.current);
    const allBold = richAllBold(lineEls(root).map(serializeLineEl));
    if (allBold && boldDefault) {
      paint(root, before);
      restoreSaved();
      return;
    }
    if (allBold) repaint(false);
    emit(allBold);
    restoreSaved();
    syncBold(allBold);
  };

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
    emit();
  };

  const applySize = (dir: 1 | -1) => {
    const root = prepareLines();
    if (!root) return;
    restoreSaved();
    applyMultiLineFontSize(root, dir, savedSelRef.current, baseSize);
    emit();
  };

  const applyScript = (kind: RichScript) => {
    const root = prepareLines();
    if (!root) return;
    restoreSaved();
    applyMultiLineScript(root, kind, savedSelRef.current);
    restoreSaved();
    readScript();
    emit();
  };

  const applyWrap = (kind: 'bold' | 'italic' | 'underline') => {
    const root = prepareLines();
    if (!root) return;
    restoreSaved();
    if (kind === 'bold' && boldDefault !== undefined) return toggleDefaultBold(root);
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

  const LINK_ONLY = 'Only http://, https://, mailto: or tel: links are allowed.';

  const currentLink = (): HTMLAnchorElement | null => {
    const root = rootRef.current;
    const a = linkRef.current;
    return root && a && root.contains(a) ? a : null;
  };

  const finishLinkEdit = (line: HTMLElement | null) => {
    if (line) refreshLine(line);
    linkRef.current = null;
    emit();
  };

  const editLink = (a: HTMLAnchorElement) => {
    const url = window.prompt(
      'Link URL (https://\u2026, mailto:\u2026 or tel:\u2026). Leave empty to remove the link and keep the text.',
      a.getAttribute('href') || ''
    );
    if (url === null) return;
    const line = closestLine(a);
    if (!url.trim()) {
      unlinkKeepText(a);
      finishLinkEdit(line);
      return;
    }
    if (!safeLinkHref(url)) {
      alert(LINK_ONLY);
      return;
    }
    const text = window.prompt('Link text (what the reader sees)', linkDisplayText(a.textContent || ''));
    if (text === null) return;
    updateLink(a, url, text);
    finishLinkEdit(line);
  };

  const removeLink = () => {
    const a = currentLink();
    if (!a) return;
    const line = closestLine(a);
    unlinkKeepText(a);
    finishLinkEdit(line);
  };

  const applyLink = () => {
    const existing = currentLink();
    if (existing) {
      editLink(existing);
      return;
    }
    const root = rootRef.current;
    const liveSel = window.getSelection();
    const liveRange = liveSel && liveSel.rangeCount ? liveSel.getRangeAt(0) : null;
    // A cursor placed in this editor wins over a selection remembered earlier. Off a line,
    // the link goes on the nearest line.
    const cursor =
      liveRange && liveRange.collapsed && root && root.contains(liveRange.startContainer) ? liveRange.cloneRange() : null;
    const caret = cursor && closestLine(cursor.startContainer) ? cursor : null;
    if (!cursor) restoreSaved();
    const sel = window.getSelection();
    const selected = !cursor && sel && sel.rangeCount ? sel.toString().trim() : '';
    const looksLikeUrl = !!safeLinkHref(selected);
    const url = window.prompt(
      'Enter URL (https://\u2026, mailto:\u2026 or tel:\u2026)',
      looksLikeUrl ? selected : 'https://'
    );
    if (!url || !url.trim()) return;
    if (!safeLinkHref(url)) {
      alert(LINK_ONLY);
      return;
    }
    const shownUrl = linkDisplayText(url.trim());
    const typed = cursor ? window.prompt('Link text (what the reader sees)', shownUrl) : null;
    if (cursor && typed === null) return;
    const label = cursor
      ? typed || shownUrl
      : selected && !looksLikeUrl
        ? selected
        : window.prompt('Link text (what the reader sees)', linkDisplayText(selected) || 'link') || 'link';
    const a = createLink(document, url, label);
    if (!a) return;
    const live = window.getSelection();
    if (caret) {
      caret.insertNode(a);
    } else if (!cursor && live && live.rangeCount && !live.getRangeAt(0).collapsed) {
      live.getRangeAt(0).deleteContents();
      live.getRangeAt(0).insertNode(a);
    } else {
      const point = cursor || (live && live.rangeCount ? live.getRangeAt(0) : null);
      const near =
        root && point && root.contains(point.startContainer)
          ? nearestLine(root, point.startContainer, point.startOffset)
          : null;
      const fallback = caretLine() || (root ? lineEls(root).slice(-1)[0] : null);
      if (near && near.after) near.line.insertBefore(a, near.line.firstChild);
      else (near ? near.line : fallback)?.appendChild(a);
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
    const total = visibleRichText(full).length;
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
    // A caret key ends "type after the closing marker" even when it lands back at the mark end
    // (Left then Right): selectionchange fires late and only sees where the caret ended up.
    if (CARET_KEYS.has(e.key)) exitMarkRef.current = null;
    if (e.key === 'Tab') {
      e.preventDefault();
      applyIndent(e.shiftKey);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      // Alt+Enter (Option+Enter on a Mac) on a reference goes to its section; otherwise Enter splits the line.
      const chip = e.altKey && xref?.jump && rootRef.current ? xrefChipAtCaret(rootRef.current) : null;
      if (chip) {
        xref?.jump?.(chip.dataset.xref || '');
        return;
      }
      splitAtSelection();
      return;
    }
    if (e.key === 'Backspace') {
      if (mergeWithPrevious()) e.preventDefault();
      return;
    }
    if (!(e.ctrlKey || e.metaKey)) return;
    const scriptKey = scriptForKey(e);
    if (scriptKey) {
      e.preventDefault();
      rememberRange();
      applyScript(scriptKey);
      return;
    }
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
      rememberRange();
      applyLink();
    }
  };

  const [, setLineAlign] = useState<'left' | 'center' | 'right' | 'justify'>('left');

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

  const insertSymbol = (symbol: string): { line: HTMLElement; start: number } | null => {
    const root = prepareLines();
    if (!root) return null;
    restoreSaved();
    const lines = lineEls(root);
    const line = caretLine() || lines[lines.length - 1];
    if (!line) return null;
    const sel = window.getSelection();
    let start = (line.textContent || '').length;
    let end = start;
    if (sel && sel.rangeCount && line.contains(sel.getRangeAt(0).startContainer)) {
      const hit = lineIntersection(line, sel.getRangeAt(0));
      start = hit.start;
      end = hit.end;
    } else if (savedSelRef.current) {
      const idx = lines.indexOf(line);
      if (idx === savedSelRef.current.startIndex) {
        start = savedSelRef.current.start;
        end = savedSelRef.current.endIndex === idx ? savedSelRef.current.end : start;
      }
    }
    const raw = serializeLineEl(line);
    const next = insertRichText(raw, start, end, symbol);
    const indent = parseInt(line.dataset.indent || '0', 10) || 0;
    line.innerHTML = displayLineHtml(next);
    styleLine(line, indent);
    placeCaret(line, start + Array.from(symbol).length);
    emit();
    return { line, start };
  };

  const insertXref = (id: string) => {
    const token = xrefToken(id);
    if (!token) return;
    const at = insertSymbol(token);
    if (!at) return;
    const chip = [...at.line.querySelectorAll<HTMLElement>('[data-xref]')].find(
      (el) => offsetFromLineStart(at.line, el, 0) === at.start
    );
    rootRef.current?.focus({ preventScroll: true });
    const sel = window.getSelection();
    if (!chip || !sel) return;
    const r = document.createRange();
    r.setStartAfter(chip);
    r.collapse(true);
    sel.removeAllRanges();
    sel.addRange(r);
  };

  const rememberCaret = () => {
    const root = rootRef.current;
    const sel = window.getSelection();
    if (!root || !sel || !sel.rangeCount) return;
    const range = sel.getRangeAt(0);
    const all = lineEls(root);
    const line = closestLine(range.startContainer);
    if (!line || all.indexOf(line) < 0) {
      rememberRange();
      return;
    }
    const idx = all.indexOf(line);
    const hit = lineIntersection(line, range);
    savedSelRef.current = {
      startIndex: idx,
      endIndex: range.collapsed ? idx : Math.max(idx, all.indexOf(closestLine(range.endContainer) || line)),
      start: hit.start,
      end: range.collapsed ? hit.start : hit.end,
    };
  };

  const xrefMatches = xref
    ? xref.targets.filter((t) =>
        `${displaySectionNum(t.num)} ${t.title}`.toLowerCase().includes(xrefQuery.trim().toLowerCase())
      )
    : [];

  const btn =
    'inline-flex items-center justify-center rounded border border-gray-300 bg-white text-gray-700 hover:border-mci-red hover:text-mci-red font-semibold';
  // The Underline button beside a title's Bold button: pressed while the selection is underlined.
  const underlinePressed = boldDefault !== undefined && !!(rootRef.current && selectionHasMark(rootRef.current, 'u.om-u, .om-u'));

  const toolbar = (
      <div
        className={compact ? 'flex items-center gap-1 mb-0.5 flex-wrap' : 'flex items-center gap-1.5 mb-1 flex-wrap'}
        onMouseDownCapture={() => {
          rememberRange();
        }}
      >
        <FormatMenu
          compact={compact}
          active={readFormatActive(rootRef.current, script, boldPressed, boldDefault)}
          disabledReason={canSymbol ? null : 'Click in the text first'}
          onRemember={() => {
            const sel = window.getSelection();
            const range = sel && sel.rangeCount ? sel.getRangeAt(0) : null;
            const root = rootRef.current;
            if (range && !range.collapsed && String(range).length) rememberRange();
            else rememberCaret();
            if ((range && root && root.contains(range.startContainer)) || savedSelRef.current) {
              setCanSymbol(true);
            }
          }}
          onDismiss={() => {
            rootRef.current?.focus({ preventScroll: true });
            restoreSaved();
          }}
          onAction={(action: FormatAction) => {
            rootRef.current?.focus({ preventScroll: true });
            if (typeof action === 'object' && 'symbol' in action) {
              insertSymbol(action.symbol);
              return;
            }
            if (typeof action === 'object' && 'bullet' in action) {
              applyBullet(action.bullet);
              return;
            }
            if (action === 'smaller') applySize(-1);
            else if (action === 'larger') applySize(1);
            else if (action === 'bold') applyWrap('bold');
            else if (action === 'italic') applyWrap('italic');
            else if (action === 'underline') applyWrap('underline');
            else if (action === 'sub' || action === 'sup') applyScript(action);
            else if (action === 'link') applyLink();
            else if (action === 'unlink') removeLink();
            else if (action === 'indent') applyIndent(false);
            else if (action === 'outdent') applyIndent(true);
            else if (action === 'left' || action === 'center' || action === 'right' || action === 'justify') {
              applyLineAlign(action);
            }
          }}
        />
        {boldDefault !== undefined ? (
          <button
            type="button"
            aria-label="Bold"
            aria-pressed={boldPressed}
            title="Bold (Ctrl+B): the title is bold by default; select words and press to set them regular"
            className={`inline-flex items-center justify-center rounded border font-bold h-7 w-7 text-[12px] ${
              boldPressed ? 'border-[#1565A3] bg-[#EEF4FA] text-[#1565A3]' : 'border-gray-300 bg-white text-gray-700 hover:border-mci-red hover:text-mci-red'
            }`}
            onMouseDown={(e) => {
              e.preventDefault();
              rememberRange();
            }}
            onClick={() => applyWrap('bold')}
          >
            B
          </button>
        ) : null}
        {boldDefault !== undefined ? (
          <button
            type="button"
            aria-label="Underline"
            aria-pressed={underlinePressed}
            title="Underline (Ctrl+U): select words and press to underline them"
            className={`inline-flex items-center justify-center rounded border underline underline-offset-2 h-7 w-7 text-[12px] ${
              underlinePressed ? 'border-[#1565A3] bg-[#EEF4FA] text-[#1565A3]' : 'border-gray-300 bg-white text-gray-700 hover:border-mci-red hover:text-mci-red'
            }`}
            onMouseDown={(e) => {
              e.preventDefault();
              rememberRange();
            }}
            onClick={() => applyWrap('underline')}
          >
            U
          </button>
        ) : null}
        {xref && xrefButton ? (
          <span className="relative inline-flex">
            <button
              type="button"
              className={`${btn} ${compact ? 'h-6 px-1.5 text-[10px]' : 'h-7 px-2 text-[11px]'}`}
              title="Insert a cross-reference to another section. It shows that section's current number."
              aria-haspopup="listbox"
              aria-expanded={xrefOpen}
              onMouseDown={(e) => {
                e.preventDefault();
                rememberCaret();
              }}
              onClick={() => {
                setXrefQuery('');
                setXrefOpen((v) => !v);
              }}
            >
              Cross-ref…
            </button>
            {xrefOpen ? (
              <div
                data-testid="xref-picker"
                className="absolute left-0 top-full z-30 mt-1 w-80 rounded border border-gray-300 bg-white p-2 shadow-lg"
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setXrefOpen(false);
                }}
              >
                <input
                  autoFocus
                  type="text"
                  value={xrefQuery}
                  onChange={(e) => setXrefQuery(e.currentTarget.value)}
                  placeholder="Find a section by number or title"
                  aria-label="Find a section"
                  className="mb-1 w-full rounded border border-gray-300 px-2 py-1 text-[12px]"
                />
                <div role="listbox" aria-label="Sections" className="max-h-56 overflow-y-auto">
                  {xrefMatches.length ? (
                    xrefMatches.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        role="option"
                        aria-selected={false}
                        data-xref-target={t.id}
                        className="block w-full truncate rounded px-2 py-0.5 text-left text-[12px] hover:bg-gray-100"
                        style={{ paddingLeft: 8 + Math.max(0, t.level - 1) * 12 }}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          setXrefOpen(false);
                          insertXref(t.id);
                        }}
                      >
                        <span className="font-semibold">{displaySectionNum(t.num)}</span> {t.title}
                      </button>
                    ))
                  ) : (
                    <p className="px-2 py-1 text-[11px] text-gray-500">No matching section.</p>
                  )}
                </div>
                <div className="mt-1 flex justify-end">
                  <button type="button" className="text-[11px] text-gray-600 underline" onClick={() => setXrefOpen(false)}>
                    Cancel
                  </button>
                </div>
              </div>
            ) : null}
          </span>
        ) : null}
        <label
          className={`${btn} ${compact ? 'h-6 px-1' : 'h-7 px-1.5'} cursor-pointer`}
          title="Font color — select the words, pick a color. Enter applies it to every font size in the selection."
        >
          <input
            type="color"
            defaultValue={normalizeHex(hex) || '#1C1C1C'}
            aria-label="Font color"
            onInput={(e) => applyColor(e.currentTarget.value)}
            onChange={(e) => applyColor(e.currentTarget.value)}
            className={compact ? 'w-5 h-4 p-0 border-0 bg-transparent cursor-pointer' : 'w-6 h-5 p-0 border-0 bg-transparent cursor-pointer'}
          />
        </label>
        <button
          type="button"
          className={`${btn} ${compact ? 'h-6 px-1.5 text-[10px]' : 'h-7 px-2 text-[11px]'}`}
          title="Apply the chosen color to the selected text, including mixed font sizes"
          onMouseDown={(e) => {
            e.preventDefault();
            const picker = (e.currentTarget.previousElementSibling?.querySelector('input[type="color"]') as HTMLInputElement | null);
            applyColor(picker?.value || hex);
          }}
        >
          Enter
        </button>
      </div>
  );

  return (
    <div className="w-full">
      {toolbarSlot ? (toolbarSlot.el && toolbarSlot.shown ? createPortal(toolbar, toolbarSlot.el) : null) : toolbar}
      <div
        ref={rootRef}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={ariaLabel}
        spellCheck
        lang="en"
        data-placeholder={placeholder || ''}
        onFocus={() => {
          focusedRef.current = true;
          setCanSymbol(true);
          syncBold();
        }}
        onBlur={(e) => {
          const to = e.relatedTarget as Node | null;
          if (to instanceof Element && to.closest('[data-testid="format-menu"], [data-testid="format-menu-trigger"], [data-testid="format-lists-flyout"], [data-testid="format-align-flyout"], [data-testid="format-symbols-flyout"]')) {
            return;
          }
          focusedRef.current = false;
          exitMarkRef.current = null;
          setScript(null);
          emit();
        }}
        onInput={() => {
          const root = rootRef.current;
          exitMarkRef.current = root ? repairLeakedMarkers(root, true) : null;
          emit();
        }}
        onKeyDown={onKeyDown}
        onMouseDown={() => {
          exitMarkRef.current = null;
        }}
        onMouseUp={() => {
          rememberRange();
          readScript();
          syncBold();
        }}
        onKeyUp={() => {
          rememberRange();
          readScript();
          syncBold();
        }}
        onClick={(e) => {
          rememberRange();
          const chip = (e.target as HTMLElement | null)?.closest?.('[data-xref]') as HTMLElement | null;
          if (chip && (e.ctrlKey || e.metaKey) && xref?.jump) {
            e.preventDefault();
            e.stopPropagation();
            xref.jump(chip.dataset.xref || '');
            return;
          }
          const a = (e.target as HTMLElement | null)?.closest?.('a') as HTMLAnchorElement | null;
          if (!a) return;
          e.preventDefault();
          if (!(e.ctrlKey || e.metaKey)) return;
          e.stopPropagation();
          const href = safeLinkHref(a.getAttribute('href') || '');
          if (href) window.open(href, '_blank', 'noopener,noreferrer');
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
          // The offsets are on-screen offsets; split the saved text (with its markers) at them.
          const startAlign = splitLineAlign(lines[startLine]?.text || '');
          const head = splitRichTextAt(startAlign.text, startOff).before;
          const before = withLineAlign(head, startAlign.align);
          const after = splitRichTextAt(splitLineAlign(lines[endLine]?.text || '').text, endOff).after;
          const baseIndent = lines[startLine]?.indent || 0;
          const merged: Line[] = lines.slice(0, startLine);
          if (pasted.length === 1) {
            merged.push({
              indent: head ? baseIndent : baseIndent + pasted[0].indent,
              text: before + pasted[0].text + after,
            });
          } else {
            merged.push({
              indent: head ? baseIndent : baseIndent + pasted[0].indent,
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
          const el = lineEls(root)[caretLineIndex];
          if (el) placeCaret(el, Math.max(0, (el.textContent || '').length - visibleRichText(after).length));
        }}
        style={{
          minHeight: Math.max(70, rows * 22),
          ...(trackBodySize
            ? { fontSize: `var(${OM_BODY_CSS_VAR}, ${OM_BODY_TYPO.bodyPx}px)` }
            : {}),
        }}
        className={
          className ||
          (trackBodySize
            ? 'w-full py-2 pr-2.5 border border-mci-border rounded focus:outline-none focus:border-mci-red bg-white'
            : 'w-full text-[13px] py-2 pr-2.5 border border-mci-border rounded focus:outline-none focus:border-mci-red bg-white')
        }
      />
    </div>
  );
}

