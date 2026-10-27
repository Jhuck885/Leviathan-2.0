/**
 * Check (gate step 4): what a saved book still needs before it can be issued. Pure and shared, so
 * the server route and tests run the same rules. Zero findings = pass.
 *
 * It reads only what prints: fixed sections that are not hidden, custom sections, the text in their
 * tables, captions, alerts, HMI plates and text boxes, and the cover.
 */
import { DEFAULT_COVER_BANNER, coverBannerText } from './om-cover-banner';
import { extractOverrides, migrateCustoms, type LoadedDraft } from './om-builder-model';
import { isHidden, resolveSectionTitle } from './om-section-overrides';
import { selectOmTemplate } from './om-template-select';
import { resolveXref, type XrefModel } from './om-xref';
import { XREF_TOKEN } from './om-rich-text';
import { sectionTextBoxes, type MediaMap, type SectionMedia } from './om-media';
import type { CustomSection } from '@/components/OmSectionInsert';

/** Placeholder text a template leaves for the author to replace. */
export const PLACEHOLDER_TOKEN = /\bX{2,3}\b|XYZ|\bABC\b|SET-LINK/g;

/** Job details every issued book needs (ctx key, label). */
export const REQUIRED_CONTEXT: readonly (readonly [string, string])[] = [
  ['client', 'Client'],
  ['description', 'Description'],
  ['projectNumber', 'Project number'],
];

export type CheckFindingKind = 'required' | 'banner' | 'placeholder' | 'xref';

export type CheckFinding = {
  kind: CheckFindingKind;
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
      (Array.isArray(row) ? row : []).forEach((c) => out.push({ part: 'table', text: str(c) }))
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

/** Cover strings that print (pictures are skipped). */
function coverTexts(cover: Record<string, unknown> | null | undefined): string[] {
  const out: string[] = [];
  const walk = (v: unknown, key: string) => {
    if (typeof v === 'string') {
      if (!/dataurl$/i.test(key) && !v.startsWith('data:')) out.push(v);
    } else if (Array.isArray(v)) v.forEach((x) => walk(x, key));
    else if (v && typeof v === 'object') Object.entries(v as Record<string, unknown>).forEach(([k, x]) => walk(x, k));
  };
  walk(cover || {}, '');
  return out;
}

type Place = { target: string; where: string; texts: { part: string; text: string }[] };

function addPlaceholders(findings: CheckFinding[], place: Place): void {
  const byToken = new Map<string, { count: number; parts: Set<string>; excerpt: string }>();
  place.texts.forEach(({ part, text }) => {
    const clean = plain(text);
    for (const m of clean.matchAll(PLACEHOLDER_TOKEN)) {
      const tok = m[0];
      const hit = byToken.get(tok) || { count: 0, parts: new Set<string>(), excerpt: excerptAt(clean, m.index || 0, tok.length) };
      hit.count += 1;
      hit.parts.add(part);
      byToken.set(tok, hit);
    }
  });
  byToken.forEach((hit, tok) => {
    findings.push({
      kind: 'placeholder',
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

/** Every finding that blocks issuing the stored book; an empty list means it passes. */
export function checkBook(stored: CheckableBook): CheckFinding[] {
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
  });
  const model: XrefModel = { fixed: tpl.fixed, customSections, overrides, parentHeadings: tpl.parentHeadings };

  REQUIRED_CONTEXT.forEach(([key, label]) => {
    if (!str(ctx[key]).trim()) {
      findings.push({ kind: 'required', target: 'context', where: label, message: `${label} is empty. Fill it in, then Save Draft.` });
    }
  });

  const banner = coverBannerText({ bannerTitle: str(cover.bannerTitle) });
  if (banner.toUpperCase() === DEFAULT_COVER_BANNER) {
    findings.push({
      kind: 'banner',
      target: 'cover',
      where: 'Cover',
      token: banner,
      message: `The cover banner still reads "${DEFAULT_COVER_BANNER}". Type the manual's title.`,
    });
  }

  const places: Place[] = [{ target: 'cover', where: 'Cover', texts: coverTexts(cover).map((text) => ({ part: 'cover', text })) }];

  tpl.fixed.forEach(([id, , num, title]) => {
    if (isHidden(id, overrides)) return;
    const shown = (overrides.numbers?.[id] || '').trim() || num;
    const texts = [{ part: 'text', text: str(fields[id]) }, ...mediaTexts(mediaMap[id])].filter((t) => t.text);
    if (texts.length) places.push({ target: id, where: `${shown} ${resolveSectionTitle(id, title, overrides)}`.trim(), texts });
  });

  (Object.values(customSections).flat() as CustomSection[]).forEach((s) => {
    if (isHidden(s.id, overrides)) return;
    const where = s.page
      ? `Full page "${str(s.title).trim() || 'Untitled'}"`
      : s.box
        ? `Text box at ${str(s.insertAfter || s.sectionNum)}`
        : `${str(s.sectionNum)} ${str(s.title)}`.trim();
    const texts = [
      { part: 'title', text: str(s.title) },
      { part: 'title', text: str((s as { titleRich?: unknown }).titleRich) },
      { part: 'text', text: str(s.content) },
      ...mediaTexts(mediaMap[s.id]),
    ].filter((t) => t.text);
    if (texts.length) places.push({ target: s.id, where, texts });
  });

  places.forEach((p) => {
    addPlaceholders(findings, p);
    addXrefs(findings, p, model);
  });
  return findings;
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
