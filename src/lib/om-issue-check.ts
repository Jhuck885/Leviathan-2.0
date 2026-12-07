/**
 * Check (gate step 4): what a saved book still needs before it can be issued. Shared, so the server
 * route and tests run the same rules. No blocking finding = pass.
 *
 * Placeholders are read from the book's own print HTML (the same render the builder's Preview and
 * PDF use), so Check sees exactly what prints: the cover, the revision page, the table of contents,
 * page headers, headings with their title overrides, standard text, tables, captions, alerts, HMI
 * plates, text boxes and full pages. Hidden sections never print, so they are never read.
 */
import { notPrintedCustoms } from './om-print-repeats';
import { DEFAULT_COVER_BANNER, coverBannerText } from './om-cover-banner';
import { extractOverrides, migrateCustoms, type LoadedDraft } from './om-builder-model';
import { isHidden, resolveSectionTitle } from './om-section-overrides';
import { selectOmTemplate } from './om-template-select';
import { resolveXref, type XrefModel } from './om-xref';
import { displayNumbersHonoringSaved, parentSlotId } from './om-section-numbering';
import { XREF_TOKEN } from './om-rich-text';
import { checkImageSrc } from './om-image-src';
import { cellIndexText, sectionTextBoxes, type MediaMap, type SectionMedia } from './om-media';
import { renderLoadedBook } from './drafts-import/open-render';
import type { LoadedBook } from './drafts-import/open-check';
import type { CustomSection } from '@/components/OmSectionInsert';

/**
 * Placeholder words a template leaves for the author to replace. "ABC" is a real word too, so it is
 * matched only inside the phrases the templates seed (seededAbcPhrases, passed in as abcPhrases).
 */
export const PLACEHOLDER_TOKEN = /\bX{2,3}\b|\bXYZ\b|\bSET-LINK\b/g;

/** Job details every issued book needs (ctx key, label). */
export const REQUIRED_CONTEXT: readonly (readonly [string, string])[] = [
  ['client', 'Client'],
  ['description', 'Description'],
  ['projectNumber', 'Project number'],
];

export type CheckFindingKind = 'required' | 'banner' | 'placeholder' | 'xref' | 'cover-image';

export type CheckFinding = {
  kind: CheckFindingKind;
  /** A blocking finding fails Check; the book cannot be issued until it is fixed. */
  blocking: boolean;
  /** Where the builder jumps: 'context', 'cover', or a section id (fixed or custom). */
  target: string;
  /** The place, as the author sees it ("Client", "Cover", "2.1 Overview"). */
  where: string;
  /** The placeholder found, or the {xref:id} token. */
  token?: string;
  /** How many times the token appears in this place. */
  count?: number;
  /** A short piece of text around the first hit. */
  excerpt?: string;
  message: string;
};

/** The stored book (loadBook) or a draft: only these keys are read. */
export type CheckableBook = {
  ctx?: unknown;
  fields?: unknown;
  customSections?: unknown;
  mediaMap?: unknown;
  cover?: unknown;
  sectionOverrides?: unknown;
  revisionRows?: unknown;
  createdAt?: unknown;
  documentNumber?: unknown;
};

export type CheckOptions = {
  /** The ABC phrases the RO and WET templates seed (seededAbcPhrases). */
  abcPhrases?: readonly string[];
};

/** Editor markers ({color:…}, {/color}, {size:…}, {align:…}, {xref:…}) are not printed words. */
const MARKER = /\{\/?[a-z]+(?::[^{}]*)?\}/g;

function plain(text: string): string {
  return text.replace(MARKER, ' ');
}

function str(v: unknown): string {
  return typeof v === 'string' ? v : v === null || v === undefined ? '' : String(v);
}

function excerptAt(text: string, index: number, len: number): string {
  const start = Math.max(0, index - 30);
  const end = Math.min(text.length, index + len + 30);
  const piece = text.slice(start, end).replace(/\s+/g, ' ').trim();
  return (start > 0 ? '…' : '') + piece + (end < text.length ? '…' : '');
}

