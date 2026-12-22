import { PDFDocument, PDFString, StandardFonts, rgb, type PDFFont, type PDFPage, type PDFImage } from 'pdf-lib';
import { safeLinkHref } from './om-rich-text';
import { backupBodyPt, bodyPxFromHtml } from './om-body-typo';
import { normalizePrintLigatures } from './om-print-ligatures';
import { PAGE_BREAK_CLASS } from './om-page-break';

const PAGE_W = 612;
const PAGE_H = 792;
const MARGIN = 54;
/** Default body pt at OM_BODY_TYPO.bodyPx; callers may override via writeOmPdfBytes opts. */
const FONT_SIZE = backupBodyPt();
const TITLE_SIZE = 14;
// The title of a page of its own: bold and centred at the print title's 14px.
const SOLO_TITLE_SIZE = 10.5;

/**
 * Symbol-menu characters Helvetica (WinAnsi) cannot encode. They are drawn with an embedded,
 * subset copy of DejaVu Sans (public/fonts/dejavu, license alongside); all other text keeps Helvetica.
 */
export const SYMBOL_FONT_CHARS: readonly string[] = ['\u2190', '\u2193', '\u2191', '\u2192', '\u2197', '\u2198', '\u2713', '\u0394'];
export const SYMBOL_FONT_URL = '/fonts/dejavu/DejaVuSans.ttf';

const SYMBOL_FONT_SET = new Set(SYMBOL_FONT_CHARS);
const SYMBOL_FONT_RE = /[\u2190\u2191\u2192\u2193\u2197\u2198\u2713\u0394]/;
const SYMBOL_FONT_RE_G = /[\u2190\u2191\u2192\u2193\u2197\u2198\u2713\u0394]/g;
// Helvetica's WinAnsi (cp1252) characters print as themselves: U+00A1-U+00FF (accents, ×, ¼, ², degree,
// micro, copyright) and the 0x80-0x9F extras (€ ‚ ƒ „ … † ‡ ˆ ‰ Š ‹ Œ Ž ‘ ’ “ ” • – — ˜ ™ š › œ ž Ÿ).
// No u flag, as before: each UTF-16 unit of an astral character still becomes one space.
const UNPRINTABLE_RE =
  /[^\t\n\r\x20-\x7e\u00a1-\u00ff\u20ac\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\u017d\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\u017e\u0178\u2190\u2191\u2192\u2193\u2197\u2198\u2713\u0394]/g;

// Vulgar fractions outside cp1252 print as n/d (¼ ½ ¾ are cp1252 and stay). After a digit a space
// keeps the whole number apart: "1⅛" prints "1 1/8", not "11/8".
const FRACTIONS: Record<string, string> = {
  '\u2150': '1/7', '\u2151': '1/9', '\u2152': '1/10', '\u2153': '1/3', '\u2154': '2/3', '\u2155': '1/5',
  '\u2156': '2/5', '\u2157': '3/5', '\u2158': '4/5', '\u2159': '1/6', '\u215a': '5/6', '\u215b': '1/8',
  '\u215c': '3/8', '\u215d': '5/8', '\u215e': '7/8', '\u2189': '0/3',
};
const FRACTION_RE = /(\d?)([\u2150-\u215e\u2189])/g;

function winAnsi(s: string): string {
  return (
    normalizePrintLigatures(String(s || ''))
      // Composed form, so an accent typed as letter + combining mark prints as the WinAnsi letter.
      .normalize('NFC')
      // Pasted ligatures (U+FB00-U+FB06) are not in WinAnsi; spell them out instead of a space.
      .replace(FRACTION_RE, (_, d: string, f: string) => (d ? `${d} ` : '') + FRACTIONS[f])
      .replace(/\u215f/g, '1/')
      .replace(/\u2044/g, '/')
      .replace(/\u2212/g, '-')
      .replace(/[\u00a0\u202f]/g, ' ')
      // A soft hyphen is invisible on screen; WinAnsi 0xAD would print a visible hyphen.
      .replace(/\u00ad/g, '')
      .replace(UNPRINTABLE_RE, ' ')
  );
}

/** Text with no symbol-font characters, as printed when the symbol font cannot be loaded. */
function withoutSymbolFontChars(s: string): string {
  return s.replace(SYMBOL_FONT_RE_G, ' ');
}

type Run = { text: string; symbol: boolean };

function runsOf(text: string): Run[] {
  const runs: Run[] = [];
  for (const c of text) {
    const symbol = SYMBOL_FONT_SET.has(c);
    const last = runs[runs.length - 1];
    if (last && last.symbol === symbol) last.text += c;
    else runs.push({ text: c, symbol });
  }
  return runs;
}

type Fonts = { symbol: PDFFont | null };

/** Width of text, measuring symbol-font characters with that font when it is loaded. */
function measure(text: string, font: PDFFont, size: number, fonts: Fonts): number {
  if (!fonts.symbol || !SYMBOL_FONT_RE.test(text)) return font.widthOfTextAtSize(text, size);
  const sym = fonts.symbol;
  return runsOf(text).reduce((w, r) => w + (r.symbol ? sym : font).widthOfTextAtSize(r.text, size), 0);
}

/** Width of text as one text-showing operator advances it: the glyph widths, without kerning. */
function unkernedWidth(text: string, font: PDFFont, size: number): number {
  let w = 0;
  for (const c of text) w += font.widthOfTextAtSize(c, size);
  return w;
}

/**
 * `marks`: sub/superscript of each character of a word ('' for none); left out when the word has none.
 * `regular`: per character, set regular in a title that is otherwise bold (only where some are).
 * `under`: the word is underlined ({u} in the text); left out when it is not.
 */
type Word = { text: string; href: string | null; marks?: Mark[]; regular?: boolean[]; under?: true };

type Mark = '' | 'sub' | 'sup';

// Sub/superscript glyphs: 70% of the line's size, lowered or raised from its baseline. Helvetica has
// no sub/superscript figures in WinAnsi beyond ¹ ² ³, so every one is drawn this way.
const SCRIPT_SCALE = 0.7;
const SCRIPT_RISE: Record<Exclude<Mark, ''>, number> = { sub: -0.15, sup: 0.35 };

type TextKind = 'h1' | 'h2' | 'h3' | 'p' | 'toc' | 'line' | 'label' | 'title';

type Block =
  | { kind: TextKind; text: string; words: Word[]; anchors?: string[]; row?: true; head?: true; hdr?: true; keep?: true; major?: true; panel?: string; ink?: string; italic?: true }
  | { kind: 'img'; src: string; /** Bare in-cell alert icon: draw at ~one text line, not figure size. */ lineIcon?: true; /** Legend / section alert symbol: ~5mm, parked beside the label. */ alertIcon?: true }
  | { kind: 'gap'; pt?: number; line?: true }
  /** Start of a landscape section (true) or the end of one (false). */
  | { kind: 'orient'; landscape: boolean }
  /** A page of its own (.om-solo-page) starts, or a page placed after a section ends: the next block starts a page. */
  | { kind: 'break' };

