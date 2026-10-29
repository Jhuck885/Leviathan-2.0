/**
 * L1 intercalate (insert after 1 → custom is 2; former major 2 becomes 3):
 * - Table M-N (and figure order) keys off the SHOWN major, not template id s2→2
 * - Xref targets/display and TOC rows follow the renumber
 * Across PS, FB, WET/TRT, CP, ENG, WSP.
 *
 * @vitest-environment jsdom
 */
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'fs';
import { PDFDocument, PDFName, PDFArray, decodePDFRawStream, type PDFRawStream } from 'pdf-lib';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import {
  buildEffectiveToc,
  emptySectionOverrides,
  type SectionOverrides,
} from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import {
  insertCustomAfter,
  reflowSectionNumbers,
  numberOverridesAreIdentity,
  stableNumberOverridesJson,
} from '@/lib/om-section-numbering';
import { applyDraftToState, type LoadedDraft } from '@/lib/om-builder-model';
import {
  zipCustomSections,
  builderExtraMajors,
  canvasMajors,
  customsForCustomOnlyStep,
  levelOneReplacementsForTemplate,
  underTemplateMajorCustoms,
} from '@/lib/om-custom-buckets';
import {
  listXrefTargets,
  resolveXref,
  xrefAnchorId,
  type XrefModel,
} from '@/lib/om-xref';
import { writeOmPdfBytes } from '@/lib/om-pdf-write';
import { buildFigureMap, buildPrintTableCaptionMap } from '@/lib/om-preview-media';
import type { CustomSection } from '@/components/OmSectionInsert';
import type { MediaMap } from '@/lib/om-media';

type Opts = Parameters<typeof buildOmDocumentHtml>[0];
type Ctx = Opts['ctx'];

type Builder = {
  name: string;
  ctx: Ctx;
  opts: Parameters<typeof getOmTemplate>[1];
};

const BUILDERS: Builder[] = [
  {
    name: 'PS',
    ctx: {
      documentNumber: 'MCI-PS-9999997-OMM-REV0',
      projectType: 'PS',
      projectNumber: '9999997',
      docType: 'OMM',
      psTemplateId: 'ps-go-by',
    } as Ctx,
    opts: { psTemplateId: 'ps-go-by', documentNumber: 'MCI-PS-9999997-OMM-REV0', docType: 'OMM' },
  },
  {
    name: 'FB',
    ctx: {
      documentNumber: 'MCI-FB-9999997-OMM-REV0',
      projectType: 'FB',
      projectNumber: '9999997',
      docType: 'OMM',
    } as Ctx,
    opts: { documentNumber: 'MCI-FB-9999997-OMM-REV0', docType: 'OMM' },
  },
  {
    name: 'WET/TRT',
    ctx: {
      documentNumber: 'MCI-TRT-9999997-OMM-REV0',
      projectType: 'TRT',
      projectNumber: '9999997',
      docType: 'OMM',
      wetTemplateId: 'plh-goby',
    } as Ctx,
    opts: { wetTemplateId: 'plh-goby', documentNumber: 'MCI-TRT-9999997-OMM-REV0', docType: 'OMM' },
  },
  {
    name: 'CP',
    ctx: {
      documentNumber: 'MCI-CP-9999997-OMM-REV0',
      projectType: 'CP',
      projectNumber: '9999997',
      docType: 'OMM',
      psTemplateId: 'cp-vms-omm',
    } as Ctx,
    opts: { psTemplateId: 'cp-vms-omm', documentNumber: 'MCI-CP-9999997-OMM-REV0', docType: 'OMM' },
  },
  {
    name: 'ENG',
    ctx: {
      documentNumber: 'MCI-ENG-9999997-OMM-REV0',
      projectType: 'ENG',
      projectNumber: '9999997',
      docType: 'OMM',
    } as Ctx,
    opts: { documentNumber: 'MCI-ENG-9999997-OMM-REV0', docType: 'OMM' },
  },
  {
    name: 'WSP',
    ctx: {
      documentNumber: 'MCI-PS-9999997-WSP-REV0',
      projectType: 'PS',
      projectNumber: '9999997',
      docType: 'WSP',
      wspTemplateId: 'wsp-endurance',
    } as Ctx,
    opts: {
      wspTemplateId: 'wsp-endurance',
      documentNumber: 'MCI-PS-9999997-WSP-REV0',
      docType: 'WSP',
    },
  },
];

