// Shown section numbers on the three surfaces a reader sees: the editor canvas (jsdom), the TOC and the print body,
// plus a position check that says which numbers do not follow their actual parent and place.
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { OmBuilderCanvas } from '@/components/OmBuilderCanvas';
import { emptyCover } from '@/lib/om-front-matter';
import { builderStateForBook, renderLoadedBook } from '@/lib/drafts-import/open-render';
import { getOmTemplate } from '@/lib/om-template';

export type Heading = { num: string; title: string; id?: string };
export type PositionError = { title: string; shown: string; expected: string; note: string };
export type SavedBook = {
  id?: string;
  documentNumber: string;
  ctx: Record<string, unknown> & { sectionOverrides?: unknown };
  fields?: Record<string, string>;
  customSections?: Record<string, unknown>;
  mediaMap?: Record<string, unknown>;
  sectionOverrides?: unknown;
  cover?: unknown;
  revisionRows?: unknown;
};

const strip = (s: string) =>
  s.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&[a-z#0-9]+;/g, ' ').replace(/\s+/g, ' ').trim();
const parts = (n: string) => n.replace(/\.0$/, '').split('.').filter(Boolean);

/** The book as the open path loads it. */
export function loadedBook(d: SavedBook) {
  return {
    ctx: d.ctx,
    fields: d.fields ?? {},
    customSections: d.customSections ?? {},
    mediaMap: d.mediaMap ?? {},
    cover: d.cover,
    revisionRows: d.revisionRows,
    sectionOverrides: d.ctx?.sectionOverrides ?? d.sectionOverrides,
    documentNumber: d.documentNumber,
  };
}

export function printHtml(d: SavedBook): string {
  return renderLoadedBook(loadedBook(d) as never);
}

/** The number each printed section prints under, by section id. */
export function printedNumbers(d: SavedBook): Map<string, string> {
  const headingIds = new Map<string, string[]>();
  renderLoadedBook(loadedBook(d) as never, { headingIds });
  const out = new Map<string, string>();
  headingIds.forEach((ids, num) => ids.forEach((id) => out.set(id, num.replace(/\.0$/, ''))));
  return out;
}

/** Print body headings, in print order. */
export function printHeadings(html: string): Heading[] {
  const out: Heading[] = [];
  const re = /class="(?:om-major-heading|om-sub-heading)[^"]*"[^>]*>([\s\S]*?)<\/h[1-4]>/gi;
  let m;
  while ((m = re.exec(html))) {
    const hit = /Section\s+(\d+(?:\.\d+)*)\s+(.*)$/i.exec(strip(m[1]));
    if (hit) out.push({ num: hit[1].replace(/\.0$/, ''), title: hit[2] });
  }
  return out;
}

/** Printed Table of Contents lines, in order. */
export function tocHeadings(html: string): Heading[] {
  const out: Heading[] = [];
  const re = /class="toc-num"[^>]*>([\s\S]*?)<\/[^>]+>[\s\S]*?class="toc-title"[^>]*>([\s\S]*?)<\/[^>]+>/gi;
  let m;
  while ((m = re.exec(html))) out.push({ num: strip(m[1]).replace(/\.0$/, ''), title: strip(m[2]) });
  return out;
}

/** Major bars, gray subgroup bars and section cards on the builder canvas, every major and group open, in paint order. */
export async function editorHeadings(d: SavedBook): Promise<Heading[]> {
  return withCanvas(d, (host) => collectEditorHeadings(host));
}