function splitWords(chars: Char[]): Word[] {
  const words: Word[] = [];
  let cur: Word | null = null;
  chars.forEach(({ c, href, mark, regular, under }) => {
    if (/\s/.test(c)) {
      cur = null;
      return;
    }
    if (!cur) {
      cur = { text: '', href: null };
      words.push(cur);
    }
    if (mark && !cur.marks) cur.marks = Array.from(cur.text, (): Mark => '');
    cur.text += c;
    cur.marks?.push(mark || '');
    if (href && !cur.href) cur.href = href;
    if (under) cur.under = true;
    if (regular !== undefined) (cur.regular = cur.regular || []).push(regular);
  });
  return words;
}

function plainWords(text: string): Word[] {
  return splitWords([...text].map((c) => ({ c, href: null })));
}

type Char = { c: string; href: string | null; mark?: Mark; regular?: boolean; under?: true };

// A cross-reference from the export HTML: <a class="om-xref" href="#om-x-…"> to a heading's <span id="om-x-…">.
const XREF_HREF = /^#om-x-[A-Za-z0-9_-]+$/;

function linkHref(a: Element): string | null {
  const raw = a.getAttribute('href') || '';
  return a.classList.contains('om-xref') && XREF_HREF.test(raw) ? raw : safeLinkHref(raw);
}

/** A heading block, with the cross-reference anchors it holds (none: the block is unchanged). */
function headingBlock(kind: TextKind, el: Element, strip: boolean): Block | null {
  const words = wordsOf(el, strip);
  const anchors = Array.from(el.querySelectorAll('span[id^="om-x-"]')).map((s) => s.id);
  if (!words.length || !anchors.length) return textBlock(kind, words);
  return { kind, text: words.map((w) => w.text).join(' '), words, anchors };
}

function pushTextChars(chars: Char[], node: Node, strip: boolean) {
  const a = node.parentElement?.closest('a');
  const href = a ? linkHref(a) : null;
  const text = winAnsi(node.nodeValue || '');
  const script = node.parentElement?.closest('sub, sup');
  const mark: Mark = script ? (script.tagName.toLowerCase() as Mark) : '';
  const under = !!node.parentElement?.closest('u, .om-u');
  for (const c of strip ? withoutSymbolFontChars(text) : text) {
    const ch: Char = mark ? { c, href, mark } : { c, href };
    if (under) ch.under = true;
    chars.push(ch);
  }
}

function pushElementChars(chars: Char[], el: Element, strip: boolean) {
  const walker = el.ownerDocument.createTreeWalker(el, 4);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) pushTextChars(chars, node, strip);
}

function wordsOf(el: Element, strip: boolean): Word[] {
  const chars: Char[] = [];
  pushElementChars(chars, el, strip);
  return splitWords(chars);
}

/** A title with part of it set regular: each character marked regular unless it is inside a bold mark. */
function weightedWordsOf(el: Element, strip: boolean): Word[] {
  const chars: Char[] = [];
  const walker = el.ownerDocument.createTreeWalker(el, 4);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const from = chars.length;
    pushTextChars(chars, node, strip);
    const regular = !node.parentElement?.closest('strong, b');
    for (let i = from; i < chars.length; i += 1) chars[i].regular = regular;
  }
  return splitWords(chars);
}

/** A TOC line's number, title and page are separate spans with no text between them; keep them apart. */
function tocWordsOf(el: Element, strip: boolean): Word[] {
  const chars: Char[] = [];
  Array.from(el.childNodes).forEach((node) => {
    if (node.nodeType === 3) pushTextChars(chars, node, strip);
    else if (node.nodeType === 1) pushElementChars(chars, node as Element, strip);
    chars.push({ c: ' ', href: null });
  });
  return splitWords(chars);
}

// Rich-text lines (section body, text boxes, typed alert messages) and the blank-line spacer between them.
const isTextLine = (el: Element) => el.classList?.contains('om-indent') || el.classList?.contains('om-hang');
const isBlankLine = (el: Element) => el.classList?.contains('om-blank');
// Boxes whose content is printed: text boxes and the message cell of alerts and of the 1.3 legend.
const isTextContainer = (el: Element) => el.classList?.contains('om-text-box') || el.classList?.contains('om-safety-msg');
const INLINE_TAGS = new Set(['a', 'span', 'strong', 'b', 'em', 'i', 'u', 's', 'sub', 'sup', 'code', 'small', 'mark', 'font']);

function textBlock(kind: TextKind, words: Word[], keep = false): Block | null {
  if (!words.length) return null;
  return { kind, text: words.map((w) => w.text).join(' '), words, ...(keep ? { keep: true as const } : {}) };
}

export function blocksFromHtmlForTests(html: string, strip = false): Block[] {
  return blocksFromHtml(html, strip);
}