function tplOf(b: Builder) {
  return getOmTemplate(b.ctx.projectType, b.opts);
}

/** Insert a custom L1 after major 1; zip into buckets the way OmBuilder does. */
function intercalateAfter1(b: Builder, title = 'INSERTED') {
  const tpl = tplOf(b);
  const r = insertCustomAfter({
    major: 1,
    contextNum: '1',
    level: 1,
    title,
    content: 'Body of inserted L1.',
    fixed: tpl.fixed,
    customs: [],
    numberOverrides: {},
    hiddenIds: [],
  });
  expect(r.newSectionNum, b.name).toBe('2');
  const buckets = zipCustomSections({}, r.customs, {
    fixed: tpl.fixed,
    numberOverrides: r.numberOverrides,
    hiddenIds: [],
  });
  const overrides: SectionOverrides = {
    ...emptySectionOverrides(),
    numbers: r.numberOverrides,
  };
  return { tpl, r, buckets, overrides };
}

function exportHtml(
  b: Builder,
  fields: Record<string, string>,
  customSections: Record<number, CustomSection[]>,
  overrides: SectionOverrides,
  mediaMap: MediaMap = {}
): string {
  const tpl = tplOf(b);
  return buildOmDocumentHtml({
    ctx: b.ctx,
    cover: emptyCover(),
    revisionRows: defaultRevisionRows(b.ctx),
    fields,
    fixed: tpl.fixed,
    customSections,
    mediaMap,
    sectionOverrides: overrides,
  });
}

function modelOf(
  b: Builder,
  customSections: Record<number, CustomSection[]>,
  overrides: SectionOverrides
): XrefModel {
  const tpl = tplOf(b);
  return {
    fixed: tpl.fixed,
    customSections,
    overrides,
    parentHeadings: tpl.parentHeadings,
  };
}

function tocNums(html: string): string[] {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return [...doc.querySelectorAll('.toc-line')]
    .map((l) => (l.querySelector('.toc-num')?.textContent || '').trim().replace(/\.0$/, ''))
    .filter(Boolean);
}

function bodyMajorHeadings(html: string): string[] {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return [...doc.querySelectorAll('.om-body h2')]
    .map((h) => ((h.textContent || '').trim().match(/^Section (\S+)/) || [])[1] || '')
    .filter(Boolean);
}

function xrefLinks(html: string) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return [...doc.querySelectorAll('a.om-xref')].map((a) => ({
    href: a.getAttribute('href') || '',
    text: a.textContent || '',
  }));
}

const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function probeMedia(): MediaMap {
  return {
    s2: {
      images: [{ id: 'probe-fig', dataUrl: TINY_PNG, caption: 'Probe fig under s2' }],
      tables: [
        {
          id: 'probe-t',
          title: 'Probe table under s2',
          headers: ['A', 'B'],
          colWidths: [50, 50],
          rows: [['1', '2']],
          variant: 'grid',
        },
      ],
      alerts: [],
      pdfs: [],
      hmiPlates: [],
    },
  };
}

async function pdfDrawnText(html: string): Promise<string> {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-21T12:00:00Z'));
  try {
    const bytes = await writeOmPdfBytes(html, 'T', {
      loadSymbolFont: () => Promise.resolve(null),
    });
    const pdf = await PDFDocument.load(bytes);
    let text = '';
    pdf.getPages().forEach((page) => {
      const c = page.node.Contents();
      const refs = c instanceof PDFArray ? c.asArray() : [page.node.get(PDFName.of('Contents'))];
      refs.forEach((r) => {
        const ops = Buffer.from(
          decodePDFRawStream(pdf.context.lookup(r) as PDFRawStream).decode()
        ).toString('latin1');
        for (const m of ops.matchAll(/<([0-9A-Fa-f]*)> Tj/g)) {
          text += Buffer.from(m[1], 'hex').toString('latin1');
        }
        text += '\n';
      });
    });
    return text;
  } finally {
    vi.useRealTimers();
  }
}

