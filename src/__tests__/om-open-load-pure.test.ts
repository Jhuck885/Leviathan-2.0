/**
 * Load is pure: open must not densify sectionOverrides.numbers into client state
 * (AutoSave would otherwise POST the densified map). Prod-audit fixtures:
 * - MCI-TRT-0000486 partial map (63 keys; densify touches s2_1_8 / s3_6_1 / s5_11..13)
 * - TRT/WET MNT book with numbers:{} (densify would fill majors 1,2,4,6,8)
 * Synthetic text only; map + section-structure shapes from /workspace/lev2-open-renumber-audit/.
 *
 * Also: mid-L1 body≡TOC; insert-after-open persists numbers; {} open across builders.
 *
 * @vitest-environment jsdom
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { applyDraftToState, type LoadedDraft } from '@/lib/om-builder-model';
import {
  buildEffectiveToc,
  emptySectionOverrides,
  type SectionOverrides,
} from '@/lib/om-section-overrides';
import {
  insertCustomAfter,
  reflowSectionNumbers,
  stableNumberOverridesJson,
} from '@/lib/om-section-numbering';
import { selectOmTemplate } from '@/lib/om-template-select';
import { zipCustomSections } from '@/lib/om-custom-buckets';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import type { CustomSection } from '@/components/OmSectionInsert';

type AuditFixture = {
  documentNumber: string;
  projectType: string;
  docType: string;
  wetTemplateId?: string;
  psTemplateId?: string;
  numbers: Record<string, string>;
  customSections: Record<string, CustomSection[]>;
};

function loadFixture(name: string): AuditFixture {
  return JSON.parse(
    readFileSync(join(__dirname, 'fixtures', name), 'utf8')
  ) as AuditFixture;
}

type Opened = {
  numbers: Record<string, string>;
  overrides: SectionOverrides;
  customs: Record<number, CustomSection[]>;
};

function openDraft(
  ctx: Record<string, unknown>,
  numbers: Record<string, string>,
  customs: Record<string, CustomSection[]> | Record<number, CustomSection[]>
): Opened {
  let overrides: SectionOverrides = emptySectionOverrides();
  let openedCustoms: Record<number, CustomSection[]> = {};
  const draft: LoadedDraft = {
    fields: { s1: 'synthetic body' },
    customSections: JSON.parse(JSON.stringify(customs)),
    sectionOverrides: { ...emptySectionOverrides(), numbers: { ...numbers } },
    cover: { systemName: 'synthetic' },
    revisionRows: [],
    mediaMap: {},
    ctx: { ...ctx },
  };
  applyDraftToState(
    { ...ctx, client: 'E2E', description: 'open-load-pure' } as never,
    draft,
    {
      setFields: () => {},
      setMediaMap: () => {},
      setCover: () => {},
      setRevisionRows: () => {},
      setCtx: () => {},
      setCustomSections: (v) => {
        openedCustoms = v;
      },
      setSectionOverrides: (v) => {
        overrides = v;
      },
    }
  );
  return {
    numbers: { ...(overrides.numbers || {}) },
    overrides,
    customs: openedCustoms,
  };
}

function densifyProbe(
  ctx: Record<string, unknown>,
  numbers: Record<string, string>,
  customs: Record<string, CustomSection[]>
) {
  const tpl = selectOmTemplate(String(ctx.projectType || ''), {
    wetTemplateId: ctx.wetTemplateId as string | undefined,
    psTemplateId: ctx.psTemplateId as string | undefined,
    documentNumber: String(ctx.documentNumber || ''),
    docType: String(ctx.docType || ''),
  });
  const densified = reflowSectionNumbers(
    tpl.fixed,
    Object.values(customs).flat(),
    numbers,
    [],
    tpl.parentHeadings
  ).numberOverrides;
  return {
    tpl,
    densified,
    changed:
      stableNumberOverridesJson(densified) !== stableNumberOverridesJson(numbers),
  };
}

/** What AutoSave would POST for numbers === stored → zero number-saves on open. */
function assertZeroNumberSaves(
  stored: Record<string, string>,
  opened: Record<string, string>
) {
  expect(stableNumberOverridesJson(opened)).toBe(stableNumberOverridesJson(stored));
}