function blocksFromHtml(html: string, strip = false): Block[] {
  if (typeof DOMParser === 'undefined') {
    const ascii = winAnsi(html.replace(/<[^>]+>/g, ' '));
    const text = strip ? withoutSymbolFontChars(ascii) : ascii;
    return [{ kind: 'p', text, words: plainWords(text) }];
  }
  const doc = new DOMParser().parseFromString(`<div id="root">${html}</div>`, 'text/html');
  const root = doc.getElementById('root') || doc.body;
  const out: Block[] = [];
  const push = (b: Block | null) => {
    if (b) out.push(b);
  };
  // Where the last page of its own ended, when nothing has printed since: a section heading there
  // starts a page of its own, as it does in print.
  let soloEndAt = -1;
  // Loose text and inline markup of a text box or alert message print as lines (a <br> starts a new
  // one). An unclassed <div> (pasted markup) is read the same way; other block children are walked.
  const printLines = (container: Element) => {
    let chars: Char[] = [];
    const flush = () => {
      push(textBlock('line', splitWords(chars)));
      chars = [];
    };
    Array.from(container.childNodes).forEach((node) => {
      if (node.nodeType === 3) return pushTextChars(chars, node, strip);
      if (node.nodeType !== 1) return;
      const child = node as Element;
      const childTag = child.tagName.toLowerCase();
      if (childTag === 'br') return flush();
      if (INLINE_TAGS.has(childTag) && !child.querySelector('img,div,p,li,table,h1,h2,h3,h4')) return pushElementChars(chars, child, strip);
      flush();
      if (childTag === 'div' && !child.classList.length) printLines(child);
      else walk(child);
      flush();
    });
    flush();
  };
  const walk = (el: Element) => {
    const tag = el.tagName.toLowerCase();
    if (tag === 'script' || tag === 'style') return;
    if (el.classList?.contains('om-page-header')) return;
    // A page break on a section, figure or table starts a new page, as in print (not on a page of its
    // own, which starts one already). Headings just before the item go with it, as print keeps them.
    if (el.classList?.contains(PAGE_BREAK_CLASS) && !(typeof el.closest === 'function' && el.closest('.om-solo-page'))) {
      let at = out.length;
      while (at > 0 && (out[at - 1].kind === 'h2' || out[at - 1].kind === 'h3')) at -= 1;
      out.splice(at, 0, { kind: 'break' });
    }
    // Front-matter pages (cover / revision / TOC) each start a new page, matching print
    // page-break-after on .om-page. Skip the first so the cover still opens page 1.
    if (el.classList?.contains('om-page') && out.length) {
      out.push({ kind: 'break' });
    }
    if (el.classList?.contains('om-landscape')) {
      out.push({ kind: 'orient', landscape: true });
      Array.from(el.children).forEach((child) => walk(child));
      out.push({ kind: 'orient', landscape: false });
      return;
    }
    if (tag === 'img') {
      const src = el.getAttribute('src') || '';
      if (src) {
        const alert = typeof el.closest === 'function' ? el.closest('.om-safety-alert') : null;
        const bare = !!(alert && alert.classList.contains('om-safety-alert--bare'));
        const chip = typeof el.closest === 'function' && el.closest('.om-safety-chip');
        if (bare || chip) out.push({ kind: 'img', src, lineIcon: true });
        else if (alert) out.push({ kind: 'img', src, alertIcon: true });
        else out.push({ kind: 'img', src });
      }
      return;
    }
    if (el.classList?.contains('toc-line') || el.classList?.contains('om-attach-line')) {
      push(textBlock('toc', tocWordsOf(el, strip)));
      return;
    }
    if (tag === 'h1' || el.classList?.contains('om-cover-banner')) {
      push(textBlock('h1', wordsOf(el, strip)));
      return;
    }
    if (tag === 'h2' || el.classList?.contains('om-major-heading')) {
      if (soloEndAt === out.length && el.matches('h2.om-major-heading')) out.push({ kind: 'break' });
      const heading = headingBlock('h2', el, strip);
      // A level 1 heading, drawn in the heading colour when one is set (WET).
      if (heading && 'words' in heading && el.classList?.contains('om-major-heading')) heading.major = true;
      push(heading);
      return;
    }
    if (tag === 'h3' || tag === 'h4' || el.classList?.contains('om-sub-heading')) {
      push(headingBlock('h3', el, strip));
      return;
    }
    // A page of its own starts a new page, as in print; one placed after a section also ends its page,
    // and a section heading right after any of them starts the next. Its title is the bold, centred
    // first line: the class of a page before the sections, the inline style of a page after a section.
    if (el.classList?.contains('om-solo-page')) {
      out.push({ kind: 'break' });
      Array.from(el.children).forEach((child, i) => {
        if (!i && child.tagName.toLowerCase() === 'p' && !child.classList.length && /font-weight:\s*700/.test(child.getAttribute('style') || '')) {
          push(textBlock('title', wordsOf(child, strip)));
        } else walk(child);
      });
      if (el.classList.contains('om-solo-page-mid')) out.push({ kind: 'break' });
      soloEndAt = out.length;
      return;
    }
    // The title of a page before the sections: bold and centred; one block per line (<br>).
    if (el.classList?.contains('om-solo-title')) {
      let part = doc.createElement('span');
      const flushTitle = () => {
        push(textBlock('title', el.classList.contains('om-solo-marks') ? weightedWordsOf(part, strip) : wordsOf(part, strip)));
        part = doc.createElement('span');
      };
      Array.from(el.childNodes).forEach((n) => (n.nodeName.toLowerCase() === 'br' ? flushTitle() : part.appendChild(n.cloneNode(true))));
      flushTitle();
      return;
    }
    // Cover title (16pt bold) and document number (12pt bold): text PDF has no pt scale for
    // cover, but both must draw Helvetica-Bold like print (hdr → bold + centred).
    if (el.classList?.contains('om-cover-title') || el.classList?.contains('om-cover-number')) {
      const block = textBlock('p', wordsOf(el, strip));
      if (block && 'words' in block) block.hdr = true;
      push(block);
      return;
    }
    if (tag === 'p' || tag === 'li' || el.classList?.contains('om-cover-line')) {
      // A table's caption is kept with the rows under it.
      push(textBlock('p', wordsOf(el, strip), el.classList.contains('om-table-title')));
      return;
    }
    // A line holding images or block markup is walked as before instead.
    if (isTextLine(el) && !el.querySelector('img,table,tr,p,li,h1,h2,h3,h4')) {
      push(textBlock('line', wordsOf(el, strip)));
      return;
    }
    if (isBlankLine(el)) {
      // Match HTML formatRichText: first empty = 4pt para gap; additional = full text line.
      if (out.length) {
        out.push(el.classList.contains('om-blank-line') ? { kind: 'gap', line: true } : { kind: 'gap' });
      }
      return;
    }
    // Space of its own height (data-pdf-gap, in points) in the text PDF only.
    if (el.classList?.contains('om-pdf-gap')) {
      const pt = Number(el.getAttribute('data-pdf-gap'));
      if (out.length && pt > 0) out.push({ kind: 'gap', pt });
      return;
    }
    // Bare hanging text column: bold signal word + body as one wrapped run (print layout).
    // Section alerts keep a separate .om-safety-label sibling and do not use this class.
    if (el.classList?.contains('om-safety-text')) {
      push(textBlock('line', weightedWordsOf(el, strip)));
      return;
    }
    if (el.classList?.contains('om-safety-label')) {
      // Symbol images inside a chip or label cell must be emitted before the word.
      if (typeof el.querySelectorAll === 'function') {
        el.querySelectorAll('img').forEach((img) => walk(img));
      }
      const block = textBlock('label', wordsOf(el, strip));
      if (block && 'words' in block) {
        const panel = el.getAttribute('data-om-panel') || '';
        const ink = el.getAttribute('data-om-ink') || '';
        if (panel) block.panel = panel;
        if (ink) block.ink = ink;
        if (el.getAttribute('data-om-italic') === '1') block.italic = true;
      }
      push(block);
      return;
    }
    if (isTextContainer(el)) {
      printLines(el);
      if (el.classList.contains('om-text-box')) out.push({ kind: 'gap' });
      return;
    }
    if (tag === 'tr') {
      const cells = Array.from(el.querySelectorAll(':scope > th, :scope > td'));
      const head = !!el.closest('thead') || Array.from(el.children).every((c) => c.tagName.toLowerCase() === 'th');
      // Header and title rows of a table are drawn bold and centred, as they print.
      const hdr = head || Array.from(el.children).every((c) => c.classList.contains('om-tbl-title'));
      const rowFlags = {
        row: true as const,
        ...(head ? { head: true as const } : {}),
        ...(hdr ? { hdr: true as const } : {}),
      };
      const hasInCellMedia = cells.some((c) => c.querySelector('.om-safety-alert, img'));
      if (!hasInCellMedia) {
        const words: Word[] = [];
        cells
          .map((c) => wordsOf(c, strip))
          .filter((w) => w.length)
          .forEach((cell, i) => {
            if (i) words.push({ text: '|', href: null });
            words.push(...cell);
          });
        if (words.length) push({ kind: 'p', text: words.map((w) => w.text).join(' '), words, ...rowFlags });
        return;
      }
      // In-cell alerts or cell images: walk each cell so img / icon / label are not dropped by flatten.
      cells.forEach((cell, i) => {
        if (i) push({ kind: 'p', text: '|', words: [{ text: '|', href: null }], ...rowFlags });
        if (!cell.querySelector('.om-safety-alert, img')) {
          const w = wordsOf(cell, strip);
          if (w.length) push({ kind: 'p', text: w.map((x) => x.text).join(' '), words: w, ...rowFlags });
          return;
        }
        Array.from(cell.childNodes).forEach((node) => {
          if (node.nodeType === 1) {
            walk(node as Element);
            return;
          }
          if (node.nodeType === 3) {
            const t = winAnsi((node.textContent || '').replace(/\s+/g, ' ')).trim();
            const text = strip ? withoutSymbolFontChars(t) : t;
            if (text) push({ kind: 'p', text, words: plainWords(text), ...rowFlags });
          }
        });
      });
      return;
    }
    Array.from(el.children).forEach((child) => walk(child));
  };
  walk(root);
  return out;
}