describe('L1 intercalate: Table M-N keys off shown major (not template id)', () => {
  it('PS: insert L1 after 1 → table under old major 2 (s2) prints Table 3-1 in HTML and text PDF', async () => {
    const b = BUILDERS.find((x) => x.name === 'PS')!;
    const { buckets, overrides } = intercalateAfter1(b);
    const mediaMap = probeMedia();
    expect(overrides.numbers['s2']?.replace(/\.0$/, '') || '2').toBe('3');

    const captions = buildPrintTableCaptionMap(
      mediaMap,
      tplOf(b).fixed.map(([id]) => id),
      buckets,
      overrides.numbers
    );
    expect(captions.get('s2::probe-t')).toMatch(/^Table 3-1\b/);

    const html = exportHtml(
      b,
      { s1: 'Intro', s2: 'Installation body under shifted major.' },
      buckets,
      overrides,
      mediaMap
    );
    expect(html).toMatch(/Table 3-1/);
    expect(html).not.toMatch(/Table 2-1/);
    // Body majors: 1, 2 (inserted), 3 (former s2)
    const majors = bodyMajorHeadings(html);
    expect(majors.slice(0, 3)).toEqual(['1.0', '2.0', '3.0']);
    expect(html).toMatch(/Section 2\.0\s+INSERTED/);
    expect(html).toMatch(/Section 3\.0/);

    const pdfText = await pdfDrawnText(html);
    expect(pdfText).toMatch(/Table 3-1/);
    expect(pdfText).not.toMatch(/Table 2-1/);
  }, 60000);

  it('PS: figure under old s2 follows shown-major order (after intercalated L1 at 2)', () => {
    const b = BUILDERS.find((x) => x.name === 'PS')!;
    const { buckets, overrides } = intercalateAfter1(b);
    const mediaMap: MediaMap = {
      ...probeMedia(),
      [Object.values(buckets).flat().find((s) => s.level === 1)!.id]: {
        images: [{ id: 'ins-fig', dataUrl: TINY_PNG, caption: 'On inserted L1' }],
        tables: [],
        alerts: [],
        pdfs: [],
        hmiPlates: [],
      },
    };
    const figs = buildFigureMap(
      mediaMap,
      tplOf(b).fixed.map(([id]) => id),
      buckets,
      overrides.numbers
    );
    const insId = Object.values(buckets).flat().find((s) => s.level === 1)!.id;
    const nIns = figs.get(`${insId}::ins-fig`);
    const nS2 = figs.get('s2::probe-fig');
    expect(nIns).toBeGreaterThan(0);
    expect(nS2).toBeGreaterThan(0);
    // Inserted L1 is shown major 2; s2 is shown major 3 → intercalated figure comes first.
    expect(nIns!).toBeLessThan(nS2!);
  });
});


describe('L1 intercalate: Table M-N + figures follow shown major (every builder)', () => {
  for (const b of BUILDERS) {
    it(`${b.name}: table under old s2 → Table 3-1; figure order intercalated-before-s2`, () => {
      const tpl = tplOf(b);
      const s2 = tpl.fixed.find(([id]) => id === 's2');
      if (!s2) return; // blank outlines without s2
      const { buckets, overrides } = intercalateAfter1(b);
      expect((overrides.numbers['s2'] || '').replace(/\.0$/, '') || '2').toBe('3');
      const mediaMap = probeMedia();
      const captions = buildPrintTableCaptionMap(
        mediaMap,
        tpl.fixed.map(([id]) => id),
        buckets,
        overrides.numbers
      );
      expect(captions.get('s2::probe-t'), b.name).toMatch(/^Table 3-1\b/);
      const insId = Object.values(buckets).flat().find((s) => s.level === 1)!.id;
      // No figure on inserted yet — only s2 figure; still keys off shown order vs a synthetic insert fig
      const withIns: MediaMap = {
        ...mediaMap,
        [insId]: {
          images: [{ id: 'ins-fig', dataUrl: TINY_PNG, caption: 'On inserted' }],
          tables: [],
          alerts: [],
          pdfs: [],
          hmiPlates: [],
        },
      };
      const figs2 = buildFigureMap(
        withIns,
        tpl.fixed.map(([id]) => id),
        buckets,
        overrides.numbers
      );
      expect(figs2.get(`${insId}::ins-fig`)!, b.name).toBeLessThan(figs2.get('s2::probe-fig')!);
    });
  }
});