const BUILDERS: { name: string; ctx: Record<string, unknown> }[] = [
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

describe('prod-audit fixtures: open preserves stored numbers (zero saves)', () => {
  it('MCI-TRT-0000486 partial map (63 keys): densify would change at-risk keys; open keeps shown numbers; zero number-saves', () => {
    const fx = loadFixture('open-renumber-audit-486.json');
    expect(Object.keys(fx.numbers)).toHaveLength(63);
    expect(fx.numbers['s2_1_8']).toBe('2.1.9');
    expect(fx.numbers['s3_6_1']).toBe('3.6.1');
    expect(fx.numbers['s5_11']).toBe('5.14');
    expect(fx.numbers['s5_12']).toBe('5.15');
    expect(fx.numbers['s5_13']).toBe('5.16');

    const ctx = {
      documentNumber: fx.documentNumber,
      projectType: fx.projectType,
      docType: fx.docType,
      wetTemplateId: fx.wetTemplateId,
    };
    const { densified, changed } = densifyProbe(ctx, fx.numbers, fx.customSections);
    expect(changed).toBe(true);
    const atRisk = ['s2_1_8', 's3_6_1', 's5_11', 's5_12', 's5_13'] as const;
    expect(atRisk.some((k) => densified[k] !== fx.numbers[k])).toBe(true);

    const opened = openDraft(ctx, fx.numbers, fx.customSections);
    assertZeroNumberSaves(fx.numbers, opened.numbers);
    for (const k of atRisk) {
      expect(opened.numbers[k], `shown ${k}`).toBe(fx.numbers[k]);
    }
  });

  it("TRT/WET MNT numbers:{}: densify would fill 1,2,4,6,8; open keeps {}; shown majors stay 1..5; zero number-saves", () => {
    const fx = loadFixture('open-renumber-audit-mnt.json');
    expect(fx.numbers).toEqual({});
    const ctx = {
      documentNumber: fx.documentNumber,
      projectType: fx.projectType,
      docType: fx.docType,
      wetTemplateId: fx.wetTemplateId,
    };
    const { densified, changed, tpl } = densifyProbe(
      ctx,
      fx.numbers,
      fx.customSections
    );
    expect(changed).toBe(true);
    const densifyMajors = Object.entries(densified)
      .filter(([k]) => /^s\d+$/.test(k))
      .map(([, v]) => v);
    expect(densifyMajors).toEqual(['1', '2', '4', '6', '8']);

    const opened = openDraft(ctx, fx.numbers, fx.customSections);
    assertZeroNumberSaves({}, opened.numbers);
    expect(opened.numbers).toEqual({});

    // Shown majors from effective TOC with preserved {} (not densified 1,2,4,6,8).
    const toc = buildEffectiveToc(
      tpl.officialToc,
      tpl.fixed,
      opened.overrides,
      opened.customs
    );
    const majorNums = toc
      .filter((e) => e.level === 1)
      .map((e) => String(e.num).replace(/\.0$/, ''));
    expect(majorNums).toEqual(['1', '2', '3', '4', '5']);
  });
});

describe('open {} / gapped maps: zero densify write across builders', () => {
  for (const b of BUILDERS) {
    it(`${b.name}: legacy numbers:{} stays {} on open`, () => {
      const opened = openDraft(b.ctx, {}, {});
      assertZeroNumberSaves({}, opened.numbers);
    });
  }

  it('WET/TRT: FMT145-like gapped map round-trips byte-identical on open', () => {
    const b = BUILDERS.find((x) => x.name === 'WET/TRT')!;
    const tpl = selectOmTemplate(String(b.ctx.projectType), {
      wetTemplateId: b.ctx.wetTemplateId as string,
      documentNumber: String(b.ctx.documentNumber),
      docType: String(b.ctx.docType),
    });
    const gapped: Record<string, string> = {};
    for (const [id, , num] of tpl.fixed) {
      const parts = String(num).split('.');
      const maj = parseInt(parts[0], 10) || 0;
      if (maj >= 3) {
        parts[0] = String(maj + 1);
        gapped[id] = parts.join('.');
      } else {
        gapped[id] = String(num);
      }
    }
    expect(Object.keys(gapped).length).toBeGreaterThan(0);
    const opened = openDraft(b.ctx, gapped, {});
    assertZeroNumberSaves(gapped, opened.numbers);
  });
});

function bodyMajorHeadings(html: string): string[] {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return [...doc.querySelectorAll('.om-body h2')]
    .map((h) => ((h.textContent || '').trim().match(/^Section (\S+)/) || [])[1] || '')
    .filter(Boolean);
}

describe('mid-L1 body ≡ TOC (shown numbers agree)', () => {
  for (const b of BUILDERS) {
    it(`${b.name}: intercalate-after-1 → body Section N.0 matches TOC majors; map survives open`, () => {
      const tpl = selectOmTemplate(String(b.ctx.projectType), {
        wetTemplateId: b.ctx.wetTemplateId as string | undefined,
        psTemplateId: b.ctx.psTemplateId as string | undefined,
        wspTemplateId: b.ctx.wspTemplateId as string | undefined,
        documentNumber: String(b.ctx.documentNumber),
        docType: String(b.ctx.docType),
      });
      const r = insertCustomAfter({
        major: 1,
        contextNum: '1',
        level: 1,
        title: 'INSERTED L1 AFTER1',
        content: 'synthetic',
        fixed: tpl.fixed,
        customs: [],
        numberOverrides: {},
        hiddenIds: [],
      });
      expect(r.newSectionNum).toBe('2');
      const buckets = zipCustomSections({}, r.customs, {
        fixed: tpl.fixed,
        numberOverrides: r.numberOverrides,
        hiddenIds: [],
      });
      const opened = openDraft(b.ctx, r.numberOverrides, buckets);
      assertZeroNumberSaves(r.numberOverrides, opened.numbers);

      const html = buildOmDocumentHtml({
        ctx: b.ctx as never,
        cover: emptyCover(),
        revisionRows: defaultRevisionRows(b.ctx as never),
        fields: { s1: 'x', s2: 'y', s3: 'z', s4: 'w' },
        fixed: tpl.fixed,
        customSections: opened.customs,
        mediaMap: {},
        sectionOverrides: opened.overrides,
      } as never);
      const body = bodyMajorHeadings(html).map((n) => n.replace(/\.0$/, ''));
      const toc = buildEffectiveToc(
        tpl.officialToc,
        tpl.fixed,
        opened.overrides,
        opened.customs
      )
        .filter((e) => e.level === 1)
        .map((e) => String(e.num).replace(/\.0$/, ''));

      expect(toc, `${b.name} TOC has 2`).toContain('2');
      expect(body, `${b.name} body has 2`).toContain('2');
      // Body and TOC agree on the shared major prefix (inserted 2 present; no body skip).
      const n = Math.min(body.length, toc.length, 3);
      expect(n, b.name).toBeGreaterThanOrEqual(2);
      expect(body.slice(0, n), b.name).toEqual(toc.slice(0, n));
    });
  }
});

describe('insert-after-open persists reflowed numbers', () => {
  it('PS: open {} then insert yields non-empty map; reopen keeps it', () => {
    const b = BUILDERS.find((x) => x.name === 'PS')!;
    const opened = openDraft(b.ctx, {}, {});
    expect(opened.numbers).toEqual({});

    const tpl = selectOmTemplate(String(b.ctx.projectType), {
      psTemplateId: b.ctx.psTemplateId as string,
      documentNumber: String(b.ctx.documentNumber),
      docType: String(b.ctx.docType),
    });
    const r = insertCustomAfter({
      major: 1,
      contextNum: '1',
      level: 1,
      title: 'AFTER OPEN',
      content: 'synthetic',
      fixed: tpl.fixed,
      customs: [],
      numberOverrides: opened.numbers,
      hiddenIds: [],
    });
    expect(Object.keys(r.numberOverrides).length).toBeGreaterThan(0);
    expect(r.newSectionNum).toBe('2');
    const buckets = zipCustomSections({}, r.customs, {
      fixed: tpl.fixed,
      numberOverrides: r.numberOverrides,
      hiddenIds: [],
    });
    const reopened = openDraft(b.ctx, r.numberOverrides, buckets);
    assertZeroNumberSaves(r.numberOverrides, reopened.numbers);
  });
});
