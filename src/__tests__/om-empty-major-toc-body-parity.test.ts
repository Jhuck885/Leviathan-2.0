/**
 * Permanent: body L1 titles equal TOC L1 titles for every builder (no exceptions).
 * Empty existing (TOC/outline) majors always print. Outline-gap phantoms never emit;
 * their media absorbs under the densified owner (Hardware).
 *
 * @vitest-environment node
 */
import { describe, expect, it } from 'vitest';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { getOmTemplate } from '@/lib/om-template';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { initialOmFields, initialOmMedia } from '@/lib/om-defaults';

type Builder = { name: string; ctx: Record<string, unknown> };

const BUILDERS: Builder[] = [
  {
    name: 'PS',
    ctx: {
      documentNumber: 'MCI-PS-9999997-OMM-REV0',
      projectType: 'PS',
      projectNumber: '9999997',
      client: 'T',
      description: 'T',
      docType: 'OMM',
      psTemplateId: 'ps-go-by',
      revision: '0',
      revisionLabel: 'REV0',
    },
  },
  {
    name: 'FB',
    ctx: {
      documentNumber: 'MCI-FB-9999997-OMM-REV0',
      projectType: 'FB',
      projectNumber: '9999997',
      client: 'T',
      description: 'T',
      docType: 'OMM',
      revision: '0',
      revisionLabel: 'REV0',
    },
  },
  {
    name: 'WET/TRT',
    ctx: {
      documentNumber: 'MCI-TRT-9999997-OMM-REV0',
      projectType: 'TRT',
      projectNumber: '9999997',
      client: 'T',
      description: 'T',
      docType: 'OMM',
      wetTemplateId: 'plh-goby',
      revision: '0',
      revisionLabel: 'REV0',
    },
  },
  {
    name: 'CP',
    ctx: {
      documentNumber: 'MCI-CP-9999997-OMM-REV0',
      projectType: 'CP',
      projectNumber: '9999997',
      client: 'T',
      description: 'T',
      docType: 'OMM',
      psTemplateId: 'cp-vms-omm',
      revision: '0',
      revisionLabel: 'REV0',
    },
  },
  {
    name: 'WSP-PS blank',
    ctx: {
      documentNumber: 'MCI-PS-9999997-WSP-REV0',
      projectType: 'PS',
      projectNumber: '9999997',
      client: 'T',
      description: 'T',
      docType: 'WSP',
      wspTemplateId: 'wsp-blank',
      revision: '0',
      revisionLabel: 'REV0',
    },
  },
  {
    name: 'WSP-TRT blank',
    ctx: {
      documentNumber: 'MCI-TRT-9999997-WSP-REV0',
      projectType: 'TRT',
      projectNumber: '9999997',
      client: 'T',
      description: 'T',
      docType: 'WSP',
      wspTemplateId: 'wsp-trt-blank',
      revision: '0',
      revisionLabel: 'REV0',
    },
  },
];

function printSurfaces(ctx: Record<string, unknown>, clearMajor?: number) {
  const tpl = getOmTemplate(String(ctx.projectType || ''), {
    wetTemplateId: ctx.wetTemplateId as string | undefined,
    psTemplateId: ctx.psTemplateId as string | undefined,
    wspTemplateId: ctx.wspTemplateId as string | undefined,
    documentNumber: ctx.documentNumber as string | undefined,
    docType: ctx.docType as string | undefined,
    blankDocument: ctx.blankDocument as boolean | undefined,
  } as never);
  const fields = initialOmFields(ctx as never);
  const mediaMap = initialOmMedia(
    String(ctx.projectType || ''),
    null,
    false,
    ctx.psTemplateId as string | undefined,
    ctx.wetTemplateId as string | undefined,
    ctx.docType as string | undefined,
    ctx.documentNumber as string | undefined,
  );
  if (clearMajor != null) {
    for (const [id, , num] of tpl.fixed as [string, number, string, string][]) {
      if (String(num) === String(clearMajor) || String(num).startsWith(clearMajor + '.')) {
        fields[id] = '';
        delete mediaMap[id];
      }
    }
  }
  const html = buildOmDocumentHtml({
    ctx: ctx as never,
    cover: emptyCover(),
    revisionRows: defaultRevisionRows(ctx as never),
    fields,
    mediaMap,
    customSections: {},
    sectionOverrides: emptySectionOverrides(),
    fixed: tpl.fixed,
  });
  const tocTitles = [...html.matchAll(/data-toc-sec="(\d+)"[\s\S]*?<span class="toc-title"[^>]*>([^<]*)<\/span>/g)].map(
    (m) => m[2].trim()
  );
  const bodyTitles = [...html.matchAll(/<(h[1-6])[^>]*data-sec="(\d+)"[^>]*>([\s\S]*?)<\/\1>/g)]
    .filter((m) => !m[2].includes('.'))
    .map((m) =>
      m[3]
        .replace(/<[^>]+>/g, '')
        .trim()
        .replace(/^Section\s+[\d.]+\s+/, '')
        .trim()
    );
  const toc = [...html.matchAll(/data-toc-sec="([^"]+)"/g)].map((m) => m[1]);
  const body = [...html.matchAll(/data-sec="([^"]+)"/g)].map((m) => m[1]);
  const tocMajors = toc.filter((s) => !s.includes('.')).sort();
  const bodyMajors = body.filter((s) => !s.includes('.')).sort();
  return { toc, body, tocMajors, bodyMajors, tocTitles, bodyTitles, html };
}