describe('L1 intercalate: canvas paints inserted L1 before shifted template major', () => {
  for (const b of BUILDERS) {
    it(`${b.name}: canvas order 1 → custom 2 → template-home-2 as shown 3`, () => {
      const { tpl, buckets, overrides, r } = intercalateAfter1(b);
      const extra = builderExtraMajors(buckets, tpl, []);
      const steps = canvasMajors(
        tpl.sectionGroups.map((g) => g.major),
        () => false,
        extra,
        { numberOverrides: overrides.numbers, customSections: buckets }
      );
      const first = steps.slice(0, 3);
      expect(first[0], b.name).toMatchObject({ major: 1, customOnly: false });
      // Intercalated custom at shown 2
      expect(first[1]?.customOnly, b.name).toBe(true);
      expect(first[1]?.shown, b.name).toBe(2);
      // Former template s2 (home 2) shown as 3
      const s2home = tpl.fixed.find(([id, l, n]) => l === 1 && n === '2' && /^s\d+$/.test(id));
      if (s2home) {
        expect(first[2]?.customOnly, b.name).toBe(false);
        expect(first[2]?.major, b.name).toBe(2);
        expect(first[2]?.shown, b.name).toBe(3);
        // Template card does not nest the intercalated L1
        expect(
          levelOneReplacementsForTemplate(buckets[2] || [], 2, overrides.numbers),
          b.name
        ).toEqual([]);
        // Under-template customs (if any L2s) use shown 3
        const under = underTemplateMajorCustoms(buckets[2] || [], 2, overrides.numbers);
        under.forEach((s) => {
          expect(String(s.sectionNum).split('.')[0], b.name).toBe('3');
        });
        const only = customsForCustomOnlyStep(buckets[first[1].major] || [], first[1].shown);
        expect(only.some((s) => s.level === 1 && String(s.sectionNum) === '2'), b.name).toBe(true);
      }
      void r;
    });
  }
});

