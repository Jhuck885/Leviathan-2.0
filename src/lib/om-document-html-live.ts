import { buildOmDocumentHtml, type OmDocContext, type CustomSec } from './om-document-html';
import { getOmTemplate, type FixedSection } from './om-template';
import {
  buildEffectiveToc,
  emptySectionOverrides,
  type SectionOverrides,
} from './om-section-overrides';
import type { MediaMap } from './om-media';
import type { OmCoverData, RevisionRow } from './om-front-matter';
import { bindLiveTocPages } from './om-toc-bind';
import type { TocEntry } from './om-template';
import { keepFieldText } from './om-rich-text';

function rewriteTocPagesInHtml(html: string, entries: TocEntry[]): string {
  let i = 0;
  return html.replace(/<span class="toc-page"([^>]*)>([^<]*)<\/span>/g, (full, attrs, cur) => {
    const e = entries[i++];
    if (!e) return full;
    const existing = String(cur || '').trim();
    if (existing === 'X') return full;
    const next = e.page && e.page > 0 ? String(e.page) : existing;
    return `<span class="toc-page"${attrs}>${next}</span>`;
  });
}

export function buildOmDocumentHtmlLive(opts: {
  ctx: OmDocContext;
  cover: OmCoverData;
  revisionRows: RevisionRow[];
  fields: Record<string, string>;
  fixed: FixedSection[];
  customSections: Record<number, CustomSec[]>;
  mediaMap: MediaMap;
  sectionOverrides?: SectionOverrides;
}): string {
  const html = buildOmDocumentHtml(opts);
  const tpl = getOmTemplate(opts.ctx.projectType, { wetTemplateId: opts.ctx.wetTemplateId });
  const overrides = opts.sectionOverrides || emptySectionOverrides();
  const raw = buildEffectiveToc(
    tpl.officialToc,
    opts.fixed?.length ? opts.fixed : tpl.fixed,
    overrides,
    opts.customSections || {},
    tpl.isPackMajor
  );
  const stamped = bindLiveTocPages({
    entries: raw,
    isPackMajor: tpl.isPackMajor,
    fixed: opts.fixed?.length ? opts.fixed : tpl.fixed,
    fields: opts.fields || {},
    mediaMap: opts.mediaMap || {},
    customSections: opts.customSections || {},
    getVal: (id) => keepFieldText(opts.fields?.[id] || ''),
  });
  return rewriteTocPagesInHtml(html, stamped);
}
