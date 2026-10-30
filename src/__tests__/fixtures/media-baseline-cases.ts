// Manuals that carry sections with alerts, tables, figures and text boxes. Their export HTML must
// stay byte-identical to main for manuals that do not use a newer media option; the hashes in the
// tests that import this file were taken from main 99c0c39.
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { atRevisionDate } from './revision-date';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import type { MediaMap } from '@/lib/om-media';

type Opts = Parameters<typeof buildOmDocumentHtml>[0];
type Ctx = Opts['ctx'];

const IMG = 'data:image/png;base64,' + 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function ctxOf(c: Partial<Ctx>): Ctx {
  return {
    documentNumber: 'MCI-TRT-9999997-OMM-REV0',
    projectType: 'TRT',
    projectNumber: '9999997',
    client: 'E2E',
    description: 'TEST',
    docType: 'OMM',
    docTypeName: 'O&M Manual',
    revision: '0',
    revisionLabel: 'REV0',
    ...c,
  } as Ctx;
}

function build(ctx: Ctx, patch: Partial<Opts>): string {
  const tpl = getOmTemplate(ctx.projectType, {
    wetTemplateId: ctx.wetTemplateId,
    psTemplateId: ctx.psTemplateId,
    documentNumber: ctx.documentNumber,
    docType: ctx.docType,
    blankDocument: ctx.blankDocument,
  });
  return atRevisionDate(() =>
    buildOmDocumentHtml({
      ctx,
      cover: emptyCover(),
      revisionRows: defaultRevisionRows(ctx),
      fields: {},
      fixed: tpl.fixed,
      customSections: {},
      mediaMap: {},
      sectionOverrides: emptySectionOverrides(),
      ...patch,
    })
  );
}

/** A section with every block kind, in a stored order that differs from the added order. */
export function richSectionMedia(): MediaMap[string] {
  return {
    images: [
      { id: 'im1', dataUrl: IMG, caption: 'Before figure', placement: 'before', widthPercent: 50 },
      { id: 'im2', dataUrl: IMG, caption: 'After figure', placement: 'after', widthPercent: 40 },
    ],
    tables: [
      { id: 't1', title: 'Grid table', headers: ['A', 'B'], rows: [['1', '2'], ['3', '4']], colWidths: [50, 50], variant: 'grid' },
      { id: 't2', title: '', headers: ['K', 'V'], rows: [['Key', 'Value']], colWidths: [40, 60], variant: 'info' },
      { id: 't3', title: '', headers: ['Attachment', 'Included'], rows: [['A-1', 'X']], colWidths: [80, 20], variant: 'toc' },
    ],
    alerts: [
      { id: 'a1', type: 'WARNING', message: 'Warning text' },
      { id: 'a2', type: 'NOTE', message: 'Note text' },
    ],
    blockOrder: [
      { kind: 'table', id: 't1' },
      { kind: 'alert', id: 'a2' },
      { kind: 'image', id: 'im1' },
      { kind: 'alert', id: 'a1' },
      { kind: 'table', id: 't2' },
      { kind: 'image', id: 'im2' },
      { kind: 'table', id: 't3' },
    ],
    imagesJoined: true,
    textBoxes: [
      { id: 'tb1', content: 'Boxed text', align: 'left', border: true },
      { id: 'tb2', content: 'Plain text', align: 'center', border: false, widthPct: 80 },
    ],
    bodyAlign: 'justify',
  } as MediaMap[string];
}

export function mediaBaselineCases(): Record<string, string> {
  const goBy = ctxOf({ wetTemplateId: 'plh-goby' });
  const blank = ctxOf({ documentNumber: 'UNNUMBERED-aaaaaaaaaaaaaaaaaaaa', wetTemplateId: 'blank', blankDocument: true, manualStatus: 'Master' } as Partial<Ctx>);
  const customs = {
    1: [
      { id: 'c1', sectionNum: '1.1', title: 'Intro', content: 'Body one', level: 2 },
      { id: 'c2', sectionNum: '1.2', title: 'Scope', content: 'Body two\nsecond line', level: 2, insertAfter: '1.1' },
    ],
    2: [{ id: 'c3', sectionNum: '2', title: 'Safety', content: 'Major body', level: 1, insertAfter: '1.2' }],
    0: [{ id: 'pg1', sectionNum: '0', title: 'Solo', content: 'Page body', level: 1, page: true, insertAfter: '1' }],
  };
  return {
    trtGoByMedia: build(goBy, {
      fields: { s1_3: 'Safety body', s1_3_1: 'Sub body', s3_1: 'Start up' },
      mediaMap: { s1_3_1: richSectionMedia(), s3_1: { images: [], tables: [], alerts: [{ id: 'a9', type: 'DANGER', message: 'Danger' }] } },
      sectionOverrides: {
        ...emptySectionOverrides(),
        safetyLegend: { items: { NOTE: { label: 'Note label' }, CAUTION: { definition: 'Edited caution' } }, order: ['NOTE', 'DANGER', 'WARNING', 'CAUTION'] },
      } as Opts['sectionOverrides'],
    }),
    trtBlankMedia: build(blank, {
      customSections: customs as Opts['customSections'],
      mediaMap: {
        c1: richSectionMedia(),
        c2: { images: [], tables: [], alerts: [{ id: 'a5', type: 'CAUTION', message: 'Caution' }], textBoxes: [{ id: 'x1', content: 'Only box', align: 'left', border: false }] },
        pg1: {
          images: [{ id: 'pi', dataUrl: IMG, caption: 'Page figure', placement: 'after', widthPercent: 60 }],
          tables: [{ id: 'pt', title: 'Page table', headers: ['A'], rows: [['1']], colWidths: [100], variant: 'grid' }],
          alerts: [{ id: 'pa', type: 'ATTENTION', message: 'Page notice' }],
          textBoxes: [{ id: 'pb', content: 'Page box', align: 'left', border: true }],
          pageFlow: [
            { kind: 'table', id: 'pt' },
            { kind: 'box', id: 'pb' },
            { kind: 'body', id: 'body' },
            { kind: 'image', id: 'pi' },
          ],
        },
      } as MediaMap,
    }),
  };
}