describe('L1 intercalate: xref targets, display text, and TOC follow renumber', () => {
  for (const b of BUILDERS) {
    it(`${b.name}: after L1 after 1, xref to s2 → Section 3.0; TOC has 2=INSERTED then 3=former s2`, () => {
      const { tpl, buckets, overrides } = intercalateAfter1(b, 'INSERTED');
      const s2 = tpl.fixed.find(([id]) => id === 's2');
      // Some outlines (blank ENG/WSP variants) may not have s2 — skip soft if missing.
      if (!s2) {
        // Still require intercalate produced 2 and TOC lists it.
        const html = exportHtml(b, { s1: 'Body {xref:c_missing}' }, buckets, overrides);
        const toc = tocNums(html);
        expect(toc).toContain('2');
        return;
      }

      const m = modelOf(b, buckets, overrides);
      const resolved = resolveXref('s2', m);
      expect(resolved.state, b.name).toBe('ok');
      expect(resolved.num?.replace(/\.0$/, ''), b.name).toBe('3');
      expect(resolved.label, b.name).toBe('Section 3.0');
      expect(listXrefTargets(m).find((t) => t.id === 's2')?.num?.replace(/\.0$/, ''), b.name).toBe(
        '3'
      );

      // Display text + href in print HTML
      const html = exportHtml(
        b,
        { s1: 'See {xref:s2}.', s2: 'Former major 2 body.' },
        buckets,
        overrides
      );
      expect(xrefLinks(html)).toEqual(
        expect.arrayContaining([{ href: '#' + xrefAnchorId('s2'), text: 'Section 3.0' }])
      );

      // TOC: custom 2 then template former-2 as 3
      const toc = buildEffectiveToc(tpl.officialToc, tpl.fixed, overrides, buckets);
      // Prefer .toc-line from HTML (what print shows)
      const tocHtml = tocNums(html);
      const i2 = tocHtml.indexOf('2');
      const i3 = tocHtml.indexOf('3');
      expect(i2, `${b.name} TOC has 2`).toBeGreaterThanOrEqual(0);
      expect(i3, `${b.name} TOC has 3`).toBeGreaterThan(i2);
      // Title on TOC row for 2 is the inserted section
      const tocDoc = new DOMParser().parseFromString(html, 'text/html');
      const line2 = [...tocDoc.querySelectorAll('.toc-line')].find(
        (l) => (l.querySelector('.toc-num')?.textContent || '').trim().replace(/\.0$/, '') === '2'
      );
      expect(line2?.textContent || '', b.name).toMatch(/INSERTED/i);

      // Effective TOC agrees former major 2 is shown as 3
      const nums = toc.map((e) => String(e.num).replace(/\.0$/, ''));
      expect(nums, b.name).toContain('3');
      const row3 = toc.find((e) => String(e.num).replace(/\.0$/, '') === '3' && (e.level === 1 || !String(e.num).includes('.')));
      expect(row3, b.name).toBeTruthy();
    });
  }
});

describe('existing-book safety: appended custom L1 (e.g. 12.0) on reopen', () => {
  /**
   * Answer: a previously appended custom L1 (legacy nextVisibleMajor append, e.g. SECTION 12.0
   * after template 1..11) stays at 12 on reopen. applyDraftToState → reflowSectionNumbers keeps
   * its sectionNum and home bucket; it does NOT silently intercalate mid-book. New inserts after
   * this fix intercalate; old append-at-end books are unchanged until the user moves them.
   */
  it('PS: saved custom L1 at 12 stays 12 after reflow (does not silently move mid-book)', () => {
    const b = BUILDERS.find((x) => x.name === 'PS')!;
    const tpl = tplOf(b);
    const lastMajor = Math.max(
      ...tpl.fixed
        .filter(([id, l]) => l === 1 && /^s\d+$/.test(id))
        .map(([, , n]) => parseInt(n, 10))
    );
    const r = insertCustomAfter({
      major: lastMajor,
      contextNum: String(lastMajor),
      level: 1,
      title: 'APPENDED AT END',
      content: 'tail',
      fixed: tpl.fixed,
      customs: [],
      numberOverrides: {},
      hiddenIds: [],
    });
    expect(r.newSectionNum).toBe(String(lastMajor + 1));
    const buckets = zipCustomSections({}, r.customs, {
      fixed: tpl.fixed,
      numberOverrides: r.numberOverrides,
      hiddenIds: [],
    });
    // applyDraftToState path: reflowSectionNumbers then keep home bucket
    const flat = Object.values(buckets).flat();
    const flowed = reflowSectionNumbers(
      tpl.fixed,
      flat,
      r.numberOverrides,
      [],
      tpl.parentHeadings
    );
    const custom = flowed.customs.find((c) => c.level === 1)!;
    expect(custom.sectionNum).toBe(String(lastMajor + 1));
    const home = new Map<string, number>();
    Object.entries(buckets).forEach(([k, list]) => {
      const bucket = parseInt(k, 10) || 0;
      (list || []).forEach((s) => home.set(s.id, bucket));
    });
    const reopenBucket = home.get(custom.id);
    expect(reopenBucket).toBe(lastMajor + 1);
    expect(Object.keys(buckets).map(Number)).toEqual([lastMajor + 1]);
  });
});