/** Media text that prints with a section (pictures and PDFs are not text). */
function mediaTexts(m: SectionMedia | undefined): { part: string; text: string }[] {
  if (!m || typeof m !== 'object') return [];
  const out: { part: string; text: string }[] = [];
  (Array.isArray(m.tables) ? m.tables : []).forEach((t) => {
    if (!t) return;
    out.push({ part: 'table', text: str(t.title) });
    (Array.isArray(t.headers) ? t.headers : []).forEach((h) => out.push({ part: 'table', text: str(h) }));
    (Array.isArray(t.rows) ? t.rows : []).forEach((row) =>
      (Array.isArray(row) ? row : []).forEach((c) => {
        const indexed = cellIndexText(str(c));
        if (indexed.trim()) out.push({ part: 'table', text: indexed });
      })
    );
  });
  (Array.isArray(m.images) ? m.images : []).forEach((img) => out.push({ part: 'caption', text: str(img?.caption) }));
  (Array.isArray(m.alerts) ? m.alerts : []).forEach((a) => out.push({ part: 'alert', text: str(a?.message) }));
  (Array.isArray(m.hmiPlates) ? m.hmiPlates : []).forEach((p) => {
    if (!p) return;
    out.push({ part: 'HMI plate', text: str(p.title) });
    out.push({ part: 'HMI plate', text: str(p.description) });
    (Array.isArray(p.alerts) ? p.alerts : []).forEach((a) => out.push({ part: 'HMI plate', text: str(a?.message) }));
  });
  sectionTextBoxes(m).forEach((b) => out.push({ part: 'text box', text: str(b.content) }));
  return out.filter((t) => t.text);
}

type Place = { target: string; where: string; texts: { part: string; text: string }[] };

/**
 * Formatting tags that do not break a line of print: text on either side reads as one run, so a
 * placeholder split by formatting ("<strong>@ABC</strong> PSI") is still one placeholder.
 */
const INLINE_TAGS = new Set(['a', 'abbr', 'b', 'code', 'em', 'font', 'i', 'mark', 's', 'small', 'span', 'strike', 'strong', 'sub', 'sup', 'u']);

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

function attr(tag: string, name: string): string | null {
  const m = tag.match(new RegExp(`\\s${name}="([^"]*)"`, 'i'));
  return m ? decodeEntities(m[1]) : null;
}

/** The section a printed heading stands for, or its nearest printed parent's. */
function headingTarget(num: string, headingIds: Map<string, string[]>): string {
  for (let n = num; n; n = n.includes('.') ? n.slice(0, n.lastIndexOf('.')) : '') {
    const ids = headingIds.get(n);
    if (ids && ids.length) return ids[0];
  }
  return 'context';
}

/**
 * The printed text of a book's print HTML, split into the places an author fixes it: the cover, the
 * revision page, the table of contents, page headers, and each printed heading with what prints
 * under it. Link targets count too (a SET-LINK address prints as a dead link).
 */
