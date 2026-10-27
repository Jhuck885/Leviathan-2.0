// Every builder and template combination the O&M builder prints, for builder-print-freeze.test.ts.
// Built only from the template bundles in this repo (stock fields and media from om-defaults, the
// RO Template preset src/lib/om-presets/wet-ro-template.json); no book content from any database.
// Numbers use the 9999997 test job.
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { defaultRevisionRows, emptyCover } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { initialOmFields, initialOmMedia } from '@/lib/om-defaults';
import { loadRoTemplate, roTemplateDraft } from '@/lib/om-ro-template';
import { RO_TEMPLATE_ID } from '@/lib/om-wet-templates';
import { atRevisionDate } from './revision-date';
import { WET_MASTER_KEY, wetMasterCtx } from './wet-master-ctx';

type Args = Parameters<typeof buildOmDocumentHtml>[0];
export type PrintCtx = Args['ctx'];

export type PrintCase = {
  /** Builder (division) and template, as the matrix in the PR names them. */
  builder: string;
  template: string;
  ctx: Record<string, unknown>;
  /** Book content: the stock outline (what a new book opens with) or the RO Template preset. */
  seed: 'stock' | 'ro-preset';
};

const n = (div: string, kind = 'OMM') => `MCI-${div}-9999997-${kind}-REV0`;
const base = (div: string, kind = 'OMM') => ({
  documentNumber: n(div, kind),
  projectType: div,
  projectNumber: '9999997',
  client: 'Test Client',
  description: 'Freeze fixture',
  docType: kind,
});

export const PRINT_CASES: Record<string, PrintCase> = {
  // Pump Systems (Flowtronex).
  'ps-go-by': { builder: 'PS', template: 'ps-go-by', seed: 'stock', ctx: { ...base('PS'), psTemplateId: 'ps-go-by' } },
  'ps-housing-unit': { builder: 'PS', template: 'ps-housing-unit', seed: 'stock', ctx: { ...base('PS'), psTemplateId: 'ps-housing-unit' } },
  'ps-wtp': { builder: 'PS', template: 'ps-wtp', seed: 'stock', ctx: { ...base('PS'), psTemplateId: 'ps-wtp' } },
  'ps-blank': { builder: 'PS', template: 'blank', seed: 'stock', ctx: { ...base('PS'), psTemplateId: 'blank', blankDocument: true } },
  'ps-legacy-ftx-standard-turf-mpc': { builder: 'PS', template: 'ftx-standard-turf-mpc (legacy id)', seed: 'stock', ctx: { ...base('PS'), psTemplateId: 'ftx-standard-turf-mpc' } },
  'ps-legacy-custom-mpc': { builder: 'PS', template: 'custom-mpc (legacy id)', seed: 'stock', ctx: { ...base('PS'), psTemplateId: 'custom-mpc' } },
  'ps-mnt': { builder: 'PS', template: 'MNT doc kind', seed: 'stock', ctx: { ...base('PS', 'MNT'), psTemplateId: 'ps-go-by' } },
  // WET (TRT).
  'trt-plh-goby': { builder: 'WET/TRT', template: 'plh-goby', seed: 'stock', ctx: { ...base('TRT'), wetTemplateId: 'plh-goby' } },
  'trt-ro-stock': { builder: 'WET/TRT', template: `${RO_TEMPLATE_ID} (stock outline)`, seed: 'stock', ctx: { ...base('TRT'), wetTemplateId: RO_TEMPLATE_ID } },
  'trt-ro-preset': { builder: 'WET/TRT', template: `${RO_TEMPLATE_ID} (RO Template preset seed)`, seed: 'ro-preset', ctx: { ...base('TRT'), wetTemplateId: RO_TEMPLATE_ID } },
  'trt-mmf-filter-maint': { builder: 'WET/TRT', template: 'mmf-filter-maint', seed: 'stock', ctx: { ...base('TRT'), wetTemplateId: 'mmf-filter-maint' } },
  'trt-mnt': { builder: 'WET/TRT', template: 'MNT doc kind', seed: 'stock', ctx: { ...base('TRT', 'MNT'), wetTemplateId: 'mmf-filter-maint' } },
  'trt-blank': { builder: 'WET/TRT', template: 'blank', seed: 'stock', ctx: { ...base('TRT'), wetTemplateId: 'blank', blankDocument: true } },
  // Control Panels (VMS).
  'cp-vms-omm': { builder: 'CP', template: 'cp-vms-omm', seed: 'stock', ctx: { ...base('CP'), psTemplateId: 'cp-vms-omm' } },
  'cp-blank': { builder: 'CP', template: 'blank', seed: 'stock', ctx: { ...base('CP'), psTemplateId: 'blank', blankDocument: true } },
  'cp-mnt': { builder: 'CP', template: 'MNT doc kind', seed: 'stock', ctx: { ...base('CP', 'MNT') } },
  // FloBoy and Engineering.
  'fb-omm': { builder: 'FB', template: 'default OMM', seed: 'stock', ctx: { ...base('FB') } },
  'fb-blank': { builder: 'FB', template: 'blank', seed: 'stock', ctx: { ...base('FB'), blankDocument: true } },
  'eng-omm': { builder: 'ENG', template: 'default OMM', seed: 'stock', ctx: { ...base('ENG') } },
  // Written Specs.
  'wsp-ps-endurance': { builder: 'WSP (PS)', template: 'wsp-endurance', seed: 'stock', ctx: { ...base('PS', 'WSP'), wspTemplateId: 'wsp-endurance' } },
  'wsp-ps-blank': { builder: 'WSP (PS)', template: 'wsp-blank', seed: 'stock', ctx: { ...base('PS', 'WSP'), wspTemplateId: 'wsp-blank' } },
  'wsp-trt-blank': { builder: 'WSP (TRT)', template: 'wsp-trt-blank', seed: 'stock', ctx: { ...base('TRT', 'WSP'), wspTemplateId: 'wsp-trt-blank' } },
  'wsp-trt-default': { builder: 'WSP (TRT)', template: 'default', seed: 'stock', ctx: { ...base('TRT', 'WSP') } },
  'wsp-cp': { builder: 'WSP (CP)', template: 'default (introduction only)', seed: 'stock', ctx: { ...base('CP', 'WSP') } },
  'wsp-fb': { builder: 'WSP (FB)', template: 'default (introduction only)', seed: 'stock', ctx: { ...base('FB', 'WSP') } },
  // Product Change Notice.
  // A register PCN number (PCN-<n>): the stock fields and media are PCN's, but on main the
  // template lookup reads the kind from the number (OMM) before docType, so the outline is PS go-by.
  pcn: { builder: 'PCN', template: 'PCN-<n> number', seed: 'stock', ctx: { documentNumber: 'PCN-9999997', projectType: 'PS', projectNumber: '9999997', client: 'Test Client', description: 'Freeze fixture', docType: 'PCN' } },
  // The PCN kind in the number's REV slot: the only way the PCN outline (pcnTemplate) prints today.
  'pcn-template': { builder: 'PCN', template: 'pcnTemplate (PCN in the REV slot)', seed: 'stock', ctx: { ...base('ENG', 'PCN') } },
  // Unnumbered books: the listed WET master (typed PS, no WET marker, branded WET by key) with a
  // synthetic body, and an unnumbered book with only a WET outline id.
  'wet-master-stock': { builder: 'WET master (unnumbered)', template: 'saved ctx: PS ps-go-by, stock outline', seed: 'stock', ctx: wetMasterCtx() },
  'wet-master-ro-preset': { builder: 'WET master (unnumbered)', template: 'saved ctx: PS ps-go-by, RO Template preset body', seed: 'ro-preset', ctx: wetMasterCtx() },
  'unnumbered-wet-outline': { builder: 'Unnumbered (no division)', template: 'plh-goby, no projectType', seed: 'stock', ctx: { documentNumber: 'UNNUMBERED-freezefixture00000001', projectType: '', docType: 'OMM', wetTemplateId: 'plh-goby' } },
};