describe('empty existing majors: body L1 titles ⊆ TOC L1 titles', () => {
  for (const b of BUILDERS) {
    it(`${b.name}: body L1 titles are a subset of TOC L1 titles`, () => {
      const { tocTitles, bodyTitles } = printSurfaces(b.ctx);
      const extras = bodyTitles.filter((t) => !tocTitles.includes(t));
      expect(extras, `${b.name} body titles not in TOC: ${extras.join(', ')}`).toEqual([]);
      // Every TOC L1 title still appears in the body (empty majors print).
      for (const t of tocTitles) {
        expect(bodyTitles, `${b.name} missing TOC title in body: ${t}`).toContain(t);
      }
    });
  }

  it('WSP-TRT blank: no phantom Section 7; body L1 titles ⊆ TOC (strict)', () => {
    const b = BUILDERS.find((x) => x.name === 'WSP-TRT blank')!;
    const { tocTitles, bodyTitles, html } = printSurfaces(b.ctx);
    expect(html).not.toMatch(/Section 7\.0 Section 7/);
    expect(bodyTitles.filter((t) => !tocTitles.includes(t))).toEqual([]);
    expect(bodyTitles).toEqual(expect.arrayContaining(tocTitles));
  });

  it('WSP-PS blank: no phantom Section 7; empty 4/11/12 print', () => {
    const b = BUILDERS.find((x) => x.name === 'WSP-PS blank')!;
    const { tocTitles, bodyTitles, html } = printSurfaces(b.ctx);
    expect(bodyTitles).not.toContain('Section 7');
    expect(html).not.toMatch(/Section 7\.0 Section 7/);
    expect(tocTitles).toEqual(expect.arrayContaining(['SKID AND PIPING', 'Fertigation', 'Warranty']));
    expect(bodyTitles).toEqual(expect.arrayContaining(['SKID AND PIPING', 'Fertigation', 'Warranty']));
  });

  it('CP blank: Section 1 stays in TOC and body', () => {
    const { toc, body, tocTitles, bodyTitles } = printSurfaces({
      documentNumber: 'MCI-CP-9999997-OMM-REV0',
      projectType: 'CP',
      projectNumber: '9999997',
      client: 'T',
      description: 'T',
      docType: 'OMM',
      psTemplateId: 'blank',
      blankDocument: true,
      revision: '0',
      revisionLabel: 'REV0',
    });
    expect(toc).toContain('1');
    expect(body).toContain('1');
    expect(bodyTitles.every((t) => tocTitles.includes(t))).toBe(true);
  });

  it('CP VMS: empty Section 4 COMPONENTS is in TOC and body', () => {
    const { toc, body } = printSurfaces(BUILDERS.find((x) => x.name === 'CP')!.ctx);
    expect(toc).toContain('4');
    expect(body).toContain('4');
  });

  it('PS: clearing Section 2 content keeps 2 in TOC and body', () => {
    const { toc, body, tocTitles, bodyTitles } = printSurfaces(
      BUILDERS.find((x) => x.name === 'PS')!.ctx,
      2
    );
    expect(toc).toContain('2');
    expect(body).toContain('2');
    expect(bodyTitles.filter((t) => !tocTitles.includes(t))).toEqual([]);
  });

  it('FB: clearing Section 2 content keeps 2 in TOC and body', () => {
    const { toc, body, tocTitles, bodyTitles } = printSurfaces(
      BUILDERS.find((x) => x.name === 'FB')!.ctx,
      2
    );
    expect(toc).toContain('2');
    expect(body).toContain('2');
    expect(bodyTitles.filter((t) => !tocTitles.includes(t))).toEqual([]);
  });
});