/** A line of words as pieces drawn alike: same sub/superscript and same font. */
type Piece = { text: string; mark: Mark; symbol: boolean; linked?: boolean };

function piecesOf(words: Word[], splitLinks = false): Piece[] {
  const pieces: Piece[] = [];
  words.forEach((w, n) => {
    const chars = Array.from(w.text);
    const marks: Mark[] = w.marks || chars.map((): Mark => '');
    // The space between two words goes with the word before it, as in the link-colour path.
    const here = splitLinks && !!w.href;
    const before = splitLinks && n > 0 && !!words[n - 1].href;
    (n ? [{ c: ' ', mark: '' as Mark, linked: before }] : [])
      .concat(chars.map((c, k) => ({ c, mark: marks[k] || '', linked: here })))
      .forEach(({ c, mark, linked }) => {
        const symbol = SYMBOL_FONT_SET.has(c);
        const last = pieces[pieces.length - 1];
        if (last && last.mark === mark && last.symbol === symbol && !!last.linked === linked) last.text += c;
        else pieces.push(linked ? { text: c, mark, symbol, linked } : { text: c, mark, symbol });
      });
  });
  return pieces;
}

const hasMarks = (words: Word[]) => words.some((w) => w.marks);

function pieceFont(p: Piece, font: PDFFont, fonts: Fonts): PDFFont {
  return p.symbol && fonts.symbol ? fonts.symbol : font;
}

/**
 * Advance of a piece as drawn: drawText applies no kerning, so the widths of its characters are
 * summed (widthOfTextAtSize of a whole string takes kerning pairs off).
 */
function pieceWidth(p: Piece, font: PDFFont, size: number, fonts: Fonts): number {
  const used = pieceFont(p, font, fonts);
  const at = p.mark ? size * SCRIPT_SCALE : size;
  return Array.from(p.text).reduce((w, c) => w + used.widthOfTextAtSize(c, at), 0);
}

/** Width of words joined by spaces as a marked line draws them: piece by piece, without kerning. */
function drawnWidth(words: Word[], font: PDFFont, size: number, fonts: Fonts): number {
  return piecesOf(words).reduce((w, p) => w + pieceWidth(p, font, size, fonts), 0);
}

/** Width of words joined by spaces; sub/superscript characters at their smaller size. */
function wordsWidth(words: Word[], font: PDFFont, size: number, fonts: Fonts): number {
  if (!hasMarks(words)) return measure(words.map((w) => w.text).join(' '), font, size, fonts);
  return drawnWidth(words, font, size, fonts);
}

/** `width`: when given, a line fits by that width (as the line is drawn) instead of the kerned measure. */
function wrap(words: Word[], font: PDFFont, size: number, max: number, fonts: Fonts, width?: (line: Word[]) => number): Word[][] {
  const lines: Word[][] = [];
  let cur: Word[] = [];
  let curText = '';
  words.forEach((w) => {
    const next = curText ? `${curText} ${w.text}` : w.text;
    const fits = width
      ? width([...cur, w]) <= max
      : hasMarks(cur) || w.marks
        ? wordsWidth([...cur, w], font, size, fonts) <= max
        : measure(next, font, size, fonts) <= max;
    if (fits) {
      cur.push(w);
      curText = next;
    } else {
      if (cur.length) lines.push(cur);
      cur = [w];
      curText = w.text;
    }
  });
  if (cur.length) lines.push(cur);
  return lines.length ? lines : [[]];
}

function pdfUri(href: string): string {
  let uri = href;
  try {
    uri = new URL(href).href;
  } catch {
    uri = href;
  }
  return uri.replace(/[\\()]/g, (c) => '\\' + c);
}

async function embedSrc(pdf: PDFDocument, src: string): Promise<PDFImage | null> {
  try {
    if (src.startsWith('data:image/png')) {
      const raw = src.split(',')[1] || '';
      const bytes = Uint8Array.from(atob(raw), (c) => c.charCodeAt(0));
      return pdf.embedPng(bytes);
    }
    if (src.startsWith('data:image/jpeg') || src.startsWith('data:image/jpg')) {
      const raw = src.split(',')[1] || '';
      const bytes = Uint8Array.from(atob(raw), (c) => c.charCodeAt(0));
      return pdf.embedJpg(bytes);
    }
    if (src.startsWith('http') || src.startsWith('/')) {
      const res = await fetch(src);
      if (!res.ok) return null;
      const buf = new Uint8Array(await res.arrayBuffer());
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (ct.includes('png') || src.toLowerCase().includes('.png')) return pdf.embedPng(buf);
      return pdf.embedJpg(buf);
    }
  } catch {
    return null;
  }
  return null;
}

async function fetchSymbolFont(): Promise<Uint8Array | null> {
  const res = await fetch(SYMBOL_FONT_URL);
  if (!res.ok) return null;
  return new Uint8Array(await res.arrayBuffer());
}

export type WriteOmPdfOptions = {
  /** Bytes of the symbol font; defaults to fetching SYMBOL_FONT_URL. Only called when the text has symbols. */
  loadSymbolFont?: () => Promise<Uint8Array | null>;
  /** Called when the text has symbols but the PDF was written without the symbol font (they print as spaces). */
  onSymbolsBlanked?: () => void;
  /** Colour of link and cross-reference text as #RRGGBB (WET books); default: drawn like the other text. */
  linkColor?: string;
  /** Colour of level 1 headings as #RRGGBB (WET books); default: drawn like the other text. */
  headingColor?: string;
  /** Body text size (px); backup writer scales pt from OM_BODY_TYPO. Omit → read data-om-body-px / default. */
  bodyFontSize?: number;
};