export function printedPlaces(html: string, headingIds: Map<string, string[]>): Place[] {
  const places: Place[] = [];
  const header: Place = { target: 'context', where: 'Page header', texts: [] };
  let place: Place = { target: 'context', where: 'Before section 1', texts: [] };
  places.push(header, place);
  // The text run the next piece of text joins, while only formatting tags come between them.
  let run = null as { place: Place; index: number } | null;
  const pushText = (into: Place, part: string, text: string) => {
    const last = run && run.place === into ? into.texts[run.index] : null;
    if (last && last.part === part) last.text += text;
    else {
      into.texts.push({ part, text });
      run = { place: into, index: into.texts.length - 1 };
    }
  };
  const open = (next: Place) => {
    place = next;
    places.push(next);
    run = null;
  };
  let inHeaderDepth = 0;
  let divDepth = 0;
  let heading: { tag: string; text: string } | null = null;
  let cellDepth = 0;
  let captionDepth = 0;
  const TOKEN = /<!--[\s\S]*?-->|<(style|script)\b[\s\S]*?<\/\1\s*>|<\/?[a-z][^>]*>|[^<]+/gi;
  for (const m of html.matchAll(TOKEN)) {
    const tok = m[0];
    if (tok.startsWith('<!--') || m[1]) continue;
    if (tok[0] === '<') {
      const close = tok[1] === '/';
      const name = (tok.match(/^<\/?([a-z0-9]+)/i)?.[1] || '').toLowerCase();
      if (!INLINE_TAGS.has(name)) run = null;
      if (name === 'div' && inHeaderDepth) {
        if (close) {
          divDepth -= 1;
          if (divDepth < inHeaderDepth) inHeaderDepth = 0;
        } else if (!tok.endsWith('/>')) divDepth += 1;
        continue;
      }
      if (name === 'div' && !close && !tok.endsWith('/>')) divDepth += 1;
      else if (name === 'div' && close) divDepth -= 1;
      if (name === 'td' || name === 'th') cellDepth = Math.max(0, cellDepth + (close ? -1 : 1));
      if (name === 'figcaption' || name === 'caption') captionDepth = Math.max(0, captionDepth + (close ? -1 : 1));
      if (close) {
        if (heading && name === heading.tag) {
          place.where = heading.text.replace(/\s+/g, ' ').trim() || place.where;
          heading = null;
        }
        continue;
      }
      const cls = attr(tok, 'class') || '';
      if (name === 'div' && /\bom-page-header\b/.test(cls)) {
        inHeaderDepth = divDepth;
        continue;
      }
      if (/\bom-cover\b/.test(cls)) open({ target: 'cover', where: 'Cover', texts: [] });
      else if (/\bom-revision\b/.test(cls)) open({ target: 'revision', where: 'Revision history', texts: [] });
      else if (/\bom-toc\b/.test(cls)) open({ target: 'toc', where: 'Table of contents', texts: [] });
      else if (/\bom-body\b/.test(cls)) open({ target: 'context', where: 'Before section 1', texts: [] });
      const sec = /^h[1-6]$/.test(name) ? attr(tok, 'data-sec') : null;
      if (sec !== null) {
        open({ target: headingTarget(sec, headingIds), where: sec, texts: [] });
        heading = { tag: name, text: '' };
      }
      const href = name === 'a' ? attr(tok, 'href') : null;
      if (href && !href.startsWith('#')) place.texts.push({ part: 'link', text: href });
      continue;
    }
    const text = decodeEntities(tok);
    if (inHeaderDepth) {
      pushText(header, 'page header', text);
      continue;
    }
    if (heading) heading.text += text;
    const part = heading ? 'title' : place.target === 'toc' ? 'contents line' : cellDepth ? 'table' : captionDepth ? 'caption' : 'text';
    // Whitespace between formatting tags joins the run; on its own it is not text.
    if (!text.trim() && !(run && run.place === place)) continue;
    pushText(place, part, text);
  }
  places.forEach((p) => (p.texts = p.texts.filter((t) => t.text.trim())));
  return places.filter((p) => p.texts.length);
}

/** A hit of a placeholder in a text: the placeholder word and where it starts. */
type Hit = { token: string; index: number };

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function placeholderHits(text: string, abcPhrases: readonly string[]): Hit[] {
  const hits: Hit[] = [];
  for (const m of text.matchAll(PLACEHOLDER_TOKEN)) hits.push({ token: m[0], index: m.index || 0 });
  abcPhrases.forEach((phrase) => {
    const re = new RegExp(`(?<!\\S)${escapeRe(phrase)}(?!\\w)`, 'g');
    for (const m of text.matchAll(re)) hits.push({ token: 'ABC', index: (m.index || 0) + phrase.indexOf('ABC') });
  });
  return hits;
}

function addPlaceholders(findings: CheckFinding[], place: Place, abcPhrases: readonly string[]): void {
  const byToken = new Map<string, { count: number; parts: Set<string>; excerpt: string }>();
  place.texts.forEach(({ part, text }) => {
    const clean = plain(text);
    placeholderHits(clean, abcPhrases).forEach(({ token, index }) => {
      const hit = byToken.get(token) || { count: 0, parts: new Set<string>(), excerpt: excerptAt(clean, index, token.length) };
      hit.count += 1;
      hit.parts.add(part);
      byToken.set(token, hit);
    });
  });
  byToken.forEach((hit, tok) => {
    findings.push({
      kind: 'placeholder',
      blocking: true,
      target: place.target,
      where: place.where,
      token: tok,
      count: hit.count,
      excerpt: hit.excerpt,
      message: `Placeholder "${tok}" ${hit.count === 1 ? 'appears once' : `appears ${hit.count} times`} (${[...hit.parts].join(', ')}). Replace it with the real value.`,
    });
  });
}

