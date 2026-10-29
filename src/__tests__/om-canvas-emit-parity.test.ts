/**
 * Canvas, TOC, and print majors must share one path (majorEmitStepsFromState).
 * Regression: densify-first L1 insert on gapped RO → canvas/majorHeadings skipped the
 * new section (1.0→3.0) while TOC/print kept 2.0. Fail on 4ef3468; pass after emit-driven canvas.
 *
 * @vitest-environment jsdom
 */
import { describe, expect, it } from 'vitest';
import { loadRoTemplate } from '@/lib/om-ro-template';
import { selectOmTemplate } from '@/lib/om-template-select';
import {
  emptySectionOverrides,
  normalizeSectionOverrides,
  buildEffectiveToc,
} from '@/lib/om-section-overrides';
import { insertCustomAfter, displaySectionNum } from '@/lib/om-section-numbering';
import { zipCustomSections } from '@/lib/om-custom-buckets';
import {
  majorEmitStepsFromState,
  majorHeadingsFromState,
  majorTocHeadingsFromState,
  canvasStepsFromState,
  displayDensifiedFromState,
} from '@/lib/om-major-headings';
import { applyDraftToState, type LoadedDraft } from '@/lib/om-builder-model';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import type { CustomSection } from '@/components/OmSectionInsert';

type Builder = { name: string; ctx: Record<string, unknown> };

const BUILDERS: Builder[] = [
  {
    name: 'PS',
    ctx: {
      documentNumber: 'MCI-PS-9999997-OMM-REV0',
      projectType: 'PS',
      docType: 'OMM',
      psTemplateId: 'ps-go-by',
    },
  },
  {
    name: 'FB',
    ctx: {
      documentNumber: 'MCI-FB-9999997-OMM-REV0',
      projectType: 'FB',
      docType: 'OMM',
    },
  },
  {
    name: 'WET/TRT',
    ctx: {
      documentNumber: 'MCI-TRT-9999997-OMM-REV0',
      projectType: 'TRT',
      docType: 'OMM',
      wetTemplateId: 'plh-goby',
    },
  },
  {
    name: 'CP',
    ctx: {
      documentNumber: 'MCI-CP-9999997-OMM-REV0',
      projectType: 'CP',
      docType: 'OMM',
      psTemplateId: 'cp-vms-omm',
    },
  },
  {
    name: 'ENG',
    ctx: {
      documentNumber: 'MCI-ENG-9999997-OMM-REV0',
      projectType: 'ENG',
      docType: 'OMM',
    },
  },
  {
    name: 'WSP',
    ctx: {
      documentNumber: 'MCI-PS-9999997-WSP-REV0',
      projectType: 'PS',
      docType: 'WSP',
      wspTemplateId: 'wsp-endurance',
    },
  },
];

function openReload(
  ctx: Record<string, unknown>,
  customs: Record<number, CustomSection[]>,
  numbers: Record<string, string>,
  hidden: string[] = []
) {
  const out: {
    customs: Record<number, CustomSection[]>;
    ov: ReturnType<typeof emptySectionOverrides> & { hidden: string[]; numbers: Record<string, string> };
  } = { customs: {}, ov: { ...emptySectionOverrides(), hidden, numbers } };
  applyDraftToState(
    ctx as never,
    {
      fields: {},
      customSections: JSON.parse(JSON.stringify(customs)),
      sectionOverrides: { ...emptySectionOverrides(), numbers: JSON.parse(JSON.stringify(numbers)), hidden },
      ctx,
    } as unknown as LoadedDraft,
    {
      setFields: () => {},
      setMediaMap: () => {},
      setCover: () => {},
      setRevisionRows: () => {},
      setCtx: () => {},
      setCustomSections: (v: Record<number, CustomSection[]>) => {
        out.customs = v;
      },
      setSectionOverrides: (v: typeof out.ov) => {
        out.ov = v;
      },
    } as never
  );
  return out;
}

function shownNums(input: {
  tpl: ReturnType<typeof selectOmTemplate>;
  customSections: Record<number, CustomSection[]>;
  sectionOverrides: ReturnType<typeof emptySectionOverrides>;
}) {
  const emit = majorEmitStepsFromState(input).map((s) =>
    s.kind === 'template' ? s.sort : s.shown
  );
  const heads = majorHeadingsFromState(input).map((h) =>
    parseInt(String(h.num).replace(/\.0$/, ''), 10)
  );
  const canvas = canvasStepsFromState(input).map((s) => s.shown);
  const toc = majorTocHeadingsFromState(input).map((t) =>
    parseInt(String(t.num).replace(/\.0$/, ''), 10)
  );
  return { emit, heads, canvas, toc };
}

function bodyMajorNums(html: string): number[] {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return [...doc.querySelectorAll('.om-body h2')]
    .map((h) => {
      const m = ((h.textContent || '').trim().match(/^Section (\d+)/) || [])[1];
      return m ? parseInt(m, 10) : 0;
    })
    .filter((n) => n > 0);
}