export async function writeOmPdfBytes(htmlBody: string, title: string, opts: WriteOmPdfOptions = {}): Promise<Uint8Array> {
  const blocks = blocksFromHtml(htmlBody);
  const linkInk = inkOf(opts.linkColor);
  const headingInk = inkOf(opts.headingColor);
  const bodyPt = backupBodyPt(opts.bodyFontSize ?? bodyPxFromHtml(htmlBody));
  if (!blocks.some((b) => 'text' in b && SYMBOL_FONT_RE.test(b.text))) return renderPdf(blocks, title, null, linkInk, headingInk, bodyPt);
  let bytes: Uint8Array | null = null;
  try {
    bytes = await (opts.loadSymbolFont || fetchSymbolFont)();
  } catch (err) {
    console.warn('Symbol font unavailable; arrows and check marks print as spaces.', err);
  }
  if (bytes) {
    try {
      // Any error here, including a subset that fails inside save(), rebuilds the PDF without the symbol font.
      return await renderPdf(blocks, title, bytes, linkInk, headingInk, bodyPt);
    } catch (err) {
      console.warn('Backup PDF was rebuilt without the symbol font after an error; arrows and check marks print as spaces.', err);
    }
  }
  // Without the font, print them as spaces, exactly as before.
  opts.onSymbolsBlanked?.();
  return renderPdf(blocksFromHtml(htmlBody, true), title, null, linkInk, headingInk, bodyPt);
}

type Ink = ReturnType<typeof rgb>;