function addXrefs(findings: CheckFinding[], place: Place, model: XrefModel): void {
  const seen = new Set<string>();
  place.texts.forEach(({ text }) => {
    for (const m of text.matchAll(XREF_TOKEN)) {
      const id = m[1];
      if (seen.has(id)) continue;
      seen.add(id);
      const r = resolveXref(id, model);
      if (r.state === 'ok') continue;
      findings.push({
        kind: 'xref',
        blocking: true,
        target: place.target,
        where: place.where,
        token: m[0],
        message:
          r.state === 'hidden'
            ? `A cross-reference points to ${r.label}, which is hidden. Show that section or remove the reference.`
            : 'A cross-reference points to a section that was deleted. Remove it or point it at another section.',
      });
    }
  });
}

/**
 * How the author finds an intro: the printed heading it sits under (a parent intro 's1_3' prints
 * under the heading for 'parent:1.3'), else its section number and title. Never the field id.
 */
export function introLabel(
  id: string,
  printed: readonly { target: string; where: string }[],
  parentHeadings: Record<string, string>,
  overrides: Parameters<typeof resolveSectionTitle>[2]
): string {
  const num = id.replace(/^s/, '').replace(/_/g, '.');
  const heads = [id, parentSlotId(num)];
  const shown = printed.find((p) => heads.includes(p.target))?.where;
  if (shown) return shown;
  const title = resolveSectionTitle(id, parentHeadings[num] || '', overrides).trim();
  return `Section ${num}${title ? ` ${title}` : ' introduction'}`;
}

/** True when nothing blocks issuing the book. */
export function checkPasses(findings: readonly CheckFinding[]): boolean {
  return !findings.some((f) => f.blocking);
}

