/** The builder's Preview / Generate PDF HTML for a loaded book (OmBuilder buildPreviewHTML), for the open check. */
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { getOmTemplate } from '@/lib/om-template';
import { defaultRevisionRows } from '@/lib/om-front-matter';
import type { LoadedBook } from './open-check';

type Opts = Parameters<typeof buildOmDocumentHtml>[0];

export function renderLoadedBook(book: NonNullable<LoadedBook>): string {
  const ctx = book.ctx as unknown as Opts['ctx'];
  const tpl = getOmTemplate(ctx.projectType, {
    wetTemplateId: ctx.wetTemplateId,
    psTemplateId: ctx.psTemplateId,
    blankDocument: ctx.blankDocument,
    docType: ctx.docType,
    documentNumber: ctx.documentNumber,
    wspTemplateId: ctx.wspTemplateId,
  });
  const rows = Array.isArray(book.revisionRows) ? (book.revisionRows as Opts['revisionRows']) : [];
  return buildOmDocumentHtml({
    ctx,
    cover: (book.cover || {}) as Opts['cover'],
    revisionRows: rows.length ? rows : defaultRevisionRows(ctx, typeof book.createdAt === 'string' ? book.createdAt : undefined),
    fields: (book.fields || {}) as Opts['fields'],
    fixed: tpl.fixed,
    customSections: (book.customSections || {}) as Opts['customSections'],
    mediaMap: (book.mediaMap || {}) as Opts['mediaMap'],
    sectionOverrides: book.sectionOverrides as Opts['sectionOverrides'],
  });
}