function inkOf(hex?: string): Ink | null {
  const m = /^#([0-9A-Fa-f]{6})$/.exec(hex || '');
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

async function renderPdf(
  blocks: Block[],
  title: string,
  symbolFontBytes: Uint8Array | null,
  linkInk: Ink | null = null,
  headingInk: Ink | null = null,
  bodyPt: number = FONT_SIZE
): Promise<Uint8Array> {
  const FONT_SIZE = bodyPt;
  const LINE = Math.round(FONT_SIZE * 1.3);
  const SOLO_TITLE_LINE = LINE;
  const pdf = await PDFDocument.create();
  pdf.setTitle(withoutSymbolFontChars(winAnsi(title || 'O&M')));
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const needsItalic = blocks.some((b) => b.kind === 'label' && 'italic' in b && b.italic);
  const boldOblique = needsItalic ? await pdf.embedFont(StandardFonts.HelveticaBoldOblique) : bold;
  const fonts: Fonts = { symbol: null };
  if (symbolFontBytes) {
    const fontkit = (await import('@pdf-lib/fontkit')).default;
    pdf.registerFontkit(fontkit);
    // Six-letter tag + '+' is the PDF convention for a subset font name.
    fonts.symbol = await pdf.embedFont(symbolFontBytes, { subset: true, customName: 'OMSYMB+DejaVuSans' });
  }
  // Portrait Letter; a landscape section turns the page size (and the text width) until it ends.
  let pageW = PAGE_W;
  let pageH = PAGE_H;
  let maxW = pageW - MARGIN * 2;

  let page: PDFPage = pdf.addPage([pageW, pageH]);
  let y = pageH - MARGIN;

  const newPage = () => {
    page = pdf.addPage([pageW, pageH]);
    y = pageH - MARGIN;
  };

  // A landscape section starts on a new landscape page; the section after it on a new portrait page.
  const turnPage = (landscape: boolean) => {
    const blank = y === pageH - MARGIN;
    [pageW, pageH] = landscape ? [PAGE_H, PAGE_W] : [PAGE_W, PAGE_H];
    maxW = pageW - MARGIN * 2;
    if (!blank) return newPage();
    page.setSize(pageW, pageH);
    y = pageH - MARGIN;
  };

  // Cross-references: heading positions by anchor id, and links waiting for them (a link can point forward).
  const anchorAt = new Map<string, { page: PDFPage; top: number }>();
  const xrefLinks: { page: PDFPage; rect: number[]; id: string }[] = [];
  // Left edge of the line being drawn: the margin, or further in for a centred line.
  let left = MARGIN;
  // Width of a line as it is drawn: each text-showing operator advances without kerning.
  const lineWidth = (line: Word[], used: PDFFont, size: number) => {
    if (hasMarks(line)) return drawnWidth(line, used, size, fonts);
    const text = line.map((w) => w.text).join(' ');
    const runs = fonts.symbol && SYMBOL_FONT_RE.test(text) ? runsOf(text) : [{ text, symbol: false }];
    return runs.reduce((m, r) => m + unkernedWidth(r.text, r.symbol && fonts.symbol ? fonts.symbol : used, size), 0);
  };
  const centred = (width: number) => MARGIN + Math.max(0, (maxW - width) / 2);
  // Drawn width of a title line with letters set regular: each character in its weight and size, the space
  // after a word at the line's size.
  const weightedWidth = (line: Word[], size: number) =>
    line.reduce((m, w, k) => {
      const chars = Array.from(w.text);
      const wide = chars.reduce((a, c, n) => {
        const used = w.regular?.[n] ? font : bold;
        const runFont = fonts.symbol && SYMBOL_FONT_SET.has(c) ? fonts.symbol : used;
        return a + runFont.widthOfTextAtSize(c, w.marks?.[n] ? size * SCRIPT_SCALE : size);
      }, 0);
      const space = k < line.length - 1 ? (w.regular?.[chars.length - 1] ? font : bold).widthOfTextAtSize(' ', size) : 0;
      return m + wide + space;
    }, 0);

  const linkWords = (line: Word[], used: PDFFont, size: number, baseline: number) => {
    let i = 0;
    while (i < line.length) {
      const href = line[i].href;
      if (!href) {
        i += 1;
        continue;
      }
      let j = i;
      while (j + 1 < line.length && line[j + 1].href === href) j += 1;
      const before = line.slice(0, i).map((w) => w.text).join(' ');
      const marked = hasMarks(line);
      const x =
        left +
        (i ? (marked ? drawnWidth(line.slice(0, i), used, size, fonts) + used.widthOfTextAtSize(' ', size) : measure(before + ' ', used, size, fonts)) : 0);
      // A marked line is drawn piece by piece without kerning, so its link area is measured the same way.
      const width = marked
        ? drawnWidth(line.slice(i, j + 1), used, size, fonts)
        : measure(line.slice(i, j + 1).map((w) => w.text).join(' '), used, size, fonts);
      if (href.startsWith('#')) {
        xrefLinks.push({ page, rect: [x, baseline - size * 0.25, x + width, baseline + size * 0.95], id: href.slice(1) });
        i = j + 1;
        continue;
      }
      const annot = pdf.context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [x, baseline - size * 0.25, x + width, baseline + size * 0.95],
        Border: [0, 0, 0],
        A: { Type: 'Action', S: 'URI', URI: PDFString.of(pdfUri(href)) },
      });
      page.node.addAnnot(pdf.context.register(annot));
      i = j + 1;
    }
  };

  // Where drawLines puts the glyphs of words i..j of a line, as x offsets from the line's left edge. One
  // text-showing operator draws without kerning, so offsets inside a run are unkerned widths; a symbol-font
  // line moves to the next run by `advance` exactly as drawLines does (unkerned when centred, the kerned
  // run width otherwise). A sub/superscript-marked line is drawn piece by piece, so it is measured that way.
  const drawnSpan = (line: Word[], used: PDFFont, size: number, i: number, j: number, center: boolean): [number, number] => {
    if (hasMarks(line)) {
      const x0 = i ? drawnWidth(line.slice(0, i), used, size, fonts) + used.widthOfTextAtSize(' ', size) : 0;
      return [x0, x0 + drawnWidth(line.slice(i, j + 1), used, size, fonts)];
    }
    const text = line.map((w) => w.text).join(' ');
    const runs = fonts.symbol && SYMBOL_FONT_RE.test(text) ? runsOf(text) : [{ text, symbol: false }];
    const offsetAt = (pos: number) => {
      let x = 0;
      let at = 0;
      for (const r of runs) {
        const runFont = r.symbol && fonts.symbol ? fonts.symbol : used;
        if (pos <= at + r.text.length) return x + unkernedWidth(r.text.slice(0, pos - at), runFont, size);
        x += center ? unkernedWidth(r.text, runFont, size) : runFont.widthOfTextAtSize(r.text, size);
        at += r.text.length;
      }
      return x;
    };
    const start = line.slice(0, i).reduce((n, w) => n + w.text.length + 1, 0);
    const end = start + line.slice(i, j + 1).map((w) => w.text).join(' ').length;
    return [offsetAt(start), offsetAt(end)];
  };

  // Underlined words: a rule under each run of them (and the spaces between), under the glyphs as drawn.
  const underlineWords = (line: Word[], used: PDFFont, size: number, baseline: number, ink: Ink, center: boolean) => {
    let i = 0;
    while (i < line.length) {
      if (!line[i].under) {
        i += 1;
        continue;
      }
      let j = i;
      while (j + 1 < line.length && line[j + 1].under) j += 1;
      const [x0, x1] = drawnSpan(line, used, size, i, j, center);
      underlineAt(left + x0, left + x1, baseline, size, ink);
      i = j + 1;
    }
  };
  const underlineAt = (x0: number, x1: number, baseline: number, size: number, ink: Ink) => {
    const at = baseline - size * 0.12;
    page.drawLine({ start: { x: x0, y: at }, end: { x: x1, y: at }, thickness: Math.max(0.5, size * 0.06), color: ink });
  };

  const drawLines = (lines: Word[][], used: PDFFont, size: number, gap: number, anchors?: string[], center = false, baseInk?: Ink, indent = 0, beside: { img: PDFImage; w: number; h: number } | null = null) => {
    lines.forEach((line, n) => {
      // Parked lineIcon: break on max(icon, line) then draw after the break so icon stays with line 1.
      const need = n === 0 && beside ? Math.max(size, beside.h) : size;
      if (y < MARGIN + need) newPage();
      if (n === 0 && beside) {
        page.drawImage(beside.img, { x: MARGIN, y: y - beside.h, width: beside.w, height: beside.h });
      }
      left = center ? centred(lineWidth(line, used, size)) : MARGIN + indent;
      if (!n) anchors?.forEach((id) => anchorAt.set(id, { page, top: y }));
      const text = line.map((w) => w.text).join(' ');
      const color = baseInk || rgb(0.07, 0.07, 0.07);
      // A centred line starts each run where the one before it ends as drawn (Tj does not kern), as centred()
      // measured it. Other lines keep the kerned advance (kerning backlog).
      const advance = (s: string, runFont: PDFFont) => (center ? unkernedWidth(s, runFont, size) : runFont.widthOfTextAtSize(s, size));
      const draw = (s: string, x0: number, ink: Ink) => {
        if (fonts.symbol && SYMBOL_FONT_RE.test(s)) {
          let x = x0;
          runsOf(s).forEach((r) => {
            const runFont = r.symbol && fonts.symbol ? fonts.symbol : used;
            page.drawText(r.text, { x, y: y - size, size, font: runFont, color: ink });
            x += advance(r.text, runFont);
          });
        } else {
          page.drawText(s || ' ', {
            x: x0,
            y: y - size,
            size,
            font: used,
            color: ink,
          });
        }
      };
      if (hasMarks(line)) {
        // Each piece at its own size and baseline, one after the other, so the text reads "H2O2".
        // With a link colour, linked words (and the space after them) are their own pieces in that colour.
        let x = left;
        piecesOf(line, !!linkInk).forEach((p) => {
          const runFont = pieceFont(p, used, fonts);
          const rise = p.mark ? SCRIPT_RISE[p.mark] * size : 0;
          const ink = p.linked && linkInk ? linkInk : color;
          page.drawText(p.text, { x, y: y - size + rise, size: p.mark ? size * SCRIPT_SCALE : size, font: runFont, color: ink });
          x += pieceWidth(p, used, size, fonts);
        });
      } else if (linkInk && line.some((w) => w.href)) {
        // Linked words in the link colour. Every glyph stays where the line drawn without a link colour puts it:
        // the same runs at the same x, split at the link boundaries, each piece at the run's x plus the
        // unkerned advance before it (a text-showing operator draws without kerning). The space after a
        // piece is drawn with it, so copied or extracted text keeps it.
        const pieces: { start: number; end: number; ink: Ink }[] = [];
        let at = 0;
        let i = 0;
        while (i < line.length) {
          const linked = !!line[i].href;
          let j = i;
          while (j + 1 < line.length && !!line[j + 1].href === linked) j += 1;
          const end = at + line.slice(i, j + 1).map((w) => w.text).join(' ').length + (j + 1 < line.length ? 1 : 0);
          pieces.push({ start: at, end, ink: linked ? linkInk : color });
          at = end;
          i = j + 1;
        }
        let runX = left;
        let runAt = 0;
        const runs = fonts.symbol && SYMBOL_FONT_RE.test(text) ? runsOf(text) : [{ text, symbol: false }];
        runs.forEach((r) => {
          const runFont = r.symbol && fonts.symbol ? fonts.symbol : used;
          const runEnd = runAt + r.text.length;
          pieces.forEach((pc) => {
            const a = Math.max(pc.start, runAt);
            const b = Math.min(pc.end, runEnd);
            if (a >= b) return;
            const x = runX + unkernedWidth(r.text.slice(0, a - runAt), runFont, size);
            page.drawText(r.text.slice(a - runAt, b - runAt), { x, y: y - size, size, font: runFont, color: pc.ink });
          });
          runX += advance(r.text, runFont);
          runAt = runEnd;
        });
      } else draw(text, left, color);
      linkWords(line, used, size, y - size);
      underlineWords(line, used, size, y - size, color, center);
      y -= gap;
    });
    left = MARGIN;
  };

  // A title with words or letters set regular: Helvetica for those, Helvetica-Bold for the rest, each piece
  // drawn after the one before it; sub/superscript pieces at their smaller size and own baseline; a linked
  // word in the link colour with its own link area. Lines are wrapped at these drawn widths.
  const drawWeightedLines = (lines: Word[][], size: number, gap: number, center: boolean, indent = 0, beside: { img: PDFImage; w: number; h: number } | null = null) => {
    const color = rgb(0.07, 0.07, 0.07);
    type TitlePiece = { text: string; regular: boolean; mark: Mark };
    const runsIn = (pc: TitlePiece) => (fonts.symbol && SYMBOL_FONT_RE.test(pc.text) ? runsOf(pc.text) : [{ text: pc.text, symbol: false }]);
    const sizeOf = (pc: TitlePiece) => (pc.mark ? size * SCRIPT_SCALE : size);
    lines.forEach((line, n) => {
      // Parked lineIcon: break on max(icon, line) then draw after the break so icon stays with line 1.
      const need = n === 0 && beside ? Math.max(size, beside.h) : size;
      if (y < MARGIN + need) newPage();
      if (n === 0 && beside) {
        page.drawImage(beside.img, { x: MARGIN, y: y - beside.h, width: beside.w, height: beside.h });
      }
      let x = center ? centred(weightedWidth(line, size)) : MARGIN + indent;
      line.forEach((w, k) => {
        const ink = w.href && linkInk ? linkInk : color;
        const start = x;
        const chars = Array.from(w.text);
        const pieces: TitlePiece[] = [];
        chars.forEach((c, n) => {
          const regular = !!w.regular?.[n];
          const mark: Mark = w.marks?.[n] || '';
          const last = pieces[pieces.length - 1];
          if (last && last.regular === regular && last.mark === mark) last.text += c;
          else pieces.push({ text: c, regular, mark });
        });
        // The space after a word goes with its last piece, at the line's size.
        const tail = pieces[pieces.length - 1];
        if (k < line.length - 1 && tail) {
          if (tail.mark) pieces.push({ text: ' ', regular: tail.regular, mark: '' });
          else tail.text += ' ';
        }
        pieces.forEach((pc) => {
          const used = pc.regular ? font : bold;
          const at = sizeOf(pc);
          const rise = pc.mark ? SCRIPT_RISE[pc.mark] * size : 0;
          runsIn(pc).forEach((r) => {
            const runFont = r.symbol && fonts.symbol ? fonts.symbol : used;
            page.drawText(r.text, { x, y: y - size + rise, size: at, font: runFont, color: ink });
            // Each piece is its own Tj, which does not kern: the next one starts at the unkerned width.
            x += unkernedWidth(r.text, runFont, at);
          });
        });
        const pieceWidth = (pc: TitlePiece, n: number) => {
          const text = n === pieces.length - 1 ? pc.text.trimEnd() : pc.text;
          const used = pc.regular ? font : bold;
          const at = sizeOf(pc);
          if (!fonts.symbol || !SYMBOL_FONT_RE.test(text)) return unkernedWidth(text, used, at);
          const sym = fonts.symbol;
          return runsOf(text).reduce((m, r) => m + unkernedWidth(r.text, r.symbol ? sym : used, at), 0);
        };
        // An underlined word: under the word, and on under the space when the next word is underlined too.
        if (w.under) underlineAt(start, line[k + 1]?.under ? x : start + pieces.reduce((m, pc, n) => m + pieceWidth(pc, n), 0), y - size, size, ink);
        if (!w.href) return;
        const end = start + pieces.reduce((m, pc, n) => m + pieceWidth(pc, n), 0);
        const rect = [start, y - size - size * 0.25, end, y - size + size * 0.95];
        if (w.href.startsWith('#')) {
          xrefLinks.push({ page, rect, id: w.href.slice(1) });
          return;
        }
        const annot = pdf.context.obj({
          Type: 'Annot',
          Subtype: 'Link',
          Rect: rect,
          Border: [0, 0, 0],
          A: { Type: 'Action', S: 'URI', URI: PDFString.of(pdfUri(w.href)) },
        });
        page.node.addAnnot(pdf.context.register(annot));
      });
      y -= gap;
    });
  };

  // True right after an image was drawn (it already leaves 10pt below itself).
  let afterImage: boolean = false;
  // lineIcon parked beside the next text run (hanging text column), matching print flex layout.
  // Gap matches HTML bare alert gap:6px (~6pt).
  const LINE_ICON_GAP = 6;
  type PendingLineIcon = { img: PDFImage; w: number; h: number };
  let pendingLineIcon: PendingLineIcon | null = null;
  const flushPendingLineIcon = () => {
    if (!pendingLineIcon) return;
    const icon = pendingLineIcon;
    pendingLineIcon = null;
    if (y - icon.h < MARGIN) newPage();
    page.drawImage(icon.img, { x: MARGIN, y: y - icon.h, width: icon.w, height: icon.h });
    y -= icon.h + 10;
  };
  /** Take a parked lineIcon: indent for the text column; pass beside into drawLines/drawWeightedLines so the icon is drawn after any page break with line 1. */
  const peekLineIcon = (): { indent: number; beside: PendingLineIcon | null } => {
    if (!pendingLineIcon) return { indent: 0, beside: null };
    const icon = pendingLineIcon;
    pendingLineIcon = null;
    return { indent: icon.w + LINE_ICON_GAP, beside: icon };
  };
  for (let bi = 0; bi < blocks.length; bi += 1) {
    const b = blocks[bi];
    const prevImage: boolean = afterImage;
    afterImage = false;
    if (b.kind === 'img') {
      const img = await embedSrc(pdf, b.src);
      if (!img) {
        // An image that cannot be drawn (the SVG alert icons) leaves no space; the label below adds its own.
        afterImage = prevImage;
        continue;
      }
      afterImage = true;
      // Bare in-cell alert icons: ~one text line (same em ratio as HTML BARE_ALERT_ICON_EM).
      // Park beside the next text run instead of stacking above it (print hanging column).
      if (b.lineIcon || b.alertIcon) {
        flushPendingLineIcon();
        // In-cell chips sit on one text line; legend / section symbols print at 5mm (~14pt).
        const maxH = b.alertIcon ? (5 * 72) / 25.4 : FONT_SIZE * 1.2;
        const scale = Math.min(maxW / img.width, maxH / img.height, 1);
        pendingLineIcon = { img, w: img.width * scale, h: img.height * scale };
        continue;
      }
      flushPendingLineIcon();
      // Other images keep the figure cap and stay centred.
      const scale = Math.min(maxW / img.width, 280 / img.height, 1);
      const w = img.width * scale;
      const h = img.height * scale;
      if (y - h < MARGIN) newPage();
      const x = MARGIN + (maxW - w) / 2;
      page.drawImage(img, { x, y: y - h, width: w, height: h });
      y -= h + 10;
      continue;
    }
    if (b.kind === 'gap') {
      flushPendingLineIcon();
      // line: true → full body LINE (matches om-blank-line 1.2em in HTML print).
      y -= b.line ? LINE : (b.pt ?? 4);
      continue;
    }
    if (b.kind === 'break') {
      flushPendingLineIcon();
      // A page already empty is not turned again (two pages of their own back to back), nor is one at the end.
      if (y !== pageH - MARGIN && blocks.slice(bi + 1).some((n) => n.kind !== 'break' && n.kind !== 'gap')) newPage();
      continue;
    }
    if (b.kind === 'orient') {
      flushPendingLineIcon();
      // Nothing follows a change at the very end. Back-to-back sections (landscape, back to portrait,
      // landscape) leave no empty page: the still-empty portrait page is turned instead.
      if (bi < blocks.length - 1) turnPage(b.landscape);
      continue;
    }
    if (b.kind === 'label') {
      // 4pt above the label, which stands where the alert's undrawn icon was, and the label stays on
      // the page of the first line of its message.
      if (!prevImage) y -= 4;
      const side = peekLineIcon();
      const used = b.italic ? boldOblique : bold;
      const lines = wrap(b.words, used, FONT_SIZE, maxW - side.indent, fonts);
      const next = blocks.slice(bi + 1).find((n) => n.kind !== 'gap' && n.kind !== 'img');
      if (next && next.kind !== 'label' && y - lines.length * LINE < MARGIN + FONT_SIZE) newPage();
      if (side.beside && y < MARGIN + Math.max(side.beside.h, FONT_SIZE)) newPage();
      const fill = inkOf(b.panel);
      if (fill) {
        const textW = lines.reduce((w, ln) => Math.max(w, lineWidth(ln, used, FONT_SIZE)), 0);
        const iconW = side.beside ? side.beside.w + LINE_ICON_GAP : 0;
        const boxH = Math.max(side.beside?.h ?? 0, Math.max(1, lines.length) * LINE) + 3;
        if (y - boxH < MARGIN) newPage();
        page.drawRectangle({
          x: MARGIN,
          y: y - boxH + 2,
          width: Math.max(textW + 8, 36) + iconW,
          height: boxH,
          color: fill,
        });
      }
      drawLines(lines, used, FONT_SIZE, LINE, undefined, false, inkOf(b.ink) || undefined, side.indent, side.beside);
      continue;
    }
    if (b.kind === 'h1') {
      flushPendingLineIcon();
      y -= 8;
      drawLines(wrap(b.words, bold, TITLE_SIZE, maxW, fonts), bold, TITLE_SIZE, TITLE_SIZE + 6);
      y -= 6;
      continue;
    }
    if (b.kind === 'h2') {
      flushPendingLineIcon();
      y -= 10;
      drawLines(wrap(b.words, bold, 12, maxW, fonts), bold, 12, 16, b.anchors, false, (b.major && headingInk) || undefined);
      y -= 2;
      continue;
    }
    if (b.kind === 'h3') {
      flushPendingLineIcon();
      y -= 6;
      drawLines(wrap(b.words, bold, 11, maxW, fonts), bold, 11, 15, b.anchors);
      continue;
    }
    if (b.kind === 'title') {
      flushPendingLineIcon();
      // Wrapped at the width each line is drawn at (no kerning), so a centred line never meets the margins.
      const weighted = b.words.some((w) => w.regular?.some(Boolean));
      const drawnAt = (line: Word[]) => (weighted ? weightedWidth(line, SOLO_TITLE_SIZE) : lineWidth(line, bold, SOLO_TITLE_SIZE));
      const lines = wrap(b.words, bold, SOLO_TITLE_SIZE, maxW, fonts, drawnAt);
      if (weighted) drawWeightedLines(lines, SOLO_TITLE_SIZE, SOLO_TITLE_LINE, true);
      else drawLines(lines, bold, SOLO_TITLE_SIZE, SOLO_TITLE_LINE, undefined, true);
      // The lines of a title follow one another; the space a paragraph leaves comes after the last.
      if (blocks[bi + 1]?.kind !== 'title') y -= 4;
      continue;
    }
    // Header rows: bold, centred, wrapped at the width each line is drawn at so it never meets the margins.
    // Mixed-weight runs (bare alert text column) wrap/draw with Helvetica + Helvetica-Bold.
    const side = peekLineIcon();
    const avail = maxW - side.indent;
    const mixed = b.words.some((w) => w.regular?.some(Boolean));
    const hdrRow = (blk: Block) => blk.kind === 'p' && !!blk.hdr;
    const rowLines = (blk: Block & { words: Word[] }) => {
      if (blk.words.some((w) => w.regular?.some(Boolean))) {
        return wrap(blk.words, bold, FONT_SIZE, avail, fonts, (line) => weightedWidth(line, FONT_SIZE));
      }
      return hdrRow(blk)
        ? wrap(blk.words, bold, FONT_SIZE, avail, fonts, (line) => lineWidth(line, bold, FONT_SIZE))
        : wrap(blk.words, font, FONT_SIZE, avail, fonts);
    };
    const lines = rowLines(b);
    // A table row is kept on one page: one that does not fit at the foot starts the next page, unless it
    // is taller than a page. A caption and the header rows keep the rows under them, down to the first
    // data row whole, or only its first line when all of that is taller than a page.
    let under = 0;
    let firstLine = 0;
    for (let k = bi; b.kind === 'p' && (k === bi ? b.head || b.keep : (blocks[k] as { head?: true }).head); k += 1) {
      const next = blocks[k + 1];
      if (next?.kind !== 'p' || !next.row) break;
      firstLine = under + LINE + 4;
      under += rowLines(next).length * LINE + 4;
    }
    const at = (lines.length - 1) * LINE + MARGIN + FONT_SIZE;
    const rest = at + (pageH - MARGIN >= at + under ? under : firstLine);
    if ((b.row || b.keep) && y < rest && pageH - MARGIN >= rest) newPage();
    // Bare `line` blocks from the in-cell walk lose row/keep; still keep icon + first line together.
    if (side.beside && y < MARGIN + Math.max(side.beside.h, FONT_SIZE)) newPage();
    if (mixed) drawWeightedLines(lines, FONT_SIZE, LINE, false, side.indent, side.beside);
    else if (hdrRow(b)) drawLines(lines, bold, FONT_SIZE, LINE, undefined, true, undefined, side.indent, side.beside);
    else drawLines(lines, font, FONT_SIZE, LINE, undefined, false, undefined, side.indent, side.beside);
    if (b.kind === 'p') y -= 4;
  }
  flushPendingLineIcon();

  // Internal links go to the top of the heading's first line; one whose heading was not drawn stays text.
  xrefLinks.forEach(({ page: at, rect, id }) => {
    const dest = anchorAt.get(id);
    if (!dest) return;
    const annot = pdf.context.obj({
      Type: 'Annot',
      Subtype: 'Link',
      Rect: rect,
      Border: [0, 0, 0],
      Dest: [dest.page.ref, 'XYZ', null, dest.top, null],
    });
    at.node.addAnnot(pdf.context.register(annot));
  });

  return pdf.save();
}

export function downloadPdfBytes(bytes: Uint8Array, filename: string): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