/** Every finding for the stored book; Check passes when none of them is blocking. */
export function checkBook(stored: CheckableBook, opts: CheckOptions = {}): CheckFinding[] {
  const abcPhrases = opts.abcPhrases || [];
  const findings: CheckFinding[] = [];
  const ctx = (stored.ctx && typeof stored.ctx === 'object' ? stored.ctx : {}) as Record<string, unknown>;
  const fields = (stored.fields && typeof stored.fields === 'object' ? stored.fields : {}) as Record<string, unknown>;
  const mediaMap = (stored.mediaMap && typeof stored.mediaMap === 'object' ? stored.mediaMap : {}) as MediaMap;
  const cover = (stored.cover && typeof stored.cover === 'object' ? stored.cover : {}) as Record<string, unknown>;
  const overrides = extractOverrides(stored as unknown as LoadedDraft);
  const customSections = migrateCustoms(stored.customSections);
  const tpl = selectOmTemplate(str(ctx.projectType), {
    wetTemplateId: str(ctx.wetTemplateId) || undefined,
    psTemplateId: str(ctx.psTemplateId) || undefined,
    blankDocument: !!ctx.blankDocument,
    docType: str(ctx.docType),
    documentNumber: str(ctx.documentNumber),
    wspTemplateId: str(ctx.wspTemplateId) || undefined,
    sourceOutline: ctx.sourceOutline,
  });
  const notPrinted = notPrintedCustoms({
    fixed: tpl.fixed,
    hiddenIds: overrides.hidden || [],
    customs: Object.values(customSections || {}).flat(),
    fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, typeof v === 'string' ? v : ''])),
    mediaMap,
  });
  const shownNumbers = displayNumbersHonoringSaved(
    tpl.fixed,
    Object.values(customSections || {}).flat() as CustomSection[],
    overrides.numbers || {},
    overrides.hidden || [],
    tpl.parentHeadings,
    notPrinted
  );
  const shownCustomNum = new Map(shownNumbers.customs.map((s) => [s.id, s.sectionNum]));
  const model: XrefModel = { fixed: tpl.fixed, customSections, overrides, parentHeadings: tpl.parentHeadings, notPrinted };

  REQUIRED_CONTEXT.forEach(([key, label]) => {
    if (!str(ctx[key]).trim()) {
      findings.push({ kind: 'required', blocking: true, target: 'context', where: label, message: `${label} is empty. Fill it in, then Save Draft.` });
    }
  });

  const banner = coverBannerText({ bannerTitle: str(cover.bannerTitle) });
  if (banner.toUpperCase() === DEFAULT_COVER_BANNER) {
    findings.push({
      kind: 'banner',
      blocking: true,
      target: 'cover',
      where: 'Cover',
      token: banner,
      message: `The cover banner still reads "${DEFAULT_COVER_BANNER}". Type the manual's title.`,
    });
  }

  // Job details print on the cover, the table of contents and page headers (through the number).
  REQUIRED_CONTEXT.forEach(([key, label]) => {
    addPlaceholders(findings, { target: 'context', where: label, texts: [{ part: 'job details', text: str(ctx[key]) }] }, abcPhrases);
  });

  // Everything else that prints, read from the print HTML itself.
  const headingIds = new Map<string, string[]>();
  const documentNumber = str(stored.documentNumber) || str(ctx.documentNumber);
  const printedIds = new Set<string>();
  const html = renderLoadedBook({ ...(stored as NonNullable<LoadedBook>), ctx, documentNumber }, { headingIds, printedIds });
  const printed = printedPlaces(html, headingIds);
  printed.forEach((p) => addPlaceholders(findings, p, abcPhrases));

  // Cross-references are read from the saved text, where each still names the section it points to.
  const xrefPlaces: Place[] = [];
  tpl.fixed.forEach(([id, , num, title]) => {
    if (isHidden(id, overrides)) return;
    const shown = (shownNumbers.numberOverrides[id] || '').trim() || num;
    const texts = [{ part: 'text', text: str(fields[id]) }, ...mediaTexts(mediaMap[id])].filter((t) => t.text);
    if (texts.length) xrefPlaces.push({ target: id, where: `${shown} ${resolveSectionTitle(id, title, overrides)}`.trim(), texts });
  });
  // Other text that prints under a heading: parent and major intros.
  const fixedIds = new Set(tpl.fixed.map(([id]) => id));
  const customIds = new Set((Object.values(customSections).flat() as CustomSection[]).map((s) => s.id));
  [...new Set([...Object.keys(fields), ...Object.keys(mediaMap)])].forEach((id) => {
    if (fixedIds.has(id) || customIds.has(id) || !printedIds.has(id) || isHidden(id, overrides)) return;
    const texts = [{ part: 'text', text: str(fields[id]) }, ...mediaTexts(mediaMap[id])].filter((t) => t.text);
    if (texts.length) xrefPlaces.push({ target: id, where: introLabel(id, printed, tpl.parentHeadings, overrides), texts });
  });
  // Every custom section prints, even one listed as hidden (only template sections hide).
  (Object.values(customSections).flat() as CustomSection[]).forEach((s) => {
    const where = s.page
      ? `Full page "${str(s.title).trim() || 'Untitled'}"`
      : s.box
        ? `Text box at ${str(s.insertAfter || s.sectionNum)}`
        : `${str(shownCustomNum.get(s.id) || s.sectionNum)} ${str(s.title)}`.trim();
    const texts = [
      { part: 'title', text: str((s as { titleRich?: unknown }).titleRich) },
      { part: 'text', text: str(s.content) },
      ...mediaTexts(mediaMap[s.id]),
    ].filter((t) => t.text);
    if (texts.length) xrefPlaces.push({ target: s.id, where, texts });
  });
  xrefPlaces.forEach((p) => addXrefs(findings, p, model));
  return findings;
}

/**
 * Things worth a look that never block issuing, listed apart from checkBook's findings. Today: a
 * cover with no system image, which prints a dashed "System image" box.
 */
export function reviewNotes(stored: CheckableBook): CheckFinding[] {
  const cover = (stored.cover && typeof stored.cover === 'object' ? stored.cover : {}) as Record<string, unknown>;
  // Same test the cover print uses (om-front-matter): a usable image, none, or one it can't show.
  if (checkImageSrc(cover.systemImageDataUrl).ok) return [];
  const message = cover.systemImageDataUrl
    ? 'The system image can\'t be shown. The cover prints "Image could not be displayed" until it is replaced.'
    : 'No system image. The cover prints an empty "System image" box until one is added.';
  return [{ kind: 'cover-image', blocking: false, target: 'cover', where: 'Cover', message }];
}

/** Same save: both stamps parse to the same instant. */
export function sameSaveStamp(a: unknown, b: unknown): boolean {
  const ta = Date.parse(str(a));
  const tb = Date.parse(str(b));
  return Number.isFinite(ta) && Number.isFinite(tb) && ta === tb;
}

export const SAVE_FIRST_CODE = 'SAVE_FIRST';
export const SAVE_FIRST_MESSAGE =
  'Save Draft first. Check reads the saved copy of this book, and it is not the copy on this page.';