describe('Should 1: open-time densify vs AutoSave persistence', () => {
  /**
   * Answer: Yes — applyDraftToState runs reflowSectionNumbers and would densify
   * sectionOverrides.numbers into client state, which AutoSave would POST. For a
   * legacy book with numbers:{} and no renumber, densify is pure identity; we keep
   * {} so opening with no edits writes nothing for numbers (same empty bytes, no
   * updatedAt churn from a densify migration). When numbers are already densified
   * (shifted or identity map), reopen yields the same stable JSON (idempotent).
   */
  function openNumbers(
    b: Builder,
    draftNumbers: Record<string, string>,
    customs: Record<number, CustomSection[]> = {}
  ): Record<string, string> {
    let got: Record<string, string> = {};
    const draft: LoadedDraft = {
      fields: { s1: 'x' },
      customSections: JSON.parse(JSON.stringify(customs)),
      sectionOverrides: { ...emptySectionOverrides(), numbers: { ...draftNumbers } },
      ctx: { ...b.ctx },
    };
    applyDraftToState(
      { ...b.ctx, client: 'E2E', description: 'densify' } as never,
      draft,
      {
        setFields: () => {},
        setMediaMap: () => {},
        setCover: () => {},
        setRevisionRows: () => {},
        setCtx: () => {},
        setCustomSections: () => {},
        setSectionOverrides: (v) => {
          got = { ...(v.numbers || {}) };
        },
      }
    );
    return got;
  }

  it('PS: legacy empty numbers stay empty on open (no densify migration write)', () => {
    const b = BUILDERS.find((x) => x.name === 'PS')!;
    const tpl = tplOf(b);
    const densified = reflowSectionNumbers(tpl.fixed, [], {}, [], tpl.parentHeadings).numberOverrides;
    expect(Object.keys(densified).length).toBeGreaterThan(0);
    expect(numberOverridesAreIdentity(tpl.fixed, densified)).toBe(true);
    const opened = openNumbers(b, {});
    expect(opened).toEqual({});
    // What AutoSave would write for numbers === what the server already had.
    expect(stableNumberOverridesJson(opened)).toBe(stableNumberOverridesJson({}));
  });

  it('PS: densified shifted map round-trips to identical bytes (idempotent)', () => {
    const b = BUILDERS.find((x) => x.name === 'PS')!;
    const { r } = intercalateAfter1(b);
    expect(numberOverridesAreIdentity(tplOf(b).fixed, r.numberOverrides)).toBe(false);
    const first = openNumbers(b, r.numberOverrides, zipCustomSections({}, r.customs, {
      fixed: tplOf(b).fixed,
      numberOverrides: r.numberOverrides,
      hiddenIds: [],
    }));
    expect(stableNumberOverridesJson(first)).toBe(stableNumberOverridesJson(r.numberOverrides));
    const second = openNumbers(b, first, zipCustomSections({}, r.customs, {
      fixed: tplOf(b).fixed,
      numberOverrides: first,
      hiddenIds: [],
    }));
    expect(stableNumberOverridesJson(second)).toBe(stableNumberOverridesJson(first));
  });
});