export { WET_MASTER_KEY };

export type PrintBook = Omit<Args, 'ctx'> & { ctx: PrintCtx };

/** The book the builder prints for a case: what buildPreviewHTML hands buildOmDocumentHtml. */
export async function printBook(c: PrintCase): Promise<PrintBook> {
  const ctx = c.ctx as PrintCtx & Record<string, unknown>;
  const tpl = getOmTemplate(String(ctx.projectType || ''), {
    wetTemplateId: ctx.wetTemplateId as string | undefined,
    psTemplateId: ctx.psTemplateId as string | undefined,
    documentNumber: ctx.documentNumber as string | undefined,
    docType: ctx.docType as string | undefined,
    wspTemplateId: ctx.wspTemplateId as string | undefined,
    blankDocument: ctx.blankDocument as boolean | undefined,
  } as never);
  if (c.seed === 'ro-preset') {
    const snap = await loadRoTemplate();
    const d = roTemplateDraft(String(ctx.documentNumber), ctx, snap) as Record<string, unknown>;
    // The master keeps its saved ctx (the preset body only); a new RO book takes the draft ctx.
    const bookCtx = (ctx.documentNumber === WET_MASTER_KEY ? ctx : d.ctx) as PrintCtx;
    return {
      ctx: bookCtx,
      cover: { ...emptyCover(), ...(d.cover as object) } as Args['cover'],
      revisionRows: atRevisionDate(() => defaultRevisionRows(bookCtx)),
      fields: d.fields as Args['fields'],
      fixed: tpl.fixed,
      customSections: d.customSections as Args['customSections'],
      mediaMap: d.mediaMap as Args['mediaMap'],
      sectionOverrides: { ...emptySectionOverrides(), ...(d.sectionOverrides as object) } as Args['sectionOverrides'],
    };
  }
  return {
    ctx,
    cover: emptyCover(),
    revisionRows: atRevisionDate(() => defaultRevisionRows(ctx)),
    fields: initialOmFields(ctx as never),
    fixed: tpl.fixed,
    customSections: {},
    mediaMap: initialOmMedia(
      String(ctx.projectType || ''),
      null,
      Boolean(ctx.blankDocument),
      ctx.psTemplateId as string | undefined,
      ctx.wetTemplateId as string | undefined,
      ctx.docType as string | undefined,
      ctx.documentNumber as string | undefined
    ),
    sectionOverrides: emptySectionOverrides(),
  };
}