/** Renders the builder canvas for a saved book (every major and group open), runs `read` on it, and unmounts. */
export async function withCanvas<T>(d: SavedBook, read: (host: HTMLElement) => T): Promise<T> {
  const st = builderStateForBook(loadedBook(d) as never, d.documentNumber);
  const ctx = st.ctx as unknown as Record<string, unknown>;
  const tpl = getOmTemplate(String(ctx.projectType), ctx as never);
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  const noop = () => {};
  const props = {
    ctx, fields: { ...tpl.emptyFieldMap(), ...st.fields }, setField: noop,
    customSections: st.customSections, setCustomSections: noop,
    mediaMap: d.mediaMap ?? {}, onMediaChange: noop, cover: emptyCover(), setCover: noop, revisionRows: [], setRevisionRows: noop,
    sectionOverrides: st.sectionOverrides, setSectionOverrides: noop, setCtx: noop,
    handleDocumentNumberChange: noop, handleAddSection: noop, handleDeleteCustom: noop, handleMoveCustom: noop, canMove: () => false,
    extraMajors: [], openMajors: new Proxy({}, { get: () => true }), openSubs: new Proxy({}, { get: () => true }),
    setOpenMajors: noop, setOpenSubs: noop, toggleMajor: noop, toggleSub: noop, hideIds: noop, renameSection: noop, deleteSection: noop,
    showPreview: false, previewRef: { current: null }, buildPreviewHTML: () => '', generatePreview: noop, generatePdf: noop, saveDraft: noop,
    saveBusy: false, pdfBusy: false, draftStatus: '',
  };
  await act(async () => root.render(createElement(OmBuilderCanvas as never, props as never)));
  try {
    return read(host);
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
}

function collectEditorHeadings(host: HTMLElement): Heading[] {
  const out: Heading[] = [];
  host.querySelectorAll('[data-om-major-bar], [data-om-sub-bar], [data-om-section]').forEach((el) => {
    const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (el.hasAttribute('data-om-sub-bar')) {
      // "2.1 System Components"; a range bar ("2.1 – 2.6 Installation") names no single heading.
      const hit = /^(\d+(?:\.\d+)*)\s+(?![–—−-])([^▾▸]*)/.exec(text);
      if (hit && hit[1].replace(/\.0$/, '').includes('.')) out.push({ num: hit[1].replace(/\.0$/, ''), title: hit[2].trim(), id: 'bar:' + el.getAttribute('data-om-sub-bar') });
      return;
    }
    const id = el.getAttribute('data-om-bar-for') || el.getAttribute('data-om-section') || '';
    // The badge is the row's first mono label ("SECTION 3.0" on a major, "3.2.1" on a card); the title follows it.
    const badge = el.querySelector('.font-mono');
    const label = (badge?.textContent || '').replace(/\s+/g, ' ').trim();
    const hit = /^(?:SECTION\s+)?(\d+(?:\.\d+)*)$/.exec(label);
    if (!hit) return;
    const after = text.slice(text.indexOf(label) + label.length).replace(/^\s*—\s*/, '');
    out.push({ num: hit[1].replace(/\.0$/, ''), title: after.split('↑')[0].trim(), id });
  });
  // A major's body row repeats its bar, and a group's first card repeats its gray bar: keep one of each.
  return out.filter((h, i) => {
    const prev = out[i - 1];
    const barThenCard = !!prev && (prev.id?.startsWith('bar:') || prev.id === h.id);
    return !prev || h.num !== prev.num || !barThenCard;
  });
}

/**
 * Numbers that do not follow their position: a heading whose prefix is not the heading one level up before it, or a
 * sibling number that skips or repeats. Every heading starts a fresh list of children.
 */
export function positionErrors(rows: Heading[]): PositionError[] {
  const out: PositionError[] = [];
  const lastAt: string[] = [];
  const lastSib = new Map<string, number>();
  for (const r of rows) {
    const p = parts(r.num);
    const d = p.length;
    if (!d) continue;
    if (d > 1) {
      let k = d - 1;
      while (k >= 1 && !lastAt[k]) k--;
      const parent = k >= 1 ? lastAt[k] : '';
      if (parent && parent !== p.slice(0, k).join('.')) {
        out.push({ title: r.title, shown: r.num, expected: parent + '.' + p.slice(k).join('.'), note: `parent by position is ${parent}` });
      }
    }
    const key = p.slice(0, -1).join('.') + '|' + d;
    const prev = lastSib.get(key) ?? 0;
    const last = parseInt(p[d - 1], 10);
    if (!Number.isNaN(last) && last !== prev + 1) {
      out.push({ title: r.title, shown: r.num, expected: [...p.slice(0, -1), String(prev + 1)].join('.'), note: `sibling gap after ${prev}` });
    }
    lastSib.set(key, last);
    // Children of this heading (and of anything deeper) start over.
    for (const k of [...lastSib.keys()]) if (+k.split('|')[1] > d) lastSib.delete(k);
    lastAt[d] = p.join('.');
    lastAt.length = d + 1;
  }
  return out;
}
