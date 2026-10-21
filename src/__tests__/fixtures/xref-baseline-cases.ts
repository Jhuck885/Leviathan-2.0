// Manuals with no {xref:} tokens. Their export HTML must stay byte-identical to main
// (see om-xref.test.ts); the hashes there were taken from main.
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { atRevisionDate } from './revision-date';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { displayLineHtml, EDITOR_LINK_COLOR, formatRichText } from '@/lib/om-rich-text';

type Opts = Parameters<typeof buildOmDocumentHtml>[0];
type Ctx = Opts['ctx'];

export const RICH_SAMPLES: string[] = [
  'Plain text with s3_1 and s4_1 underscores _like this_ and *stars*',
  '{b}Bold{/b} {i}italic{/i} {u}under{/u} {color:#C41230}red{/color} {size:18}big{/size}',
  'See [the site](https://example.com/a_b) and https://example.com/x_y_z. Mail [us](mailto:a@b.co)',
  '{xref:} {xref:bad id} {xref:' + 'a'.repeat(65) + '} {XREF:s3} {xref s3} xref:s3',
  '<!--om-xref:s3--> <!--om-xh:0--> \u{E000}0\u{E001} &amp; "quotes" <b>tags</b>',
  '\u2022 Bullet line\n  1. Numbered {b}item{/b}\n\n{align:center}Centered',
  'Arrow \u2192 degree \u00B0 micron \u00B5m check \u2713',
];

function ctxOf(c: Partial<Ctx>): Ctx {
  return {
    documentNumber: 'MCI-PS-9999997-OMM-REV0',
    projectType: 'PS',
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

export function baselineCases(): Record<string, string> {
  const ps = ctxOf({ psTemplateId: 'ps-go-by' });
  const trt = ctxOf({ documentNumber: 'MCI-TRT-9999997-OMM-REV0', projectType: 'TRT', wetTemplateId: 'plh-goby' });
  const wspCtx = ctxOf({ documentNumber: 'MCI-PS-9999997-WSP-REV0', docType: 'WSP' });
  const fields: Record<string, string> = {};
  RICH_SAMPLES.forEach((t, i) => {
    fields[['s1_1', 's1_3_1', 's3', 's3_1', 's4_2', 's5_1', 's1_7_1'][i]] = t;
  });
  const media = {
    s3_1: { images: [], tables: [], alerts: [], textBoxes: [{ id: 'tb1', content: RICH_SAMPLES[2], align: 'left' as const, border: true }] },
  };
  return {
    psStock: build(ps, {}),
    psRich: build(ps, {
      fields,
      mediaMap: media,
      customSections: {
        3: [
          { id: 'c100', sectionNum: '3.6', title: 'Custom Six', content: RICH_SAMPLES[0], level: 2 },
          { id: 'c101', sectionNum: '3.6.1', title: 'Custom Six One', content: RICH_SAMPLES[1], level: 3 },
        ],
        0: [{ id: 'pg1', sectionNum: '', title: 'Solo', content: RICH_SAMPLES[5], level: 2, page: true, insertAfter: '2' }],
      },
      sectionOverrides: {
        ...emptySectionOverrides(),
        hidden: ['s2_3', 's4_1'],
        numbers: { s3_2: '3.2' },
        titles: { s3_1: 'Start-Up Renamed' },
      },
    }),
    trtStock: build(trt, {}),
    trtCustom11OverHidden11: build(trt, {
      fields: { s1_1: RICH_SAMPLES[3], s2: RICH_SAMPLES[4] },
      customSections: { 11: [{ id: 'c11', sectionNum: '11', title: 'Custom Eleven', content: RICH_SAMPLES[6], level: 1 }] },
      sectionOverrides: { ...emptySectionOverrides(), hidden: ['s11'] },
    }),
    wsp: build(wspCtx, { fields: { s1_1: RICH_SAMPLES[2] } }),
    richFormat: RICH_SAMPLES.map((t) => formatRichText(t, { linkColor: '#00468B' })).join('\n'),
    // The editor's link colour is a CSS variable whose fallback is main's #00468B; compare in main's colour.
    richDisplay: RICH_SAMPLES.map((t) => displayLineHtml(t)).join('\n').split(EDITOR_LINK_COLOR).join('#00468B'),
  };
}