describe('Should 2: legacy custom 12.0 + mid-book intercalate', () => {
  it('PS: append 12.0 then intercalate after 1 → no duplicate majors; xrefs/TOC correct', () => {
    const b = BUILDERS.find((x) => x.name === 'PS')!;
    const tpl = tplOf(b);
    const lastMajor = Math.max(
      ...tpl.fixed
        .filter(([id, l]) => l === 1 && /^s\d+$/.test(id))
        .map(([, , n]) => parseInt(n, 10))
    );
    // Legacy append at end (empty numberOverrides, custom sectionNum = last+1 ≈ 12)
    const appended = insertCustomAfter({
      major: lastMajor,
      contextNum: String(lastMajor),
      level: 1,
      title: 'LEGACY TWELVE',
      content: 'tail custom',
      fixed: tpl.fixed,
      customs: [],
      numberOverrides: {},
      hiddenIds: [],
    });
    expect(appended.newSectionNum).toBe(String(lastMajor + 1));
    // Mid-book intercalate after 1 on top of the legacy custom
    const mid = insertCustomAfter({
      major: 1,
      contextNum: '1',
      level: 1,
      title: 'INSERTED MID',
      content: 'mid',
      fixed: tpl.fixed,
      customs: appended.customs,
      numberOverrides: appended.numberOverrides,
      hiddenIds: [],
    });
    expect(mid.newSectionNum).toBe('2');
    const buckets = zipCustomSections({}, mid.customs, {
      fixed: tpl.fixed,
      numberOverrides: mid.numberOverrides,
      hiddenIds: [],
    });
    const overrides: SectionOverrides = {
      ...emptySectionOverrides(),
      numbers: mid.numberOverrides,
    };
    const l1Customs = Object.values(buckets)
      .flat()
      .filter((s) => s.level === 1 && !s.box && !s.page);
    const customNums = l1Customs.map((s) => String(s.sectionNum).replace(/\.0$/, ''));
    expect(customNums).toContain('2');
    expect(customNums).toContain(String(lastMajor + 2)); // former 12 → 13
    // No duplicate shown majors among L1 customs + densified fixed majors
    const shownMajors = new Set<string>();
    const dups: string[] = [];
    for (const s of l1Customs) {
      const m = String(s.sectionNum).replace(/\.0$/, '').split('.')[0];
      if (shownMajors.has(m)) dups.push(m);
      shownMajors.add(m);
    }
    for (const [id, level] of tpl.fixed) {
      if (level !== 1 || !/^s\d+$/.test(id)) continue;
      const m = (mid.numberOverrides[id] || '').replace(/\.0$/, '') || id.replace(/^s/, '');
      if (shownMajors.has(m)) dups.push(m);
      shownMajors.add(m);
    }
    expect(dups, `duplicate majors: ${dups.join(',')}`).toEqual([]);

    // Xref: former s2 → Section 3.0; former 12 custom → Section (last+2).0
    const m = modelOf(b, buckets, overrides);
    const s2 = resolveXref('s2', m);
    expect(s2.state).toBe('ok');
    expect(s2.num?.replace(/\.0$/, '')).toBe('3');
    const twelve = l1Customs.find((s) => /LEGACY TWELVE/i.test(s.title))!;
    const xTwelve = resolveXref(twelve.id, m);
    expect(xTwelve.state).toBe('ok');
    expect(xTwelve.num?.replace(/\.0$/, '')).toBe(String(lastMajor + 2));

    const html = exportHtml(
      b,
      { s1: 'See {xref:s2}.', s2: 'Body.' },
      buckets,
      overrides
    );
    expect(xrefLinks(html)).toEqual(
      expect.arrayContaining([{ href: '#' + xrefAnchorId('s2'), text: 'Section 3.0' }])
    );
    const toc = tocNums(html);
    expect(toc).toContain('2');
    expect(toc).toContain('3');
    expect(toc).toContain(String(lastMajor + 2));
    // Unique TOC major rows for 2 and for the shifted twelve
    expect(toc.filter((n) => n === '2').length).toBe(1);
    expect(toc.filter((n) => n === String(lastMajor + 2)).length).toBe(1);
    const tocDoc = new DOMParser().parseFromString(html, 'text/html');
    const line2 = [...tocDoc.querySelectorAll('.toc-line')].find(
      (l) => (l.querySelector('.toc-num')?.textContent || '').trim().replace(/\.0$/, '') === '2'
    );
    expect(line2?.textContent || '').toMatch(/INSERTED MID/i);
    const lineTail = [...tocDoc.querySelectorAll('.toc-line')].find(
      (l) =>
        (l.querySelector('.toc-num')?.textContent || '').trim().replace(/\.0$/, '') ===
        String(lastMajor + 2)
    );
    expect(lineTail?.textContent || '').toMatch(/LEGACY TWELVE/i);
  });
});

// Silence unused FONT import path if pdf-lib path needs font file presence
void readFileSync;