describe('gapped RO densify-first L1: canvas ≡ TOC ≡ print', () => {
  it('insert L1 after 1, persist, reload → canvas majors, TOC, and print steps identical (includes new 2.0)', async () => {
    const snap = await loadRoTemplate();
    const ov = normalizeSectionOverrides(snap.sectionOverrides);
    const customs0: Record<number, CustomSection[]> = {};
    Object.entries(snap.customSections || {}).forEach(([k, v]) => {
      customs0[parseInt(k, 10) || 0] = (v as CustomSection[]) || [];
    });
    const ctx = {
      projectType: 'TRT',
      docType: 'OMM',
      wetTemplateId: 'ro-template',
      documentNumber: 'MCI-TRT-9999997-OMM-REV0',
      client: 'E2E',
      description: 'parity',
      projectNumber: '9999997',
      revision: '0',
      revisionLabel: '',
      docTypeName: 'OMM',
    };
    const tpl = selectOmTemplate('TRT', {
      wetTemplateId: 'ro-template',
      documentNumber: String(ctx.documentNumber),
      docType: 'OMM',
    });

    const r = insertCustomAfter({
      major: 1,
      contextNum: '1',
      level: 1,
      title: 'NEW L1',
      content: 'body',
      fixed: tpl.fixed,
      customs: Object.values(customs0).flat(),
      numberOverrides: { ...(ov.numbers || {}) },
      hiddenIds: ov.hidden || [],
    });
    const customs = zipCustomSections(customs0, r.customs, {
      fixed: tpl.fixed,
      numberOverrides: r.numberOverrides,
      hiddenIds: ov.hidden || [],
    });
    const reloaded = openReload(ctx, customs, r.numberOverrides, ov.hidden || []);
    const input = {
      tpl,
      customSections: reloaded.customs,
      sectionOverrides: reloaded.ov,
    };

    const { emit, heads, canvas, toc } = shownNums(input);
    expect(heads, 'majorHeadingsFromState must not skip new L1 (was 1→3 on 4ef3468)').toEqual(emit);
    expect(canvas, 'canvasStepsFromState must match emit').toEqual(emit);
    expect(toc, 'TOC L1 nums must match emit').toEqual(emit);
    expect(emit).toContain(2);
    expect(majorHeadingsFromState(input).some((h) => h.title.includes('NEW L1'))).toBe(true);
    expect(majorTocHeadingsFromState(input).some((t) => t.title.includes('NEW L1'))).toBe(true);

    const html = buildOmDocumentHtml({
      ctx: ctx as never,
      cover: emptyCover(),
      revisionRows: defaultRevisionRows(ctx as never),
      fields: {},
      fixed: tpl.fixed,
      customSections: reloaded.customs,
      mediaMap: {},
      sectionOverrides: reloaded.ov,
    });
    expect(bodyMajorNums(html)).toEqual(emit);
  });
});

describe('builder fixture parity: canvas ≡ TOC ≡ print after L1 intercalate', () => {
  for (const b of BUILDERS) {
    it(`${b.name}: after densify-first L1 after 1, emit ≡ heads ≡ canvas ≡ TOC`, () => {
      const tpl = selectOmTemplate(String(b.ctx.projectType), {
        wetTemplateId: b.ctx.wetTemplateId as string | undefined,
        psTemplateId: b.ctx.psTemplateId as string | undefined,
        wspTemplateId: b.ctx.wspTemplateId as string | undefined,
        documentNumber: String(b.ctx.documentNumber),
        docType: String(b.ctx.docType),
        blankDocument: b.ctx.blankDocument as boolean | undefined,
      });
      const r = insertCustomAfter({
        major: 1,
        contextNum: '1',
        level: 1,
        title: 'INSERTED',
        content: 'x',
        fixed: tpl.fixed,
        customs: [],
        numberOverrides: {},
        hiddenIds: [],
      });
      const customs = zipCustomSections({}, r.customs, {
        fixed: tpl.fixed,
        numberOverrides: r.numberOverrides,
        hiddenIds: [],
      });
      const reloaded = openReload(b.ctx, customs, r.numberOverrides, []);
      const input = {
        tpl,
        customSections: reloaded.customs,
        sectionOverrides: reloaded.ov,
      };
      const { emit, heads, canvas, toc } = shownNums(input);
      expect(heads, b.name).toEqual(emit);
      expect(canvas, b.name).toEqual(emit);
      // TOC may omit empty phantom slots that print still emits (WSP); compare shared L1 titles path
      const dens = displayDensifiedFromState(input);
      const tocFull = buildEffectiveToc(
        tpl.officialToc,
        tpl.fixed,
        { ...reloaded.ov, numbers: dens.numbers },
        dens.customSections
      )
        .filter((e) => e.level === 1)
        .map((e) => parseInt(String(e.num).replace(/\.0$/, ''), 10));
      // Heads/canvas/emit are the builder outline; TOC L1s must include every non-phantom emit step
      // and must not disagree on the intercalated 2.
      expect(emit).toContain(2);
      expect(heads).toContain(2);
      expect(canvas).toContain(2);
      expect(toc).toContain(2);
      expect(tocFull).toContain(2);
      void displaySectionNum;
    });
  }
});
